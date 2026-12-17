import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.mjs';
import { createMemoryStore } from '../src/core/store-memory.mjs';
import { dayToDate, simulatedCoverage } from '../src/core/simulate.mjs';
import { flagsFor, coverageChanged, unknownSpike } from '../src/core/confounders.mjs';
import { DICT_VERSION } from '../src/core/medicines.mjs';

const quiet = { error() {}, warn() {}, info() {} };
const mk = () => createService({ store: createMemoryStore(), log: quiet, mode: 'aws' });

test('a festival in the three days before an alert is flagged, and nothing is removed', () => {
  const on = flagsFor({ ward: 'M/E', onset: 16, broad: 0 }, { dateOf: dayToDate });
  assert.deepEqual(on.map(f => f.id), ['festival']);
  assert.match(on[0].detail, /Moharum/);
  assert.deepEqual(flagsFor({ ward: 'M/E', onset: 17, broad: 0 }, { dateOf: dayToDate }).map(f => f.id), ['festival']);
  assert.deepEqual(flagsFor({ ward: 'M/E', onset: 25, broad: 0 }, { dateOf: dayToDate }), []);
});

test('several groups rising together is flagged only from three other groups', () => {
  assert.deepEqual(flagsFor({ ward: 'M/E', onset: 25, broad: 2 }, { dateOf: dayToDate }), []);
  assert.deepEqual(flagsFor({ ward: 'M/E', onset: 25, broad: 3 }, { dateOf: dayToDate }).map(f => f.id), ['broad_rise']);
});

test('a change in reporting chemists is flagged from the simulated coverage', () => {
  assert.ok(simulatedCoverage('L', 36) - simulatedCoverage('L', 20) >= 15);
  assert.equal(coverageChanged(null, 'L', 40), null);
  assert.ok(coverageChanged((w, d) => simulatedCoverage(w, d), 'L', 38));
  assert.equal(coverageChanged((w, d) => simulatedCoverage(w, d), 'M/E', 38), null);
  assert.deepEqual(flagsFor({ ward: 'L', onset: 38, broad: 0 }, { dateOf: dayToDate, coverage: (w, d) => simulatedCoverage(w, d) }).map(f => f.id), ['chemist_change']);
});

test('unknown-medicine share is flagged only on a real jump with enough lines', () => {
  const row = (day, l, u) => ({ day, q: { l, u } });
  const calm = [...Array(35)].map((_, i) => row(i, 10, 1));
  assert.equal(unknownSpike(calm, 34), null);
  const jump = [...calm.slice(0, 28), ...[28, 29, 30, 31, 32, 33, 34].map(d => row(d, 10, 6))];
  const sp = unknownSpike(jump, 34);
  assert.ok(sp && sp.share >= 0.25);
  assert.equal(unknownSpike([row(34, 5, 5)], 34), null);
});

test('the service records bill quality, chemist coverage and the dictionary version', async () => {
  const store = createMemoryStore();
  const svc = createService({ store, log: quiet, mode: 'aws' });
  const unknown = n => [...Array(n)].map((_, i) => `Zzquack ${i} ${Math.random().toString(36).slice(2, 7)} tab`).join('\n');
  await svc.addBill({ ward: 'M/E', text: unknown(8) }, { by: 'chemist-a' });
  await svc.addBill({ ward: 'M/E', text: unknown(8) }, { by: 'chemist-b' });
  await svc.addBill({ ward: 'M/E', text: unknown(8) }, { by: 'chemist-b' });
  const cov = await store.getCoverage();
  assert.equal(cov.length, 1);
  assert.equal(cov[0].n, 2);
  const st = await svc.state(undefined, { privileged: false });
  assert.deepEqual(st.dataQuality.unknownSpikeWards, ['M/E']);
  assert.equal(st.dataQuality.dictionaryChanged, false);
  const bill = (await store.recentBills(1))[0];
  assert.equal(bill.dictVersion, DICT_VERSION);
});

test('a changed dictionary version is reported to the dashboard', async () => {
  const store = createMemoryStore();
  const svc = createService({ store, log: quiet, mode: 'aws' });
  await svc.state();
  const meta = await store.getMeta();
  await store.putMeta({ ...meta, dictVersion: 'older-version' });
  const st = await svc.state(undefined, { privileged: false });
  assert.equal(st.dataQuality.dictionaryChanged, true);
  assert.equal(st.dataQuality.dictionaryWas, 'older-version');
});

test('simulated outbreaks carry no spurious flags and flags never print counts', async () => {
  const svc = mk();
  for (const d of [36, 44, 52, 59]) {
    await svc.setDay(d);
    const st = await svc.state(d, { privileged: false });
    for (const e of st.events) {
      assert.ok(Array.isArray(e.flags));
      assert.ok(!('broad' in e) && !('trigger' in e));
      for (const f of e.flags) assert.ok(!/\d+ (bills|cases)/.test(f.text));
    }
  }
});

test('the alert export is masked, labelled, and never calls a signal a case count', async () => {
  const { route } = await import('../src/core/router.mjs');
  const svc = mk();
  await svc.setDay(52);
  const st0 = await svc.state(52, { privileged: false });
  const e0 = st0.events.find(e => e.ward === 'M/E');
  await svc.label({ ward: e0.ward, syndrome: e0.syndrome, onset: e0.onset, verdict: 'false' });
  const out = await svc.exportEvents(52);
  assert.equal(out.count, st0.events.length);
  assert.ok(out.csv.startsWith('signal_id,as_of_date,city,ward_code'));
  assert.ok(!/\bcases?\b/i.test(out.csv) && !/outbreak confirmed/i.test(out.csv));
  const row = out.rows.find(r => r.ward_code === 'M/E' && r.symptom_group.startsWith('Diarrhoea'));
  assert.equal(row.officer_review, 'false alarm');
  assert.match(row.note, /not a count of patients/);
  for (const r of out.rows) for (const k of ['observed_bills_3d', 'expected_bills_3d']) assert.ok(r[k] === '' || Number.isInteger(r[k]));
  const hidden = st0.events.filter(e => e.explain.hidden);
  for (const e of hidden) assert.equal(out.rows.find(r => r.ward_code === e.ward && r.signal_start_date === e.onsetDate).observed_bills_3d, '');
  const user = { username: 'u', role: 'gov', ward: null };
  const res = await route(svc, 'GET', '/api/events/export', { day: '52' }, {}, { user });
  assert.equal(res.status, 200);
  assert.equal(res.body.count, out.count);
  const denied = await route(svc, 'GET', '/api/events/export', {}, {}, { user: { username: 'c', role: 'chemist', ward: 'M/E' } });
  assert.equal(denied.status, 403);
});

test('csv cells are quoted and spreadsheet formulas are neutralised', async () => {
  const { csvCell } = await import('../src/core/export.mjs');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell(null), '');
});

test('daily counts can be uploaded as a csv, once, for the right ward, without bill text', async () => {
  const { route } = await import('../src/core/router.mjs');
  const store = createMemoryStore();
  const svc = createService({ store, log: quiet, mode: 'aws' });
  const st = await svc.state();
  const date = st.currentDate;
  const chemist = { username: 'chem1', role: 'chemist', ward: 'M/E' };
  const csv = `date,ward,total_bills,gastro,fever\n${date},M/E,120,9,14\n`;
  const b0 = (await store.getDays()).find(i => i.ward === 'M/E' && i.day === st.currentDay);
  const before = { total: b0.total, c: { ...b0.c } };
  const r1 = await route(svc, 'POST', '/api/counts', {}, { csv }, { user: chemist });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.applied, 1);
  assert.equal(r1.body.bills, 120);
  const after = (await store.getDays()).find(i => i.ward === 'M/E' && i.day === st.currentDay);
  assert.equal(after.total - before.total, 120);
  assert.equal(after.c.gastro - before.c.gastro, 9);
  assert.equal(after.c.fever - before.c.fever, 14);
  assert.equal((await store.getCoverage()).some(c => c.ward === 'M/E' && c.n === 1), true);
  const again = await route(svc, 'POST', '/api/counts', {}, { csv }, { user: chemist });
  assert.equal(again.body.applied, 0);
  assert.match(again.body.problems[0], /already sent/);
  const wrong = await route(svc, 'POST', '/api/counts', {}, { csv: `date,ward,total_bills,gastro\n${date},K/E,50,2\n` }, { user: chemist });
  assert.equal(wrong.body.applied, 0);
  assert.match(wrong.body.problems[0], /not your ward/);
  const bad = await route(svc, 'POST', '/api/counts', {}, { csv: `date,ward,total_bills,gastro\n${date},M/E,10,11\n` }, { user: { ...chemist, username: 'chem2' } });
  assert.equal(bad.body.applied, 0);
  assert.match(bad.body.problems[0], /0 to total_bills/);
  const held = await route(svc, 'POST', '/api/counts', {}, { csv: `date,ward,total_bills,gastro\n${date},M/E,40,1\n` }, { user: { ...chemist, username: 'chem3' }, chemistTrusted: false });
  assert.equal(held.body.applied, 0);
  assert.equal(held.body.held, 1);
  const noRole = await route(svc, 'POST', '/api/counts', {}, { csv }, { user: { username: 'h', role: 'hospital', ward: 'M/E' } });
  assert.equal(noRole.status, 403);
  const empty = await route(svc, 'POST', '/api/counts', {}, { csv: '' }, { user: chemist });
  assert.equal(empty.status, 400);
});

test('the bill-reading scorer counts recall, precision and group accuracy and lists misses', async () => {
  const { scoreOcr, readCsv } = await import('../src/eval/ocr-score.mjs');
  const truth = readCsv('bill_id,medicine,group\nb1,Electral,gastro\nb1,Dolo 650,fever\nb1,Mystery Syrup,\nb2,Zincovit,\nb2,ORS,gastro\n');
  const got = readCsv('bill_id,medicine,group\nb1,ORS powder,gastro\nb1,Paracetamol,gastro\nb1,Extra Thing,\nb2,Zinc,gastro\n');
  const r = scoreOcr(truth, got);
  assert.equal(r.bills, 2);
  assert.equal(r.recall.n, 5);
  assert.equal(r.recall.k, 2);
  assert.equal(r.precision.n, 4);
  assert.equal(r.precision.k, 2);
  assert.equal(r.groupAccuracy.n, 2);
  assert.equal(r.groupAccuracy.k, 1);
  assert.ok(r.commonMisses.some(([n]) => n === 'Mystery Syrup'));
  assert.ok(r.recall.interval[0] < 0.4 && r.recall.interval[1] > 0.4);
  const empty = scoreOcr([], []);
  assert.equal(empty.recall.value, null);
});

import { stockoutDip, monthStartHit, seriesFrom, MONTH_START_GROUPS } from '../src/core/confounders.mjs';

test('stockout flag needs two or more near-zero days with normal total bills', () => {
  const xs = Array(40).fill(6), ts = Array(40).fill(100);
  xs[28] = 0; xs[29] = 1;
  const series = { xs, ts };
  assert.deepEqual(stockoutDip(series, 33), { days: 2, endDay: 29 });
  const one = { xs: xs.slice(), ts }; one[ 'xs' ][29] = 6;
  assert.equal(stockoutDip(one, 33), null);
  const quiet = { xs, ts: ts.map((t, d) => (d === 28 || d === 29 ? 20 : t)) };
  assert.equal(stockoutDip(quiet, 33), null);
  const small = { xs: Array(40).fill(1).map((v, d) => (d === 28 || d === 29 ? 0 : v)), ts };
  assert.equal(stockoutDip(small, 33), null);
  assert.equal(stockoutDip(null, 33), null);
  assert.equal(stockoutDip({ xs: Array(12).fill(6), ts: Array(12).fill(100) }, 11), null);
});

test('month-start flag covers only the chosen groups and the first five days', () => {
  const dateOf = d => new Date(Date.UTC(2026, 6, 1 + d)).toISOString().slice(0, 10);
  assert.ok(monthStartHit({ syndrome: 'respiratory', onset: 1 }, dateOf));
  assert.ok(monthStartHit({ syndrome: 'fever', onset: 6 }, dateOf));
  assert.equal(monthStartHit({ syndrome: 'respiratory', onset: 12 }, dateOf), null);
  assert.equal(monthStartHit({ syndrome: 'gastro', onset: 1 }, dateOf), null);
  assert.deepEqual(MONTH_START_GROUPS, ['respiratory', 'fever']);
});

test('flagsFor adds stockout and month-start flags and never removes an alert', () => {
  const items = [];
  for (let d = 0; d < 40; d++) items.push({ ward: 'K/E', day: d, total: 100, c: { gastro: d === 28 || d === 29 ? 0 : 6, respiratory: 6 } });
  const dateOf = d => new Date(Date.UTC(2026, 6, 1 + d)).toISOString().slice(0, 10);
  const series = seriesFrom(items);
  const gastro = flagsFor({ ward: 'K/E', syndrome: 'gastro', onset: 33 }, { dateOf, series });
  assert.deepEqual(gastro.map(f => f.id), ['stockout']);
  const resp = flagsFor({ ward: 'K/E', syndrome: 'respiratory', onset: 2 }, { dateOf, series });
  assert.deepEqual(resp.map(f => f.id), ['month_start']);
  assert.match(gastro[0].text, /ran out of stock/);
  assert.match(resp[0].text, /has not been checked for Mumbai/);
});
