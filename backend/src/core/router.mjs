import { HttpError } from './service.mjs';

const num = v => (v === undefined || v === null || v === '' ? undefined : Number(v));

export async function route(svc, method, path, query = {}, body = {}, ctx = {}) {
  try {
    const p = path.replace(/\/+$/, '');
    if (method === 'GET' && p === '/api/health') { const st = await svc.state(); return ok({ ok: true, mode: st.mode, simLocked: ctx.simAllowed === false, ...st.services }); }
    if ((p.startsWith('/api/sim/') || p === '/api/labels') && ctx.simAllowed === false) return { status: 403, body: { error: 'Simulation controls are locked on the shared demo.' } };
    if (method === 'GET' && p === '/api/state') return ok(await svc.state(num(query.day), { privileged: ctx.simAllowed !== false }));
    if (method === 'POST' && p === '/api/bills') return ok(await svc.addBill(body || {}, { trusted: ctx.chemistTrusted !== false }));
    if (method === 'POST' && p === '/api/sim/reset') { await svc.reset(); return ok(await svc.state()); }
    if (method === 'POST' && p === '/api/sim/advance') return ok(await svc.advance());
    if (method === 'POST' && p === '/api/sim/day') return ok(await svc.setDay(Number((body || {}).day)));
    if (method === 'POST' && p === '/api/labels') return ok(await svc.label(body || {}));
    if (method === 'GET' && p === '/api/advice') return ok(await svc.advice(query.ward, query.syndrome, num(query.day)));
    if (method === 'GET' && p === '/api/scenario') return ok(svc.scenario());
    return { status: 404, body: { error: 'Not found' } };
  } catch (err) {
    if (err instanceof HttpError) return { status: err.status, body: { error: err.message } };
    console.error(err);
    return { status: 500, body: { error: 'Something went wrong on the server. Please try again.' } };
  }
}

function ok(body) { return { status: 200, body }; }
