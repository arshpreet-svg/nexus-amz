import { HttpError } from './service.mjs';
import { can, workspacesFor } from './auth.mjs';
import { asPlatform } from './platform.mjs';

const num = v => (v === undefined || v === null || v === '' ? undefined : Number(v));

// First argument: a platform (several workspaces) or a single service.
// ctx.token: bearer token from the request (verified here).
// ctx.user: an already-trusted user, for in-process callers and tests.
// ctx.workspace: requested workspace id (x-workspace header). Defaults to the first one the user may open.
// ctx.simAllowed: false when a DEMO_KEY is configured and not supplied (extra lock on simulation controls).
// ctx.chemistTrusted: false when CHEMIST_CODES are configured and the bill has no valid code.
export async function route(target, method, path, query = {}, body = {}, ctx = {}) {
  try {
    const P = asPlatform(target);
    const p = path.replace(/\/+$/, '');
    body = body || {};
    const allowedFor = u => (P.single ? P.workspaces : workspacesFor(u, P.workspaces));

    if (method === 'GET' && p === '/api/health') {
      const st = await P.services[P.workspaces[0].id].state();
      return ok({ ok: true, mode: st.mode, auth: true, workspaces: P.workspaces.length, simLocked: ctx.simAllowed === false, ...st.services });
    }
    if (method === 'POST' && p === '/api/auth/login') {
      const r = await P.auth.login(body.username, body.password);
      if (!r) {
        await P.audit({ username: String(body.username || '').slice(0, 40) || 'unknown', role: 'anonymous' }, 'auth.failed', 'Wrong username or password');
        return { status: 401, body: { error: 'Wrong username or password.' } };
      }
      const workspaces = allowedFor(r.user);
      if (!workspaces.length) return { status: 403, body: { error: 'This account has no workspace assigned. Contact the administrator.' } };
      await P.audit(r.user, 'auth.login', r.user.roleLabel);
      return ok({ ...r, workspaces });
    }

    const user = ctx.user || (ctx.token ? await P.auth.authenticate(ctx.token) : null);
    if (!user) return { status: 401, body: { error: 'Please sign in to continue.' } };
    const need = perm => { if (!can(user, perm)) throw new HttpError(403, 'Your account does not have access to this.'); };
    const allowed = allowedFor(user);

    if (method === 'GET' && p === '/api/auth/me') return ok({ user, workspaces: allowed });

    // Account administration and the audit log span every workspace.
    if (p === '/api/users' && method === 'GET') { need('users'); return ok({ users: await P.listUsers() }); }
    if (p === '/api/users' && method === 'POST') { need('users'); return ok({ user: await P.createUser(body, user) }); }
    if (p === '/api/users/delete' && method === 'POST') { need('users'); return ok(await P.deleteUser(String(body.username || ''), user)); }
    if (p === '/api/users/password' && method === 'POST') {
      if (body.username !== user.username) need('users');
      return ok(await P.setPassword(String(body.username || ''), body.password, user));
    }
    if (method === 'GET' && p === '/api/audit') { need('audit'); return ok({ entries: await P.auditLog(Math.min(500, num(query.limit) || 150)) }); }

    // Everything below works on one workspace.
    const wsId = ctx.workspace || query.ws || (allowed[0] && allowed[0].id);
    if (!allowed.some(w => w.id === wsId)) return { status: 403, body: { error: 'You do not have access to this workspace.' } };
    const svc = P.forWorkspace(wsId);
    if (!svc) return { status: 404, body: { error: 'Unknown workspace' } };
    const live = svc.workspace.kind === 'live';
    const ownWard = () => {
      if (!svc.region.wardById(user.ward)) throw new HttpError(403, `Your account is registered in ward ${user.ward}, which is not part of this workspace.`);
      return user.ward;
    };

    // Dashboard data: every signed-in role can read the shared reference data,
    // but only the super admin sees the live bill feed.
    if (method === 'GET' && p === '/api/state') {
      const st = await svc.state(num(query.day), { privileged: user.role === 'admin' && ctx.simAllowed !== false });
      if (!can(user, 'dashboard')) return ok(slimState(st));
      return ok(st);
    }

    if (method === 'POST' && p === '/api/bills') {
      need('bills');
      const ward = user.role === 'chemist' ? ownWard() : body.ward;
      const r = await svc.addBill({ ...body, ward }, { trusted: ctx.chemistTrusted !== false, by: user.username });
      await svc.audit(user, 'bill.report', `${svc.workspace.cityLabel} ${r.ward}: ${r.items.length} medicines, ${r.syndromes.join(', ') || 'no tracked group'}${r.held ? ' (held)' : ''}`);
      return ok(r);
    }
    if (method === 'POST' && p === '/api/counts') {
      need('bills');
      return ok(await svc.addCounts(body.csv, user, { trusted: ctx.chemistTrusted !== false, forcedWard: user.role === 'chemist' ? ownWard() : null }));
    }
    if (method === 'GET' && p === '/api/bills/mine') { need('bills'); return ok({ bills: await svc.myBills(user.username) }); }

    if (method === 'POST' && p === '/api/hospital') {
      need('hospital');
      const ward = user.role === 'hospital' ? ownWard() : body.ward;
      return ok(await svc.addHospitalReport({ ...body, ward }, user));
    }
    if (method === 'POST' && p === '/api/hospital/import') {
      need('hospital');
      return ok(await svc.importHospitalCsv(body.csv, user, user.role === 'hospital' ? ownWard() : null));
    }
    if (method === 'GET' && p === '/api/hospital') {
      if (!can(user, 'hospital') && !can(user, 'dashboard')) need('hospital');
      return ok({ reports: await svc.hospitalReports(user.role === 'hospital' ? user.username : null) });
    }

    if (p.startsWith('/api/sim/')) {
      need('sim');
      if (live) return { status: 409, body: { error: 'Live data has no replay controls.' } };
      if (ctx.simAllowed === false) return { status: 403, body: { error: 'Simulation controls are locked on the shared demo.' } };
      if (method === 'POST' && p === '/api/sim/reset') { await svc.reset(); await svc.audit(user, 'sim.reset', `${svc.workspace.cityLabel} season restarted`); return ok(await svc.state(undefined, { privileged: true })); }
      if (method === 'POST' && p === '/api/sim/advance') return ok(await svc.advance());
      if (method === 'POST' && p === '/api/sim/day') { const r = await svc.setDay(Number(body.day)); await svc.audit(user, 'sim.day', `${svc.workspace.cityLabel}: jumped to ${r.state.date}`); return ok(r); }
    }

    if (method === 'POST' && p === '/api/labels') {
      need('label');
      if (ctx.simAllowed === false && !live) return { status: 403, body: { error: 'Simulation controls are locked on the shared demo.' } };
      const r = await svc.label(body);
      await svc.audit(user, 'alert.label', `${svc.workspace.cityLabel} ${body.ward} ${body.syndrome}: ${body.verdict === 'real' ? 'real outbreak' : 'false alarm'}`);
      return ok(r);
    }
    // Corrections to recorded data: super admin only, and only after an explicit, reasoned confirmation.
    if (p.startsWith('/api/data/')) {
      need('edit');
      if (method === 'GET' && p === '/api/data/days') return ok({ rows: await svc.dayRecords(String(query.ward || ''), Math.min(60, num(query.days) || 14)) });
      if (method === 'POST' && (p === '/api/data/day' || p === '/api/data/hospital')) {
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        if (body.confirm !== true || reason.length < 8) {
          return { status: 428, body: { error: 'Editing recorded data can change alerts, lead times and history that others have already acted on. Confirm the edit and give a reason (at least 8 characters).' } };
        }
        if (p === '/api/data/day') return ok(await svc.editDay({ ward: body.ward, day: Number(body.day), values: body.values }, user, reason.slice(0, 200)));
        return ok(await svc.editHospital({ ward: body.ward, day: Number(body.day), syndrome: body.syndrome, by: body.by, cases: body.cases }, user, reason.slice(0, 200)));
      }
    }

    if (p === '/api/stock/optin') {
      need('bills');
      if (method === 'GET') return ok(await svc.stockOptIn(user));
      if (method === 'POST') return ok(await svc.setStockOptIn({ optIn: body.optIn !== false, contact: body.contact }, user));
    }
    if (method === 'GET' && p === '/api/stock/preview') { need('advisory'); return ok(await svc.stockPreview(String(query.ward || ''), String(query.syndrome || ''))); }
    if (p === '/api/advisories') {
      need('advisory');
      if (method === 'GET') return ok(await svc.getAdvisory(String(query.ward || ''), String(query.syndrome || ''), num(query.onset)));
      if (method === 'POST') {
        const a = { ward: body.ward, syndrome: body.syndrome, onset: body.onset };
        if (body.action === 'approve') return ok(await svc.approveAdvisory({ ...a, texts: body.texts, confirmLanguages: body.confirmLanguages }, user));
        if (body.action === 'send') return ok(await svc.sendAdvisory(a, user));
        return { status: 400, body: { error: 'action must be approve or send' } };
      }
    }
    if (method === 'GET' && p === '/api/events/export') {
      need('dashboard');
      const r = await svc.exportEvents(num(query.day));
      await svc.audit(user, 'events.export', `${svc.workspace.cityLabel}: ${r.count} signals as of ${r.date}`);
      return ok(r);
    }
    // Source breakdown for one ward and day: super admin sees exact figures; government sees the same
    // breakdown with counts of 1 to 4 masked, as on the rest of the dashboard.
    if (method === 'GET' && p === '/api/sources') {
      need('dashboard');
      // Range by ISO dates (from, to) or a single day index (day).
      const toIdx = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(svc.region.startDate + 'T00:00:00Z')) / 86400000) : undefined);
      const single = num(query.day);
      const r = await svc.sources(String(query.ward || ''), query.from ? toIdx(query.from) : single, query.to ? toIdx(query.to) : single);
      if (user.role === 'admin') return ok(r);
      const k = 5; // same threshold as privacy.MIN_CELL
      const mask = v => (v > 0 && v < k ? null : v);
      const maskCounts = c => Object.fromEntries(Object.entries(c).map(([s, v]) => [s, mask(v)]));
      return ok({ ...r, masked: true,
        total: { bills: mask(r.total.bills), counts: maskCounts(r.total.counts) },
        chemist: r.chemist.map(x => ({ ...x, bills: mask(x.bills), counts: maskCounts(x.counts) })),
        hospital: r.hospital.map(x => ({ ...x, counts: maskCounts(x.counts) })),
        hospitalTotal: maskCounts(r.hospitalTotal) });
    }

    if (method === 'GET' && p === '/api/advice') { need('dashboard'); return ok(await svc.advice(query.ward, query.syndrome, num(query.day))); }
    if (method === 'GET' && p === '/api/scenario') { need('dashboard'); return ok(svc.scenario()); }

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
    firstDay: st.firstDay, maxDay: st.maxDay, startDate: st.startDate, workspace: st.workspace,
    ...(st.dataset ? { dataset: { status: st.dataset.status, name: st.dataset.name, endDate: st.dataset.endDate } } : {}),
    syndromes: st.syndromes, wards: st.wards.map(({ id, name, col, row }) => ({ id, name, col, row })),
    services: st.services, privacy: { minCell: st.privacy.minCell }, slim: true
  };
}

function ok(body) { return { status: 200, body }; }
