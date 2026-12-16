import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.mjs';
import { createMemoryStore } from '../src/core/store-memory.mjs';
import { route } from '../src/core/router.mjs';
import { hashPassword, verifyPassword, signToken, verifyToken, DEMO_USERS } from '../src/core/auth.mjs';

const quiet = { error() {}, warn() {}, info() {} };
const mk = () => createService({ store: createMemoryStore(), log: quiet, mode: 'local' });
const demo = role => DEMO_USERS.find(u => u.role === role);

async function login(svc, role) {
  const u = demo(role);
  const r = await route(svc, 'POST', '/api/auth/login', {}, { username: u.username, password: u.password });
  assert.equal(r.status, 200, `${role} login`);
  return r.body.token;
}
const call = (svc, token, method, path, body = {}, query = {}) => route(svc, method, path, query, body, { token });

test('passwords are salted PBKDF2 hashes and verify only with the right password', async () => {
  const a = await hashPassword('Secret123'), b = await hashPassword('Secret123');
  assert.notEqual(a, b, 'salted');
  assert.ok(!a.includes('Secret123'));
  assert.equal(await verifyPassword('Secret123', a), true);
  assert.equal(await verifyPassword('Secret124', a), false);
  assert.equal(await verifyPassword('x', 'garbage'), false);
});

test('tokens are signed, expire, and reject tampering', async () => {
  const t = await signToken({ sub: 'a', role: 'admin', exp: Date.now() + 1000 }, 'k1');
  assert.equal((await verifyToken(t, 'k1')).sub, 'a');
  assert.equal(await verifyToken(t, 'k2'), null);
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'a', role: 'admin', exp: Date.now() + 1e9 })).toString('base64url');
  assert.equal(await verifyToken(`${forged}.${sig}`, 'k1'), null);
  assert.equal(await verifyToken(`${body}.${sig}x`, 'k1'), null);
  const old = await signToken({ sub: 'a', role: 'admin', exp: Date.now() - 1 }, 'k1');
  assert.equal(await verifyToken(old, 'k1'), null);
  assert.equal(await verifyToken('nonsense', 'k1'), null);
});

test('login: demo accounts work, wrong passwords and unknown users fail, failures are audited', async () => {
  const svc = mk();
  for (const role of ['admin', 'gov', 'chemist', 'hospital']) {
    const r = await route(svc, 'POST', '/api/auth/login', {}, { username: demo(role).username, password: demo(role).password });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.role, role);
    assert.ok(!('hash' in r.body.user));
  }
  assert.equal((await route(svc, 'POST', '/api/auth/login', {}, { username: 'admin', password: 'nope' })).status, 401);
  assert.equal((await route(svc, 'POST', '/api/auth/login', {}, { username: 'ghost', password: 'x' })).status, 401);
  assert.equal((await route(svc, 'POST', '/api/auth/login', {}, {})).status, 401);
  const admin = await login(svc, 'admin');
  const log = (await call(svc, admin, 'GET', '/api/audit')).body.entries;
  assert.ok(log.some(e => e.action === 'auth.failed'));
  assert.ok(log.some(e => e.action === 'auth.login' && e.actor === 'admin'));
});

test('every protected endpoint refuses anonymous and forged requests', async () => {
  const svc = mk();
  for (const [m, p] of [['GET', '/api/state'], ['POST', '/api/bills'], ['POST', '/api/sim/advance'], ['GET', '/api/users'], ['GET', '/api/audit'], ['POST', '/api/hospital'], ['GET', '/api/advice']]) {
    assert.equal((await route(svc, m, p, {}, {})).status, 401, `${m} ${p} anonymous`);
    assert.equal((await route(svc, m, p, {}, {}, { token: 'abc.def' })).status, 401, `${m} ${p} forged`);
  }
  assert.equal((await route(svc, 'GET', '/api/health')).status, 200);
});

test('roles: each account reaches only what it should', async () => {
  const svc = mk();
  const t = {};
  for (const r of ['admin', 'gov', 'chemist', 'hospital']) t[r] = await login(svc, r);
  const status = async (role, m, p, body) => (await call(svc, t[role], m, p, body)).status;

  // Simulation controls: super admin only.
  for (const r of ['gov', 'chemist', 'hospital']) assert.equal(await status(r, 'POST', '/api/sim/advance'), 403, r);
  assert.equal(await status('admin', 'POST', '/api/sim/advance'), 200);
  // User management and audit: super admin only.
  for (const r of ['gov', 'chemist', 'hospital']) { assert.equal(await status(r, 'GET', '/api/users'), 403); assert.equal(await status(r, 'GET', '/api/audit'), 403); }
  // Bills: chemist and admin.
  for (const r of ['gov', 'hospital']) assert.equal(await status(r, 'POST', '/api/bills', { ward: 'A', text: 'Dolo 650' }), 403);
  // Hospital reports: hospital and admin.
  for (const r of ['gov', 'chemist']) assert.equal(await status(r, 'POST', '/api/hospital', { ward: 'A', cases: { gastro: 1 } }), 403);
  // Advisories and alert labels: government and admin.
  for (const r of ['chemist', 'hospital']) assert.equal(await status(r, 'GET', '/api/advice'), 403);
  // Dashboard: reporting roles get reference data only, never counts or events.
  const slim = (await call(svc, t.chemist, 'GET', '/api/state')).body;
  assert.equal(slim.slim, true);
  assert.ok(!('counts' in slim) && !('events' in slim));
  assert.equal(slim.wards.length, 24);
  const full = (await call(svc, t.gov, 'GET', '/api/state')).body;
  assert.ok(full.counts && full.events);
  assert.equal(full.recentBills.length, 0, 'government does not see the raw bill feed');
});

test('a chemist can only report for their own ward and sees only their own bills', async () => {
  const svc = mk();
  const chem = await login(svc, 'chemist');
  const r = await call(svc, chem, 'POST', '/api/bills', { ward: 'A', text: 'Electral\nDolo 650' });
  assert.equal(r.status, 200);
  assert.equal(r.body.ward, demo('chemist').ward, 'ward is forced to the account ward');
  const admin = await login(svc, 'admin');
  await call(svc, admin, 'POST', '/api/bills', { ward: 'A', text: 'Electral' });
  const mine = (await call(svc, chem, 'GET', '/api/bills/mine')).body.bills;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].by, demo('chemist').username);
});

test('hospital reports are validated, scoped to the hospital ward, and feed the hospital series', async () => {
  const svc = mk();
  const hosp = await login(svc, 'hospital');
  const ward = demo('hospital').ward;
  const before = await svc.state();
  const day = before.currentDay;
  const base = before.hospital[ward].gastro[day];

  assert.equal((await call(svc, hosp, 'POST', '/api/hospital', { cases: {} })).status, 400);
  assert.equal((await call(svc, hosp, 'POST', '/api/hospital', { cases: { gastro: -1 } })).status, 400);
  assert.equal((await call(svc, hosp, 'POST', '/api/hospital', { cases: { gastro: 2.5 } })).status, 400);
  assert.equal((await call(svc, hosp, 'POST', '/api/hospital', { cases: { gastro: 3 }, day: day + 1 })).status, 400);
  assert.equal((await call(svc, hosp, 'POST', '/api/hospital', { cases: { gastro: 3 }, day: day - 20 })).status, 400);

  const ok = await call(svc, hosp, 'POST', '/api/hospital', { ward: 'A', cases: { gastro: 12, dengue: 0 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ward, ward, 'ward is forced to the account ward');
  const after = await svc.state();
  assert.equal(after.hospital[ward].gastro[day], base + 12);
  assert.equal(after.hospitalReported[ward].gastro[day], 12);

  // Re-submitting the same day replaces that hospital's figure instead of double counting.
  await call(svc, hosp, 'POST', '/api/hospital', { cases: { gastro: 5 } });
  assert.equal((await svc.state()).hospital[ward].gastro[day], base + 5);

  const mine = (await call(svc, hosp, 'GET', '/api/hospital')).body.reports;
  assert.ok(mine.every(r => r.by === demo('hospital').username));
  const gov = await login(svc, 'gov');
  assert.ok((await call(svc, gov, 'GET', '/api/hospital')).body.reports.length >= 2);
});

test('reported hospital cases can confirm a chemist alert', async () => {
  const svc = mk();
  await svc.setDay(40);
  const st = await svc.state();
  const signal = st.events.find(e => e.stage === 'signal');
  assert.ok(signal, 'the demo season has an unconfirmed dengue signal on day 40');
  const hosp = { username: 'h1', role: 'hospital' };
  for (let d = Math.max(0, st.currentDay - 13); d <= st.currentDay; d++) {
    await svc.addHospitalReport({ ward: signal.ward, day: d, cases: { [signal.syndrome]: d >= st.currentDay - 3 ? 60 : 1 } }, hosp);
  }
  const ev = (await svc.state()).events.find(e => e.ward === signal.ward && e.syndrome === signal.syndrome && e.onset === signal.onset);
  assert.equal(ev.stage, 'confirmed');
});

test('user management: create, sign in, change password, delete; guards hold', async () => {
  const svc = mk();
  const admin = await login(svc, 'admin');
  const bad = await call(svc, admin, 'POST', '/api/users', { username: 'X!', name: 'n', role: 'gov', password: 'abcdefg1' });
  assert.equal(bad.status, 400);
  assert.equal((await call(svc, admin, 'POST', '/api/users', { username: 'chem2', name: 'C2', role: 'chemist', password: 'abcdefg1' })).status, 400, 'chemist needs a ward');
  assert.equal((await call(svc, admin, 'POST', '/api/users', { username: 'weak', name: 'W', role: 'gov', password: 'short' })).status, 400);
  const made = await call(svc, admin, 'POST', '/api/users', { username: 'chem2', name: 'C2', role: 'chemist', ward: 'A', password: 'abcdefg1' });
  assert.equal(made.status, 200);
  assert.equal((await call(svc, admin, 'POST', '/api/users', { username: 'chem2', name: 'C2', role: 'chemist', ward: 'A', password: 'abcdefg1' })).status, 409);
  const t = (await route(svc, 'POST', '/api/auth/login', {}, { username: 'chem2', password: 'abcdefg1' })).body.token;
  assert.ok(t);
  assert.equal((await call(svc, admin, 'POST', '/api/users/password', { username: 'chem2', password: 'newpass99' })).status, 200);
  assert.equal((await route(svc, 'POST', '/api/auth/login', {}, { username: 'chem2', password: 'abcdefg1' })).status, 401);
  assert.equal((await call(svc, admin, 'POST', '/api/users/delete', { username: 'chem2' })).status, 200);
  assert.equal((await call(svc, t, 'GET', '/api/auth/me')).status, 401, 'deleted user is signed out at once');
  assert.equal((await call(svc, admin, 'POST', '/api/users/delete', { username: 'admin' })).status, 400, 'cannot delete self');
  const gov = await login(svc, 'gov');
  assert.equal((await call(svc, gov, 'POST', '/api/users/password', { username: 'admin', password: 'hijack123' })).status, 403);
  const users = (await call(svc, admin, 'GET', '/api/users')).body.users;
  assert.ok(users.every(u => !('hash' in u)));
});
