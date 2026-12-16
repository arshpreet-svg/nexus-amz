import { HttpError } from './service.mjs';
import { can } from './auth.mjs';

const num = v => (v === undefined || v === null || v === '' ? undefined : Number(v));

// ctx.token: bearer token from the request (verified here).
// ctx.user: an already-trusted user, for in-process callers and tests.
// ctx.simAllowed: false when a DEMO_KEY is configured and not supplied (extra lock on simulation controls).
// ctx.chemistTrusted: false when CHEMIST_CODES are configured and the bill has no valid code.
export async function route(svc, method, path, query = {}, body = {}, ctx = {}) {
  try {
    const p = path.replace(/\/+$/, '');
    body = body || {};

    if (method === 'GET' && p === '/api/health') {
      const st = await svc.state();
      return ok({ ok: true, mode: st.mode, auth: true, simLocked: ctx.simAllowed === false, ...st.services });
    }
    if (method === 'POST' && p === '/api/auth/login') {
      const r = await svc.auth.login(body.username, body.password);
      if (!r) {
        await svc.audit({ username: String(body.username || '').slice(0, 40) || 'unknown', role: 'anonymous' }, 'auth.failed', 'Wrong username or password');
        return { status: 401, body: { error: 'Wrong username or password.' } };
      }
      await svc.audit(r.user, 'auth.login', r.user.roleLabel);
      return ok(r);
    }

    const user = ctx.user || (ctx.token ? await svc.auth.authenticate(ctx.token) : null);
    if (!user) return { status: 401, body: { error: 'Please sign in to continue.' } };
    const need = perm => { if (!can(user, perm)) throw new HttpError(403, 'Your account does not have access to this.'); };

    if (method === 'GET' && p === '/api/auth/me') return ok({ user });

    // Dashboard data: every signed-in role can read the shared reference data,
    // but only the super admin sees the live bill feed.
    if (method === 'GET' && p === '/api/state') {
      const st = await svc.state(num(query.day), { privileged: user.role === 'admin' && ctx.simAllowed !== false });
      if (!can(user, 'dashboard')) return ok(slimState(st));
      return ok(st);
    }

    if (method === 'POST' && p === '/api/bills') {
      need('bills');
      const ward = user.role === 'chemist' ? user.ward : body.ward;
      const r = await svc.addBill({ ...body, ward }, { trusted: ctx.chemistTrusted !== false, by: user.username });
      await svc.audit(user, 'bill.report', `Ward ${r.ward}: ${r.items.length} medicines, ${r.syndromes.join(', ') || 'no tracked group'}${r.held ? ' (held)' : ''}`);
      return ok(r);
    }
    if (method === 'GET' && p === '/api/bills/mine') { need('bills'); return ok({ bills: await svc.myBills(user.username) }); }

    if (method === 'POST' && p === '/api/hospital') {
      need('hospital');
      const ward = user.role === 'hospital' ? user.ward : body.ward;
      return ok(await svc.addHospitalReport({ ...body, ward }, user));
    }
    if (method === 'GET' && p === '/api/hospital') {
      if (!can(user, 'hospital') && !can(user, 'dashboard')) need('hospital');
      return ok({ reports: await svc.hospitalReports(user.role === 'hospital' ? user.username : null) });
    }

    if (p.startsWith('/api/sim/')) {
      need('sim');
      if (ctx.simAllowed === false) return { status: 403, body: { error: 'Simulation controls are locked on the shared demo.' } };
      if (method === 'POST' && p === '/api/sim/reset') { await svc.reset(); await svc.audit(user, 'sim.reset', 'Season restarted'); return ok(await svc.state(undefined, { privileged: true })); }
      if (method === 'POST' && p === '/api/sim/advance') return ok(await svc.advance());
      if (method === 'POST' && p === '/api/sim/day') { const r = await svc.setDay(Number(body.day)); await svc.audit(user, 'sim.day', `Jumped to ${r.state.date}`); return ok(r); }
    }

    if (method === 'POST' && p === '/api/labels') {
      need('label');
      if (ctx.simAllowed === false) return { status: 403, body: { error: 'Simulation controls are locked on the shared demo.' } };
      const r = await svc.label(body);
      await svc.audit(user, 'alert.label', `${body.ward} ${body.syndrome}: ${body.verdict === 'real' ? 'real outbreak' : 'false alarm'}`);
      return ok(r);
    }
    if (method === 'GET' && p === '/api/advice') { need('dashboard'); return ok(await svc.advice(query.ward, query.syndrome, num(query.day))); }
    if (method === 'GET' && p === '/api/scenario') { need('dashboard'); return ok(svc.scenario()); }

    if (p === '/api/users' && method === 'GET') { need('users'); return ok({ users: await svc.listUsers() }); }
    if (p === '/api/users' && method === 'POST') { need('users'); return ok({ user: await svc.createUser(body, user) }); }
    if (p === '/api/users/delete' && method === 'POST') { need('users'); return ok(await svc.deleteUser(String(body.username || ''), user)); }
    if (p === '/api/users/password' && method === 'POST') {
      if (body.username !== user.username) need('users');
      return ok(await svc.setPassword(String(body.username || ''), body.password, user));
    }
    if (method === 'GET' && p === '/api/audit') { need('audit'); return ok({ entries: await svc.auditLog(Math.min(500, num(query.limit) || 150)) }); }

    return { status: 404, body: { error: 'Not found' } };
  } catch (err) {
    if (err instanceof HttpError) return { status: err.status, body: { error: err.message } };
    console.error(err);
    return { status: 500, body: { error: 'Something went wrong on the server. Please try again.' } };
  }
}

// Reference data only, for roles that report data but do not watch the dashboard.
function slimState(st) {
  return {
    mode: st.mode, day: st.day, date: st.date, currentDay: st.currentDay, currentDate: st.currentDate,
    firstDay: st.firstDay, maxDay: st.maxDay, startDate: st.startDate,
    syndromes: st.syndromes, wards: st.wards.map(({ id, name, col, row }) => ({ id, name, col, row })),
    services: st.services, privacy: { minCell: st.privacy.minCell }, slim: true
  };
}

function ok(body) { return { status: 200, body }; }
