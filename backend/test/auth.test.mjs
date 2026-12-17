import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.mjs';
import { createMemoryStore, createSharedMemory } from '../src/core/store-memory.mjs';
import { createPlatform } from '../src/core/platform.mjs';
import { loadDatasets } from '../src/load-datasets.mjs';
import { parseCsv, buildDataset } from '../src/core/dataset.mjs';
import { route } from '../src/core/router.mjs';
import { hashPassword, verifyPassword, signToken, verifyToken, DEMO_USERS } from '../src/core/auth.mjs';

const quiet = { error() {}, warn() {}, info() {} };
const NOW = () => Date.parse('2026-12-16T11:00:00+05:30');
const DATA = loadDatasets();
const mk = () => { const sh = createSharedMemory(); return createPlatform({ storeFor: () => createMemoryStore(sh), datasets: DATA, now: NOW, log: quiet, mode: 'local' }); };
const mkSingle = () => createService({ store: createMemoryStore(), log: quiet, mode: 'local' });
const demo = role => DEMO_USERS.find(u => u.role === role);

async function login(svc, role) {
  const u = demo(role);
  const r = await route(svc, 'POST', '/api/auth/login', {}, { username: u.username, password: u.password });
  assert.equal(r.status, 200, `${role} login`);
  return r.body.token;
}
const call = (svc, token, method, path, body = {}, query = {}, workspace) => route(svc, method, path, query, body, { token, workspace });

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
  assert.equal((await call(svc, t.admin, 'POST', '/api/sim/advance', {}, {}, 'sim-mumbai')).status, 200);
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
  assert.equal(slim.wards.length, 6, 'Nashik chemist sees the six Nashik divisions');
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
  await call(svc, admin, 'POST', '/api/bills', { ward: 'PV', text: 'Electral' }, {}, 'live-nashik');
  const mine = (await call(svc, chem, 'GET', '/api/bills/mine')).body.bills;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].by, demo('chemist').username);
});

test('hospital reports are validated, scoped to the hospital ward, and feed the hospital series', async () => {
  const P = mk();
  const svc = P.forWorkspace('live-nashik');
  const hosp = await login(P, 'hospital');
  const ward = demo('hospital').ward;
  const before = await svc.state();
  const day = before.currentDay;
  const base = before.hospital[ward].gastro[day];

  assert.equal((await call(P, hosp, 'POST', '/api/hospital', { cases: {} })).status, 400);
  assert.equal((await call(P, hosp, 'POST', '/api/hospital', { cases: { gastro: -1 } })).status, 400);
  assert.equal((await call(P, hosp, 'POST', '/api/hospital', { cases: { gastro: 2.5 } })).status, 400);
  assert.equal((await call(P, hosp, 'POST', '/api/hospital', { cases: { gastro: 3 }, day: day + 1 })).status, 400);
  assert.equal((await call(P, hosp, 'POST', '/api/hospital', { cases: { gastro: 3 }, day: day - 20 })).status, 400);

  const ok = await call(P, hosp, 'POST', '/api/hospital', { ward: 'A', cases: { gastro: 12, dengue: 0 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ward, ward, 'ward is forced to the account ward');
  const after = await svc.state();
  assert.equal(after.hospital[ward].gastro[day], base + 12);
  assert.equal(after.hospitalReported[ward].gastro[day], 12);

  // Re-submitting the same day replaces that hospital's figure instead of double counting.
  await call(P, hosp, 'POST', '/api/hospital', { cases: { gastro: 5 } });
  assert.equal((await svc.state()).hospital[ward].gastro[day], base + 5);

  const mine = (await call(P, hosp, 'GET', '/api/hospital')).body.reports;
  assert.ok(mine.every(r => r.by === demo('hospital').username));
  const gov = await login(P, 'gov');
  assert.ok((await call(P, gov, 'GET', '/api/hospital', {}, {}, 'live-nashik')).body.reports.length >= 2);
});

test('reported hospital cases can confirm a chemist alert', async () => {
  const svc = mkSingle();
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

test('workspaces: each account only opens the cities it belongs to', async () => {
  const P = mk();
  assert.deepEqual(P.workspaces.map(w => w.id), ['live-nashik', 'sim-nashik', 'sim-mumbai']);
  const ws = async user => {
    const u = DEMO_USERS.find(x => x.username === user);
    return (await route(P, 'POST', '/api/auth/login', {}, { username: u.username, password: u.password })).body;
  };
  assert.deepEqual((await ws('admin')).workspaces.map(w => w.id), ['live-nashik', 'sim-nashik', 'sim-mumbai']);
  assert.deepEqual((await ws('nmc.health')).workspaces.map(w => w.id), ['live-nashik', 'sim-nashik']);
  assert.deepEqual((await ws('chemist.panchavati')).workspaces.map(w => w.id), ['live-nashik', 'sim-nashik']);
  assert.deepEqual((await ws('hospital.panchavati')).workspaces.map(w => w.id), ['live-nashik', 'sim-nashik']);
  const bmc = await ws('bmc.health');
  assert.deepEqual(bmc.workspaces.map(w => w.id), ['sim-mumbai']);
  assert.equal((await call(P, bmc.token, 'GET', '/api/state', {}, {}, 'live-nashik')).status, 403);
  const st = (await call(P, bmc.token, 'GET', '/api/state', {}, {}, 'sim-mumbai')).body;
  assert.equal(st.workspace.city, 'mumbai');
  assert.equal(st.wards.length, 24);
});

test('workspaces keep their data apart', async () => {
  const P = mk();
  const admin = (await route(P, 'POST', '/api/auth/login', {}, { username: 'admin', password: demo('admin').password })).body.token;
  const before = (await call(P, admin, 'GET', '/api/state', {}, {}, 'sim-nashik')).body.stats.billsAnalysed;
  const r = await call(P, admin, 'POST', '/api/bills', { ward: 'PV', text: 'Electral\nDolo 650' }, {}, 'live-nashik');
  assert.equal(r.status, 200);
  assert.equal((await call(P, admin, 'GET', '/api/state', {}, {}, 'sim-nashik')).body.stats.billsAnalysed, before);
  assert.equal((await call(P, admin, 'POST', '/api/bills', { ward: 'PV', text: 'Dolo 650' }, {}, 'sim-mumbai')).status, 400, 'Nashik ward is not valid in Mumbai');
  assert.equal((await call(P, admin, 'POST', '/api/sim/advance', {}, {}, 'live-nashik')).status, 409, 'no replay on live data');
  assert.equal((await call(P, admin, 'POST', '/api/sim/advance', {}, {}, 'sim-nashik')).status, 200);
});

test('live workspace: dataset dates, partner hospital confirmation, and bills land on today', async () => {
  const P = mk();
  const live = P.forWorkspace('live-nashik');
  const st = await live.state();
  assert.equal(st.workspace.kind, 'live');
  assert.equal(st.date, '2026-12-16');
  assert.equal(st.wards.length, 6);
  assert.equal(st.dataset.status, 'live');
  const gastro = st.events.find(e => e.ward === 'PV' && e.syndrome === 'gastro');
  assert.ok(gastro && gastro.active, 'active diarrhoea / gastro alert in Panchavati');
  assert.equal(gastro.confirmedBy, 'hospital');
  assert.ok(st.events.every(e => e.syndrome === 'gastro'), 'Nashik live alerts are water-borne only; dengue patients but no dengue alert');
  const bill = await live.addBill({ ward: 'NR', text: 'Electral' });
  assert.equal(bill.date, '2026-12-16');
});

test('dataset loader: parses quoted CSV, rejects bad rows, needs data', () => {
  const rows = parseCsv('a,b\n"x, y","say ""hi"""\n\n1,2\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'say "hi"' }, { a: '1', b: '2' }]);
  const d = buildDataset({
    chemistCsv: 'date,ward,total_bills,gastro\n2026-01-01,PV,10,2\n2026-01-02,ZZ,5,1\nbad,PV,1,1\n',
    hospitalCsv: 'date,hospital,ward,dengue\n2026-01-03,H,PV,4\n', wardIds: ['PV']
  });
  assert.equal(d.startDate, '2026-01-01');
  assert.equal(d.lastDay, 2);
  assert.equal(d.meta.skippedRows, 2);
  assert.equal(d.hospital.PV.dengue[2], 4);
  assert.throws(() => buildDataset({ chemistCsv: 'date,ward\n', hospitalCsv: '', wardIds: ['PV'] }), /empty/);
  assert.throws(() => buildDataset({ chemistCsv: 'date,ward,total_bills,gastro\n2026-01-01,PV,10,-3\n', wardIds: ['PV'] }), /whole number/);
});

test('data corrections: super admin only, refused without confirmation and reason, audited, recalculated', async () => {
  const P = mk();
  const token = async role => (await route(P, 'POST', '/api/auth/login', {}, { username: demo(role).username, password: demo(role).password })).body.token;
  const admin = await token('admin'), gov = await token('gov'), hosp = await token('hospital');
  const ws = 'sim-nashik';
  const rows = (await call(P, admin, 'GET', '/api/data/days', {}, { ward: 'PV' }, ws)).body.rows;
  assert.equal(rows.length, 14);
  const today = rows[0];
  const body = { ward: 'PV', day: today.day, values: { dengue: today.counts.dengue + 30, total: today.total + 30 } };

  assert.equal((await call(P, gov, 'POST', '/api/data/day', { ...body, confirm: true, reason: 'fixing a typo' }, {}, ws)).status, 403);
  assert.equal((await call(P, admin, 'POST', '/api/data/day', body, {}, ws)).status, 428, 'no confirmation');
  assert.equal((await call(P, admin, 'POST', '/api/data/day', { ...body, confirm: true, reason: 'short' }, {}, ws)).status, 428, 'reason too short');
  assert.equal((await call(P, admin, 'POST', '/api/data/day', { ...body, values: { dengue: today.total + 99 }, confirm: true, reason: 'checking the guard' }, {}, ws)).status, 400, 'group above total');

  const ok = await call(P, admin, 'POST', '/api/data/day', { ...body, confirm: true, reason: 'Late bills from a chemist' }, {}, ws);
  assert.equal(ok.status, 200);
  const after = (await call(P, admin, 'GET', '/api/data/days', {}, { ward: 'PV' }, ws)).body.rows[0];
  assert.equal(after.counts.dengue, today.counts.dengue + 30);
  assert.equal(after.total, today.total + 30);
  const log = (await call(P, admin, 'GET', '/api/audit')).body.entries;
  assert.ok(log.some(e => e.action === 'data.edit' && /Late bills from a chemist/.test(e.detail) && /dengue/.test(e.detail)));

  // Live data: dataset figures are corrected through adjustments, without touching the files.
  const liveRows = (await call(P, admin, 'GET', '/api/data/days', {}, { ward: 'NR' }, 'live-nashik')).body.rows;
  const d0 = liveRows[2];
  assert.equal((await call(P, admin, 'POST', '/api/data/day', { ward: 'NR', day: d0.day, values: { total: d0.total + 5 }, confirm: true, reason: 'missing pharmacy batch' }, {}, 'live-nashik')).status, 200);
  assert.equal((await call(P, admin, 'GET', '/api/data/days', {}, { ward: 'NR' }, 'live-nashik')).body.rows[2].total, d0.total + 5);

  // Hospital entries.
  await call(P, hosp, 'POST', '/api/hospital', { cases: { dengue: 4 } }, {}, 'live-nashik');
  const entry = (await call(P, admin, 'GET', '/api/hospital', {}, {}, 'live-nashik')).body.reports[0];
  const edit = { ward: entry.ward, day: entry.day, syndrome: entry.syndrome, by: entry.by, cases: 9 };
  assert.equal((await call(P, admin, 'POST', '/api/data/hospital', edit, {}, 'live-nashik')).status, 428);
  assert.equal((await call(P, admin, 'POST', '/api/data/hospital', { ...edit, confirm: true, reason: 'Hospital sent a correction' }, {}, 'live-nashik')).status, 200);
  assert.equal((await call(P, admin, 'GET', '/api/hospital', {}, {}, 'live-nashik')).body.reports[0].cases, 9);
});

test('hospital CSV import: own ward only, validates rows, replaces figures and feeds the series', async () => {
  const P = mk();
  const hosp = (await route(P, 'POST', '/api/auth/login', {}, { username: demo('hospital').username, password: demo('hospital').password })).body.token;
  const gov = (await route(P, 'POST', '/api/auth/login', {}, { username: demo('gov').username, password: demo('gov').password })).body.token;
  const csv = [
    'date,hospital,ward,gastro,dengue,lepto,malaria,fever,respiratory',
    '2026-12-14,"Partner hospital, Peth Road",PV,6,1,0,0,8,7',
    '2026-12-15,,PV,7,,,,9,',
    '2026-12-15,,NR,3,0,0,0,1,1',
    '2026-12-31,,PV,1,0,0,0,1,1',
    'not-a-date,,PV,1,0,0,0,1,1',
    '2026-12-16,,PV,abc,0,0,0,1,1'
  ].join('\n');
  assert.equal((await call(P, gov, 'POST', '/api/hospital/import', { csv }, {}, 'live-nashik')).status, 403);
  const before = (await P.forWorkspace('live-nashik').state()).hospital.PV.gastro;
  const r = await call(P, hosp, 'POST', '/api/hospital/import', { csv }, {}, 'live-nashik');
  assert.equal(r.status, 200);
  assert.equal(r.body.imported, 2);
  assert.equal(r.body.skipped, 4);
  assert.ok(r.body.problems.some(p => /not your ward/.test(p)) && r.body.problems.some(p => /outside/.test(p)));
  const st = await P.forWorkspace('live-nashik').state();
  const d14 = st.hospital.PV.gastro.length - 3;
  assert.equal(st.hospital.PV.gastro[d14], before[d14] + 6);
  await call(P, hosp, 'POST', '/api/hospital/import', { csv: 'date,ward,gastro\n2026-12-14,PV,2\n' }, {}, 'live-nashik');
  assert.equal((await P.forWorkspace('live-nashik').state()).hospital.PV.gastro[d14], before[d14] + 2, 're-import replaces, does not add');
  assert.equal((await call(P, hosp, 'POST', '/api/hospital/import', { csv: 'foo,bar\n1,2\n' }, {}, 'live-nashik')).status, 400);
});

test('sources: officials can trace a ward-day back to the dataset, each chemist and each hospital', async () => {
  const P = mk();
  const tok = async role => (await route(P, 'POST', '/api/auth/login', {}, { username: demo(role).username, password: demo(role).password })).body.token;
  const admin = await tok('admin'), gov = await tok('gov'), chem = await tok('chemist'), hosp = await tok('hospital');
  await call(P, chem, 'POST', '/api/bills', { text: 'Electral\nZinconia 20 mg' }, {}, 'live-nashik');
  await call(P, chem, 'POST', '/api/bills', { text: 'Dolo 650' }, {}, 'live-nashik');
  await call(P, hosp, 'POST', '/api/hospital', { cases: { gastro: 3 } }, {}, 'live-nashik');
  assert.equal((await call(P, chem, 'GET', '/api/sources', {}, { ward: 'PV' }, 'live-nashik')).status, 403);
  assert.equal((await call(P, hosp, 'GET', '/api/sources', {}, { ward: 'PV' }, 'live-nashik')).status, 403);

  const r = (await call(P, admin, 'GET', '/api/sources', {}, { ward: 'PV' }, 'live-nashik')).body;
  assert.equal(r.fromDate, '2026-12-16');
  assert.equal(r.toDate, '2026-12-16');
  const sum = k => r.chemist.reduce((a, x) => a + x.bills, 0);
  assert.equal(sum(), r.total.bills, 'sources add up to the total');
  const shop = r.chemist.find(x => x.kind === 'chemist');
  assert.equal(shop.by, 'chemist.panchavati');
  assert.equal(shop.bills, 2);
  assert.equal(shop.counts.gastro, 1);
  assert.ok(r.chemist.some(x => x.kind === 'dataset'));
  assert.ok(r.hospital.some(x => x.kind === 'dataset' && /Partner hospital/.test(x.label)));
  const viaApp = r.hospital.find(x => x.kind === 'hospital');
  assert.equal(viaApp.counts.gastro, 3);
  const hospSum = r.hospital.reduce((a, x) => a + x.counts.gastro, 0);
  assert.equal(hospSum, r.hospitalTotal.gastro, 'hospital sources add up to the hospital series');

  const g = (await call(P, gov, 'GET', '/api/sources', {}, { ward: 'PV' }, 'live-nashik')).body;
  assert.equal(g.masked, true);
  assert.equal(g.chemist.find(x => x.kind === 'chemist').bills, null, 'government sees small counts masked');

  const bmc = (await route(P, 'POST', '/api/auth/login', {}, { username: 'bmc.health', password: 'Health@2026' })).body.token;
  const sim = (await call(P, bmc, 'GET', '/api/sources', {}, { ward: 'M/E' }, 'sim-mumbai')).body;
  assert.ok(sim.chemist.some(x => x.kind === 'simulated') && sim.hospital.some(x => x.kind === 'simulated'));
});

test('sources over a date range: totals add up, ranges are clipped to available data, empty ranges say so', async () => {
  const P = mk();
  const admin = (await route(P, 'POST', '/api/auth/login', {}, { username: 'admin', password: demo('admin').password })).body.token;
  const q = query => call(P, admin, 'GET', '/api/sources', {}, { ward: 'PV', ...query }, 'live-nashik');
  const m3 = (await q({ from: '2026-09-17', to: '2026-12-16' })).body;
  assert.equal(m3.fromDate, '2026-09-19', 'clipped to the first day of data');
  assert.equal(m3.clipped, true);
  assert.equal(m3.days, 89);
  assert.equal(m3.chemist.reduce((a, x) => a + x.bills, 0), m3.total.bills);
  assert.equal(m3.hospital.reduce((a, x) => a + x.counts.gastro, 0), m3.hospitalTotal.gastro);
  const week = (await q({ from: '2026-12-10', to: '2026-12-16' })).body;
  assert.equal(week.days, 7);
  assert.ok(week.total.bills < m3.total.bills);
  const swapped = (await q({ from: '2026-12-16', to: '2026-12-10' })).body;
  assert.equal(swapped.total.bills, week.total.bills, 'from/to in either order');
  const none = (await q({ from: '2026-01-01', to: '2026-01-31' })).body;
  assert.equal(none.empty, true);
  assert.equal(none.chemist.length, 0);
});
