import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSeason, hospitalCases, SEASON, NOISE_OFF, intensity, OUTBREAKS } from '../src/core/simulate.mjs';
import { cusumSeries, calibrateThreshold, scanSeries, thresholds, buildMatrix, CUSUM_H, T } from '../src/core/detect.mjs';
import { METHODS, methodById, buildDetector } from '../src/eval/methods.mjs';
import { prepareSeason, prepareSeasons, evaluateSeason, wilson, summarize, pickTheta, range, DAYS } from '../src/eval/harness.mjs';

const ADMIN_USER = { username: 'admin', role: 'admin' };
const ADMIN_CTX = { user: ADMIN_USER };
const flat = (n, v, jitter = 0) => Array.from({ length: n }, (_, i) => v + (jitter ? ((i * 7) % 5) - 2 : 0));

test('default simulation is unchanged by the noise options', () => {
  const a = generateSeason();
  assert.deepEqual(a, generateSeason({ ...NOISE_OFF }));
  assert.deepEqual(a, generateSeason({ seed: SEASON.seed }));
  assert.equal(hospitalCases('M/E', 'gastro', 30), hospitalCases('M/E', 'gastro', 30, { seed: SEASON.seed, delay: 7 }));
});

test('noise options are deterministic, change the data and keep the mean', () => {
  const noise = { nbTheta: 0.05, volSigma: 0.2, synSigma: 0.2 };
  assert.deepEqual(generateSeason({ seed: 3, ...noise }), generateSeason({ seed: 3, ...noise }));
  const mean = opts => {
    let s = 0, n = 0;
    for (let seed = 1; seed <= 20; seed++) for (const it of generateSeason({ seed, outbreaks: false, ...opts })) if (it.ward === 'P/N') { s += it.total; n++; }
    return s / n;
  };
  const clean = mean({}), noisy = mean(noise);
  assert.ok(Math.abs(noisy / clean - 1) < 0.03, `${noisy} vs ${clean}`);
  assert.notDeepEqual(generateSeason({ seed: 3, ...noise }), generateSeason({ seed: 3 }));
});

test('outbreaks can be switched off and the hospital delay shifts the hospital curve', () => {
  const sumGastro = items => items.filter(i => i.ward === 'M/E' && i.day >= 21 && i.day <= 41).reduce((a, i) => a + i.c.gastro, 0);
  assert.ok(sumGastro(generateSeason({ seed: 5 })) > sumGastro(generateSeason({ seed: 5, outbreaks: false })) + 100);
  let early = 0, late = 0;
  for (let d = 20; d < 32; d++) { early += hospitalCases('M/E', 'gastro', d, { seed: 5, delay: 3 }); late += hospitalCases('M/E', 'gastro', d, { seed: 5, delay: 10 }); }
  assert.ok(early > late);
});

test('CUSUM detector: quiet series stays normal, a real rise alerts, a reporting jump does not', () => {
  const n = 40, totals = flat(n, 100), xs = flat(n, 10, 1);
  assert.ok(cusumSeries(xs, totals, n - 1).every(s => s.level === 'normal'));
  const rise = xs.map((v, i) => (i >= 28 ? v + 15 : v));
  const lv = cusumSeries(rise, totals.map((v, i) => (i >= 28 ? v + 15 : v)), n - 1).map(s => s.level);
  const first = lv.findIndex(l => l === 'alert' || l === 'high');
  assert.ok(first >= 28 && first <= 32, `first alert day ${first}`);
  const jumpTotals = totals.map((v, i) => (i >= 28 ? v * 2 : v)), jumpXs = xs.map((v, i) => (i >= 28 ? v * 2 : v));
  assert.ok(cusumSeries(jumpXs, jumpTotals, n - 1).every(s => s.level === 'normal' || s.level === 'watch'));
  assert.ok(cusumSeries(jumpXs, jumpTotals, n - 1, 10, thresholds(CUSUM_H, false)).some(s => s.level === 'alert' || s.level === 'high'));
});

test('CUSUM alerts within three days of a sustained step and stays flagged for over a week', () => {
  const n = 60, totals = flat(n, 100), base = flat(n, 10, 1);
  const xs = base.map((v, i) => (i >= 28 && i < 52 ? v + 15 : v)), tot = totals.map((v, i) => (i >= 28 && i < 52 ? v + 15 : v));
  const lv = cusumSeries(xs, tot, n - 1).map(s => s.level);
  assert.ok(lv.slice(28, 32).some(l => l === 'alert' || l === 'high'));
  assert.ok(lv.slice(28, 52).filter(l => l !== 'normal').length >= 7);
  assert.ok(lv.slice(0, 28).every(l => l === 'normal'));
});

test('persistence flag demotes a one-day alert onset but keeps strong evidence', () => {
  const n = 40, totals = flat(n, 100), xs = flat(n, 10, 1);
  xs[30] = 40; xs[31] = 30;
  const plain = scanSeries(xs, totals, n - 1, 10, thresholds(5, true, false)).map(s => s.level);
  const pers = scanSeries(xs, totals, n - 1, 10, thresholds(5, true, true)).map(s => s.level);
  assert.deepEqual(pers.slice(0, 30), plain.slice(0, 30));
  assert.ok(pers.filter(l => l === 'alert' || l === 'high').length <= plain.filter(l => l === 'alert' || l === 'high').length);
});

test('comparison methods produce a level per day and flag a clear step', () => {
  const n = 45, totals = flat(n, 100), xs = flat(n, 10, 1).map((v, i) => (i >= 32 ? v + 25 : v));
  for (const m of METHODS) {
    const theta = m.shipped ?? m.grid[Math.floor(m.grid.length / 2)];
    const out = buildDetector(m, theta, true)(xs, totals, n - 1);
    assert.equal(out.length, n);
    assert.ok(out.every(s => ['normal', 'watch', 'alert', 'high'].includes(s.level)));
    assert.ok(out.slice(0, 16).every(s => s.level === 'normal'));
    if (m.id !== 'farrington') assert.ok(out.slice(32, 40).some(s => s.level === 'alert' || s.level === 'high'), m.id);
    assert.ok(buildDetector(m, theta, true)(flat(n, 10, 1), totals, n - 1).every(s => s.level === 'normal'), `${m.id} quiet`);
  }
});

test('harness: the demo season is fully detected with no false episodes', () => {
  const season = prepareSeason(SEASON.seed);
  const r = evaluateSeason(season, buildDetector(methodById('cusum'), CUSUM_H, true));
  assert.equal(r.found, OUTBREAKS.length);
  assert.equal(r.falseEpisodes, 0);
  assert.ok(r.leads.every(l => l > 0));
  assert.ok(r.delays.every(d => d >= 0));
});

test('harness statistics: Wilson interval, summaries and threshold picking', () => {
  const [lo, hi] = wilson(90, 90);
  assert.ok(lo > 0.95 && lo < 0.97 && hi > 0.9999);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  const s = summarize([{ found: 3, delays: [4, 5, 6], leads: [7, 8], hospitalMissed: 1, hospitalDelays: [11, 12], falseEpisodes: 1, falseAlertDays: 2, jump: 0 }]);
  assert.equal(s.detRate, 1);
  assert.equal(s.meanDelay, 5);
  assert.equal(s.hospitalMissed, 1);
  const pts = [{ theta: 3, detRate: 1, faPerSeason: 5, meanDelay: 5 }, { theta: 5, detRate: 1, faPerSeason: 0.8, meanDelay: 6 }, { theta: 7, detRate: 0.9, faPerSeason: 0.1, meanDelay: 7 }];
  assert.equal(pickTheta(pts, 1).theta, 5);
  assert.equal(pickTheta(pts, 0.01).theta, 7);
});

test('calibration raises the threshold for noisier history and needs no outbreak labels', () => {
  const hist = noise => prepareSeasons(range(201, 204), { ...noise, outbreaks: false }).map(s => s.matrix);
  const clean = calibrateThreshold(hist({}), { budget: 1 }), noisy = calibrateThreshold(hist({ nbTheta: 0.05, volSigma: 0.2, synSigma: 0.2, dropout: 0.15 }), { budget: 1 });
  assert.ok(noisy.h > clean.h, `${noisy.h} vs ${clean.h}`);
  assert.ok(clean.falseAlertsPerSeason <= 1);
});

test('the matrix builder and detectors agree on the season length', () => {
  const m = buildMatrix(generateSeason({ seed: 2 }), DAYS - 1);
  assert.equal(m.totals['P/N'].length, DAYS);
  assert.equal(intensity(OUTBREAKS[0], OUTBREAKS[0].start - 1), 0);
  assert.ok(T.alert.z > T.watch.z);
});

test('an identical bill from the same ward within seconds is rejected as a duplicate', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  const first = await svc.addBill({ ward: 'K/E', text: 'Dolo 650\nElectral' });
  assert.ok(first.syndromes.length > 0);
  await assert.rejects(() => svc.addBill({ ward: 'K/E', text: 'electral\n dolo  650' }), err => err.status === 409);
  await svc.addBill({ ward: 'K/W', text: 'Dolo 650\nElectral' });
  await svc.addBill({ ward: 'K/E', text: 'Dolo 650\nElectral\nORS' });
});

test('small daily counts are hidden in API output but the detector still sees them', async () => {
  const { suppressSmall } = await import('../src/core/privacy.mjs');
  const r = suppressSmall({ A: { gastro: [0, 3, 5, 12] } }, 5);
  assert.deepEqual(r.counts.A.gastro, [0, null, 5, 12]);
  assert.equal(r.hidden, 1);
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  const st = await svc.state();
  assert.equal(st.privacy.minCell, 5);
  for (const w of Object.values(st.counts)) for (const xs of Object.values(w)) for (const v of xs) assert.ok(v === null || v === 0 || v >= 5);
});

test('alerts are staged: early signal first, confirmed once hospital reports follow, each notified once', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const sent = [];
  const svc = createService({ store: createMemoryStore(), notify: async (subject, message) => { sent.push({ subject, message }); }, log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  let signal = null;
  for (let i = 0; i < 70 && !signal; i++) {
    const r = await svc.advance().catch(() => ({ notified: [] }));
    signal = r.notified.find(n => n.stage === 'signal') || null;
  }
  assert.ok(signal, 'an early signal is notified');
  assert.match(sent.at(-1).subject, /Early signal/);
  assert.match(sent.at(-1).message, /not yet visible in hospital reports/);
  let confirmed = null;
  for (let i = 0; i < 70 && !confirmed; i++) {
    const r = await svc.advance().catch(() => ({ notified: [] }));
    confirmed = r.notified.find(n => n.stage === 'confirmed') || null;
  }
  assert.ok(confirmed, 'a confirmed notification follows');
  const all = sent.map(s => s.subject);
  assert.equal(new Set(all).size, all.length, 'no duplicate notifications');
});

test('shared-demo lock: sim endpoints refuse without the key, reads and bills still work, health reports the lock', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { route } = await import('../src/core/router.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  const locked = { simAllowed: false, user: ADMIN_USER };
  for (const p of ['/api/sim/reset', '/api/sim/advance', '/api/sim/day']) assert.equal((await route(svc, 'POST', p, {}, { day: 30 }, locked)).status, 403);
  assert.equal((await route(svc, 'GET', '/api/state', {}, {}, locked)).status, 200);
  assert.equal((await route(svc, 'GET', '/api/health', {}, {}, locked)).body.simLocked, true);
  assert.equal((await route(svc, 'POST', '/api/sim/advance', {}, {}, { simAllowed: true, user: ADMIN_USER })).status, 200);
  assert.equal((await route(svc, 'POST', '/api/sim/advance', {}, {}, { user: ADMIN_USER })).status, 200);
});

test('each notification is claimed once even when two checks run at the same time', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const sent = [];
  const svc = createService({ store: createMemoryStore(), notify: async s => { sent.push(s); }, log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  const meta = await svc.getMeta();
  const [a, b] = await Promise.all([svc.notifyNew(30), svc.notifyNew(30)]);
  void meta;
  assert.equal(a.length + b.length, new Set(sent).size);
  assert.ok(sent.length >= 1);
});

test('demo key check: open when unset, exact match when set, case of header name handled by API Gateway lower-casing', async () => {
  const { simAllowed } = await import('../src/handlers/api.mjs');
  const before = process.env.DEMO_KEY;
  try {
    delete process.env.DEMO_KEY;
    assert.equal(simAllowed({}), true);
    process.env.DEMO_KEY = 's3cret-key';
    assert.equal(simAllowed({}), false);
    assert.equal(simAllowed({ 'x-demo-key': 'wrong' }), false);
    assert.equal(simAllowed({ 'x-demo-key': 's3cret-key' }), true);
    assert.equal(simAllowed({ 'x-demo-key': 's3cret-keyX' }), false);
  } finally {
    if (before === undefined) delete process.env.DEMO_KEY; else process.env.DEMO_KEY = before;
  }
});

test('bills without a valid chemist code are stored but held apart and never counted', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { route } = await import('../src/core/router.mjs');
  const { chemistTrusted } = await import('../src/handlers/api.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  const before = (await svc.state()).stats.billsAnalysed;
  const held = await route(svc, 'POST', '/api/bills', {}, { ward: 'K/E', text: 'Dolo 650\nElectral' }, { chemistTrusted: false, user: ADMIN_USER });
  assert.equal(held.status, 200);
  assert.equal(held.body.held, true);
  const mid = await svc.state(undefined, { privileged: true });
  assert.equal(mid.stats.billsAnalysed, before);
  assert.equal(mid.recentBills[0].held, true);
  const ok = await route(svc, 'POST', '/api/bills', {}, { ward: 'K/E', text: 'Dolo 650\nElectral\nORS' }, { chemistTrusted: true, user: ADMIN_USER });
  assert.equal(ok.body.held, false);
  assert.equal((await svc.state()).stats.billsAnalysed, before + 1);
  const prev = process.env.CHEMIST_CODES;
  try {
    delete process.env.CHEMIST_CODES;
    assert.equal(chemistTrusted({}), true);
    process.env.CHEMIST_CODES = 'abc123, xyz789';
    assert.equal(chemistTrusted({}), false);
    assert.equal(chemistTrusted({ 'x-chemist-code': 'xyz789' }), true);
    assert.equal(chemistTrusted({ 'x-chemist-code': 'xyz78' }), false);
  } finally {
    if (prev === undefined) delete process.env.CHEMIST_CODES; else process.env.CHEMIST_CODES = prev;
  }
});

test('prescription channel: derived without changing counts, and confirms only groups with prescription-only items', async () => {
  const { generateSeason } = await import('../src/core/simulate.mjs');
  const { RX_SHARE } = await import('../src/core/medicines.mjs');
  const items = generateSeason({ seed: 7 });
  let sawRx = false;
  for (const it of items) for (const [s, n] of Object.entries(it.c)) {
    assert.ok(it.r[s] >= 0 && it.r[s] <= n);
    if (RX_SHARE[s] === 0) assert.equal(it.r[s], 0);
    if (RX_SHARE[s] === 1) assert.equal(it.r[s], n);
    if (it.r[s] > 0) sawRx = true;
  }
  assert.ok(sawRx);
  assert.equal(RX_SHARE.dengue, 0);
  assert.equal(RX_SHARE.lepto, 1);
  const { analyze } = await import('../src/core/detect.mjs');
  const { hospitalCases, SEASON } = await import('../src/core/simulate.mjs');
  const R = analyze(items, SEASON.days - 1, hospitalCases);
  for (const e of R.events) {
    assert.ok(['prescriptions', 'hospital', null].includes(e.confirmedBy));
    assert.equal(e.stage === 'confirmed', e.confirmedBy !== null);
    if (RX_SHARE[e.syndrome] === 0) assert.equal(e.rxOnset, null);
  }
});

test('officer feedback: no labels leaves the detector untouched, false labels raise a ward threshold, real labels lower it slightly', async () => {
  const { multiplierFor, wardMultipliers, MAX_MULT, MIN_MULT } = await import('../src/core/feedback.mjs');
  assert.equal(multiplierFor(0, 0), 1);
  assert.ok(multiplierFor(0, 3) > 1 && multiplierFor(0, 3) <= MAX_MULT);
  assert.equal(multiplierFor(0, 100), MAX_MULT);
  assert.ok(multiplierFor(8, 0) < 1 && multiplierFor(8, 0) >= MIN_MULT);
  assert.deepEqual(wardMultipliers([]), {});
  const m = wardMultipliers([{ ward: 'A', verdict: 'false' }, { ward: 'A', verdict: 'false' }, { ward: 'B', verdict: 'real' }]);
  assert.ok(m.A > 1 && m.B < 1);

  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { route } = await import('../src/core/router.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  await svc.setDay(40);
  const base = await svc.state();
  assert.deepEqual(base.feedback.thresholdScale, {});
  const ev = base.events[0];
  assert.ok(ev);
  assert.equal((await route(svc, 'POST', '/api/labels', {}, { ward: ev.ward, syndrome: ev.syndrome, onset: ev.onset, verdict: 'maybe' }, ADMIN_CTX)).status, 400);
  assert.equal((await route(svc, 'POST', '/api/labels', {}, { ward: ev.ward, syndrome: ev.syndrome, onset: 9999, verdict: 'real' }, ADMIN_CTX)).status, 404);
  const done = await route(svc, 'POST', '/api/labels', {}, { ward: ev.ward, syndrome: ev.syndrome, onset: ev.onset, verdict: 'real' }, ADMIN_CTX);
  assert.equal(done.status, 200);
  assert.equal(done.body.feedback.labels[`${ev.ward}|${ev.syndrome}|${ev.onset}`], 'real');
  assert.ok(done.body.feedback.thresholdScale[ev.ward] < 1);
  await svc.reset();
  assert.deepEqual((await svc.state()).feedback.labels, {});
});

test('basket co-occurrence counters store symptom-group pairs only, never medicine names', async () => {
  const { createService, pairKeys } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  assert.deepEqual(pairKeys(['gastro', 'fever', 'gastro']), ['fever_gastro']);
  assert.deepEqual(pairKeys(['gastro']), []);
  const store = createMemoryStore();
  const svc = createService({ store, log: { error() {}, warn() {}, info() {} }, mode: 'local' });
  await svc.addBill({ ward: 'A', text: 'Dolo 650\nElectral' });
  const days = await store.getDays();
  const today = days.find(d => d.ward === 'A' && d.p && d.p.fever_gastro);
  assert.equal(today.p.fever_gastro, 1);
  assert.ok(!JSON.stringify(days.filter(d => d.p)).toLowerCase().includes('dolo'));
});

test('rainfall hook is off without data and lowers the leptospirosis threshold only after a heavy-rain day', async () => {
  const { rainScale, heavyRainDays, HEAVY_MM, BOOST_SCALE, BOOST_DAYS } = await import('../src/core/rainfall.mjs');
  assert.equal(rainScale(null, 20), 1);
  const rain = new Array(40).fill(2);
  rain[20] = HEAVY_MM + 10;
  assert.deepEqual(heavyRainDays(rain), [20]);
  assert.equal(rainScale(rain, 19), 1);
  assert.equal(rainScale(rain, 20), BOOST_SCALE);
  assert.equal(rainScale(rain, 20 + BOOST_DAYS), BOOST_SCALE);
  assert.equal(rainScale(rain, 20 + BOOST_DAYS + 1), 1);
});

test('nowcast learns a lag and returns ordered intervals, and abstains without a relationship', async () => {
  const { nowcast } = await import('../src/core/nowcast.mjs');
  const n = 60, chem = Array.from({ length: n }, (_, i) => 10 + (i > 20 && i < 45 ? (i - 20) * 2 : 0));
  const hosp = Array.from({ length: n }, (_, i) => 3 + (i >= 7 ? Math.max(0, (chem[i - 7] - 10)) * 0.45 : 0));
  const nc = nowcast(chem, hosp, 40, 3);
  assert.ok(nc);
  assert.ok(Math.abs(nc.lag - 7) <= 2);
  for (const f of nc.forecasts) assert.ok(f.low <= f.pred && f.pred <= f.high);
  const flat = new Array(n).fill(5);
  assert.equal(nowcast(flat, flat, 40, 3), null);
});

test('spatial scan finds a cluster that no single ward shows and has a stable adjacency', async () => {
  const { NEIGHBOURS, poissonLlr, scanDay } = await import('../src/core/spatial.mjs');
  assert.ok(NEIGHBOURS['H/E'].includes('K/E') && !NEIGHBOURS['H/E'].includes('H/E'));
  for (const [w, ns] of Object.entries(NEIGHBOURS)) for (const o of ns) assert.ok(NEIGHBOURS[o].includes(w));
  assert.equal(poissonLlr(5, 10), 0);
  assert.ok(poissonLlr(30, 10) > poissonLlr(20, 10));
  const { WARD_IDS } = await import('../src/core/wards.mjs');
  const by = Object.fromEntries(WARD_IDS.map(w => [w, new Array(40).fill(10)]));
  for (const w of ['H/E', ...NEIGHBOURS['H/E']]) for (let d = 36; d < 40; d++) by[w][d] = 13;
  const r = scanDay(by, 39);
  assert.ok(r.llr > 0 && ['H/E', ...NEIGHBOURS['H/E']].includes(r.center));
});

test('public state never exposes a small count or a figure that reveals one', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { generateSeason, SEASON } = await import('../src/core/simulate.mjs');
  const { buildMatrix } = await import('../src/core/detect.mjs');
  const { WARD_IDS } = await import('../src/core/wards.mjs');
  const { SYNDROME_IDS } = await import('../src/core/medicines.mjs');
  const { MIN_CELL, TOTAL_STEP } = await import('../src/core/privacy.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'aws' });
  const truth = buildMatrix(generateSeason({ seed: SEASON.seed }), SEASON.days - 1);
  const small = v => v > 0 && v < MIN_CELL;
  let checkedHidden = 0, maskedRecent = 0;
  for (const day of [20, 30, 36, 44, 52, 59]) {
    await svc.setDay(day);
    const st = await svc.state(day, { privileged: false });
    assert.deepEqual(st.recentBills, []);
    for (const w of WARD_IDS) {
      for (const total of st.totals[w]) assert.equal(total % TOTAL_STEP, 0);
      for (const s of SYNDROME_IDS) {
        const cells = truth.counts[w][s], sc = st.wards.find(x => x.id === w).scores[s];
        for (let d = 0; d <= day; d++) if (small(cells[d])) assert.equal(st.counts[w][s][d], null);
        if (small(cells[day])) { assert.equal(sc.x, null); checkedHidden++; }
        const win = cells.slice(day - 2, day + 1);
        if (win.some(small)) { assert.equal(sc.recent, null); assert.equal(sc.ratio, null); assert.equal(sc.shareRatio, null); maskedRecent++; }
        else assert.equal(sc.recent, win.reduce((a, b) => a + b, 0));
        assert.ok(Number.isInteger(sc.expected));
        const visibleOthers = win.filter(v => !small(v));
        if (sc.recent != null) assert.equal(visibleOthers.length, 3);
      }
    }
  }
  assert.ok(checkedHidden > 0 && maskedRecent > 0);
});

test('operator view keeps the live bill feed, and labelling is locked when the demo key is required', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { route } = await import('../src/core/router.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'aws' });
  await svc.addBill({ ward: 'A', text: 'Dolo 650' });
  const op = await svc.state(undefined, { privileged: true });
  const pub = await svc.state(undefined, { privileged: false });
  assert.equal(op.recentBills.length, 1);
  assert.equal(pub.recentBills.length, 0);
  const locked = await route(svc, 'POST', '/api/labels', {}, { ward: 'A', syndrome: 'gastro', onset: 1, verdict: 'false' }, { simAllowed: false, user: ADMIN_USER });
  assert.equal(locked.status, 403);
  const st = await route(svc, 'GET', '/api/state', {}, {}, { simAllowed: false, user: ADMIN_USER });
  assert.equal(st.body.recentBills.length, 0);
});

test('impact model: acting earlier never increases projected cases, no effect means no gain, outputs stay finite', async () => {
  const { projectOutbreak, compareResponse, estimateGrowth, IMPACT_DEFAULTS } = await import('../src/core/impact.mjs');
  for (const ratio of [2.5, 4, 8, null]) for (const e of [0, 0.2, 0.5, 1]) for (const days of [0, 1, 5, 14]) {
    const r = compareResponse({ ratio, flagDay: 30, laterDay: 30 + days, effectiveness: e });
    assert.ok(Number.isFinite(r.early.total) && r.early.total > 0);
    assert.ok(r.early.total <= r.late.total + 1e-9);
    assert.ok(r.reductionPct >= 0 && r.reductionPct <= 100);
    if (e === 0 || days === 0) assert.equal(r.reductionPct, 0);
  }
  const g = estimateGrowth(null);
  assert.equal(g.fromData, false);
  assert.equal(g.growth, IMPACT_DEFAULTS.fallbackGrowth);
  assert.ok(estimateGrowth(1000).growth <= IMPACT_DEFAULTS.maxGrowth);
  const none = projectOutbreak({ growth: 0.1, responseDay: null });
  const withResponse = projectOutbreak({ growth: 0.1, responseDay: 10, effectiveness: 0.5 });
  assert.ok(withResponse.total < none.total);
  assert.equal(withResponse.series[10], none.series[10]);
});

test('public advisory never states a 3-day total or ratio that the dashboard hides', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { route } = await import('../src/core/router.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'aws' });
  let checkedHidden = 0, checkedShown = 0;
  for (const day of [30, 36, 44, 52]) {
    await svc.setDay(day);
    const st = await svc.state(day, { privileged: false });
    for (const w of st.wards) for (const [s, sc] of Object.entries(w.scores)) {
      if (sc.level === 'normal') continue;
      const r = await route(svc, 'GET', '/api/advice', { ward: w.id, syndrome: s, day: String(day) }, {}, ADMIN_CTX);
      assert.equal(r.status, 200);
      if (sc.recent == null) {
        assert.ok(!/bills against about/.test(r.body.text));
        assert.ok(/well above the normal level/.test(r.body.text));
        const exact = await svc.advice(w.id, s, day, undefined, { exact: true });
        assert.ok(/bills against about/.test(exact.text));
        checkedHidden++;
      } else {
        assert.ok(r.body.text.includes(`${sc.recent} bills`));
        checkedShown++;
      }
    }
  }
  assert.ok(checkedHidden >= 2 && checkedShown >= 2);
});

test('alert explanations match the detector and never print a figure the dashboard hides', async () => {
  const { createService } = await import('../src/core/service.mjs');
  const { createMemoryStore } = await import('../src/core/store-memory.mjs');
  const { generateSeason, hospitalCases, SEASON } = await import('../src/core/simulate.mjs');
  const { analyze, CUSUM_H } = await import('../src/core/detect.mjs');
  const { MIN_CELL } = await import('../src/core/privacy.mjs');
  const svc = createService({ store: createMemoryStore(), log: { error() {}, warn() {}, info() {} }, mode: 'aws' });
  const items = generateSeason({ seed: SEASON.seed });
  let shown = 0, hidden = 0;
  for (const day of [36, 44, 52, 59]) {
    await svc.setDay(day);
    const st = await svc.state(day, { privileged: false });
    const truth = analyze(items, day, hospitalCases);
    assert.equal(st.events.length, truth.events.length);
    for (const e of st.events) {
      assert.ok(!('trigger' in e));
      const t = truth.events.find(x => x.ward === e.ward && x.syndrome === e.syndrome && x.onset === e.onset);
      assert.ok(t);
      const x = e.explain;
      assert.equal(x.triggerDay, e.onset);
      assert.equal(x.limit, CUSUM_H);
      assert.equal(x.score, +t.trigger.z.toFixed(1));
      assert.equal(x.expected, Math.round(t.trigger.expected));
      assert.ok(x.lines.length >= 4 && x.lines.every(l => typeof l === 'string' && l.length > 10));
      assert.ok(!x.lines.join(' ').match(/undefined|NaN|null/));
      if (x.hidden) {
        hidden++;
        assert.equal(x.recent, null); assert.equal(x.ratio, null); assert.equal(x.shareRatio, null);
        assert.ok(!/medicine bills in ward .* were \d+ in the 3 days/.test(x.lines[0]));
        assert.ok(/too small to publish/.test(x.lines[0]));
      } else {
        shown++;
        assert.equal(x.recent, t.trigger.recent);
        assert.equal(x.ratio, t.trigger.ratio);
        assert.equal(x.shareRatio, t.trigger.shareRatio);
        assert.ok(x.lines[0].includes(`were ${t.trigger.recent} in the 3 days`));
      }
      assert.equal(x.wardDailyBills % 5, 0);
      if (e.confirmedBy === 'prescriptions') assert.ok(/Prescription-only/.test(x.lines.join(' ')));
      if (e.confirmedBy === 'hospital') assert.ok(/Hospital reports flagged it/.test(x.lines.join(' ')));
      if (!e.confirmedBy) assert.ok(/early signal only/.test(x.lines.join(' ')));
    }
  }
  assert.ok(shown >= 2);
  assert.ok(hidden >= 0 && MIN_CELL === 5);
});
