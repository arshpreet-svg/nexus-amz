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
