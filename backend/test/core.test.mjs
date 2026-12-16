import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchMedicine, classifyLines } from '../src/core/medicines.mjs';
import { generateSeason, hospitalCases, OUTBREAKS, SEASON } from '../src/core/simulate.mjs';
import { analyze, score, scanSeries } from '../src/core/detect.mjs';
import { createService } from '../src/core/service.mjs';
import { createMemoryStore } from '../src/core/store-memory.mjs';
import { route } from '../src/core/router.mjs';

const ADMIN = { user: { username: 'admin', role: 'admin' } };

test('recognises common Indian brands and ignores strength and form', () => {
  assert.equal(matchMedicine('DOLO 650 TAB 15s')?.syndrome, 'fever');
  assert.equal(matchMedicine('Electral Powder 21g x4')?.syndrome, 'gastro');
  assert.equal(matchMedicine('Caripill Tablet')?.syndrome, 'dengue');
  assert.equal(matchMedicine('Doxy-1 L-DR Forte Cap')?.syndrome, 'lepto');
  assert.equal(matchMedicine('O2 Tablet')?.syndrome, 'gastro');
  assert.equal(matchMedicine('Ascoril LS Syrup 100ml')?.syndrome, 'respiratory');
  assert.equal(matchMedicine('Lumerax 80 Tab')?.syndrome, 'malaria');
});

test('does not match shop text, totals or unrelated words', () => {
  for (const line of ['Shree Ganesh Medical Stores', 'Total Rs 245.00', 'GSTIN 27ABCDE1234F1Z5', 'Zincovit multivitamin', 'Mr. Doxyram Patil', 'Ramesh Kumar']) {
    assert.equal(matchMedicine(line), null, line);
  }
});

test('classifyLines separates medicines from other lines', () => {
  const r = classifyLines(['Apollo Pharmacy', 'Crocin Advance', 'ORS sachet', 'Total 120']);
  assert.deepEqual(r.items.map(i => i.syndrome), ['fever', 'gastro']);
  assert.deepEqual(r.unmatched, ['Apollo Pharmacy', 'Total 120']);
});

test('detector finds all three hidden outbreaks before hospital reports, with no other alerts', () => {
  const R = analyze(generateSeason(), SEASON.days - 1, hospitalCases);
  for (const o of OUTBREAKS) {
    const e = R.events.find(e => e.ward === o.ward && e.syndrome === o.syndrome);
    assert.ok(e, `missed ${o.ward} ${o.syndrome}`);
    assert.ok(e.lead > 0, `${o.ward} ${o.syndrome} lead ${e.lead}`);
  }
  const unexpected = R.events.filter(e => !OUTBREAKS.some(o => o.ward === e.ward && (o.syndrome === e.syndrome || o.also[e.syndrome])));
  assert.deepEqual(unexpected, []);
});

test('an ongoing outbreak stays flagged on the map while its alert is active', () => {
  for (let day = 20; day < SEASON.days; day++) {
    const R = analyze(generateSeason(), day, hospitalCases);
    for (const e of R.events.filter(e => e.active && e.last === day)) {
      assert.ok(['alert', 'high'].includes(R.levels[e.ward][e.syndrome].level), `day ${day} ${e.ward} ${e.syndrome}`);
    }
  }
});

test('more chemists reporting (Kurla volume jump) does not raise an alert', () => {
  const R = analyze(generateSeason(), SEASON.days - 1, hospitalCases);
  assert.equal(R.events.filter(e => e.ward === 'L').length, 0);
});

test('a single spike day is only a watch, never an alert', () => {
  const xs = new Array(30).fill(10); xs[29] = 60;
  assert.notEqual(score(xs, 29).level, 'normal');
  const totals = new Array(30).fill(100); totals[29] = 150;
  assert.equal(scanSeries(xs, totals, 29)[29].level, 'watch');
});

test('service: advance days, notify once per alert episode, add bills', async () => {
  const sent = [];
  const svc = createService({ store: createMemoryStore(), notify: async (s, m) => sent.push({ s, m }), log: { error() {} } });
  let st = await svc.state();
  assert.equal(st.day, SEASON.firstPlayableDay);
  assert.equal(st.wards.length, 24);
  for (let d = st.day; d < SEASON.days - 1; d++) await svc.advance();
  st = await svc.state();
  assert.equal(st.day, SEASON.days - 1);
  for (const o of OUTBREAKS) assert.ok(sent.some(x => x.s.includes(`ward ${o.ward}`)), `no notification for ${o.ward}`);
  const before = sent.length;
  await svc.notifyNew(st.day);
  assert.equal(sent.length, before, 'notifications must not repeat');

  const bill = await svc.addBill({ ward: 'K/E', text: 'Caripill\nDolo 650\nApollo Pharmacy' });
  assert.deepEqual(bill.syndromes.sort(), ['dengue', 'fever']);
  const st2 = await svc.state(undefined, { privileged: true });
  assert.equal(st2.recentBills[0].ward, 'K/E');
  assert.ok(!JSON.stringify(st2.recentBills).includes('Apollo'), 'raw bill text must not be stored');
});

test('router: errors are clean JSON with the right status', async () => {
  const svc = createService({ store: createMemoryStore(), log: { error() {} } });
  assert.equal((await route(svc, 'POST', '/api/bills', {}, { ward: 'XX', text: 'dolo' }, ADMIN)).status, 400);
  assert.equal((await route(svc, 'POST', '/api/bills', {}, { ward: 'A', image: 'abc' }, ADMIN)).status, 501);
  assert.equal((await route(svc, 'GET', '/api/nope', {}, {}, ADMIN)).status, 404);
  const adv = await route(svc, 'GET', '/api/advice', { ward: 'M/E', syndrome: 'gastro' }, {}, ADMIN);
  assert.equal(adv.status, 200);
  assert.match(adv.body.text, /Recommended first steps/);
});

test('AI failure falls back to dictionary and template', async () => {
  const ai = { classifyUnknown: async () => { throw new Error('down'); }, advise: async () => { throw new Error('down'); } };
  const svc = createService({ store: createMemoryStore(), ai, log: { error() {} } });
  const bill = await svc.addBill({ ward: 'A', text: 'Electral\nSomeNewBrand 500' });
  assert.deepEqual(bill.syndromes, ['gastro']);
  const adv = await svc.advice('A', 'gastro');
  assert.equal(adv.source, 'template');
});

test('OCR failure returns a clear 503 and counts nothing', async () => {
  const ocr = async () => { throw new Error('SubscriptionRequiredException'); };
  const svc = createService({ store: createMemoryStore(), ocr, log: { error() {} } });
  await assert.rejects(() => svc.addBill({ ward: 'A', image: 'data:image/jpeg;base64,' + 'A'.repeat(400) }), err => err.status === 503 && /Type the medicines/.test(err.message));
});
