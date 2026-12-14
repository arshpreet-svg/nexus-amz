import { writeFile, mkdir } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { METHODS, methodById } from '../backend/src/eval/methods.mjs';
import * as H from '../backend/src/eval/harness.mjs';
import { SCENARIOS, DELAYS } from '../backend/src/eval/scenarios.mjs';
import { HOSPITAL_DELAY, OUTBREAKS, SEASON, generateSeason, hospitalCases } from '../backend/src/core/simulate.mjs';
import { T, CUSUM_H, calibrateThreshold, analyze } from '../backend/src/core/detect.mjs';
import { RX_SHARE } from '../backend/src/core/medicines.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const quick = process.argv.includes('--quick');
const tuneSeeds = quick ? H.range(1, 5) : H.range(1, 15);
const testSeeds = quick ? H.range(6, 15) : H.range(301, 345);
const BUDGET = 1;
const SHIPPED = { methodId: 'cusum', theta: CUSUM_H, gates: true, label: `Radar v2 as shipped (h = ${CUSUM_H})` };
const LEGACY = { methodId: 'radar', theta: T.alert.z, gates: true, label: 'Radar v1 as previously shipped (z = 5)' };

const configs = [];
for (const m of METHODS.filter(x => !x.nb)) for (const gates of [true, false]) configs.push({ m, gates, key: `${m.id}|${gates ? 'g' : 'u'}` });
const stressConfigs = configs.filter(c => c.gates || c.m.id === 'cusum');
const curveConfigs = stressConfigs;

const tag = c => `${c.m.short}${c.gates ? '' : ' (no gates)'}`;
const t0 = Date.now();
const log = msg => console.error(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${msg}`);

function tuneAll(tuneSeasons, list) {
  const chosen = {};
  for (const c of list) chosen[c.key] = H.pickTheta(H.sweep(tuneSeasons, c.m, c.gates), BUDGET).theta;
  return chosen;
}

const cleanScenario = SCENARIOS[0];
const tuneClean = H.prepareSeasons(tuneSeeds, cleanScenario.noise);
const testClean = H.prepareSeasons(testSeeds, cleanScenario.noise);
log('tuning on clean data');
const chosen = tuneAll(tuneClean, configs);

const benchmark = configs.map(c => ({ method: c.m.id, name: tag(c), gates: c.gates, theta: chosen[c.key], ...H.runConfig(testClean, c.m, chosen[c.key], c.gates) }));
benchmark.push({ method: 'cusum', name: SHIPPED.label, gates: true, theta: SHIPPED.theta, shipped: true, ...H.runConfig(testClean, methodById('cusum'), SHIPPED.theta, true) });
benchmark.push({ method: 'radar', name: LEGACY.label, gates: true, theta: LEGACY.theta, legacy: true, ...H.runConfig(testClean, methodById('radar'), LEGACY.theta, true) });

log('operating curves (clean)');
const curves = { clean: curveConfigs.map(c => ({ method: c.m.id, name: tag(c), gates: c.gates, points: H.sweep(testClean, c.m, c.gates).map(p => ({ theta: p.theta, fa: p.faPerSeason, det: p.detRate, delay: p.meanDelay })) })) };

const stress = [];
const calibration = [];
{
  const history = H.prepareSeasons(H.range(201, 210), { outbreaks: false }).map(x => x.matrix);
  const cal = calibrateThreshold(history, { budget: BUDGET });
  calibration.push({ id: 'clean', label: cleanScenario.label, h: cal.h, historyFalseAlerts: cal.falseAlertsPerSeason, calibrated: H.runConfig(testClean, methodById('cusum'), cal.h, true), shipped: H.runConfig(testClean, methodById('cusum'), SHIPPED.theta, true), oracle: H.runConfig(testClean, methodById('cusum'), chosen['cusum|g'], true), oracleTheta: chosen['cusum|g'] });
}
for (const sc of SCENARIOS.slice(1)) {
  log(`stress: ${sc.id}`);
  const tuneS = H.prepareSeasons(tuneSeeds, sc.noise), testS = H.prepareSeasons(testSeeds, sc.noise);
  const rows = [];
  for (const c of stressConfigs) {
    const frozen = H.runConfig(testS, c.m, chosen[c.key], c.gates);
    const pts = H.sweep(tuneS, c.m, c.gates);
    const pick = H.pickTheta(pts, BUDGET);
    const retuned = H.runConfig(testS, c.m, pick.theta, c.gates);
    rows.push({ method: c.m.id, name: tag(c), gates: c.gates, frozenTheta: chosen[c.key], frozen, retunedTheta: pick.theta, retuned });
  }
  rows.push({ method: 'cusum', name: SHIPPED.label, gates: true, shipped: true, frozenTheta: SHIPPED.theta, frozen: H.runConfig(testS, methodById('cusum'), SHIPPED.theta, true) });
  rows.push({ method: 'radar', name: LEGACY.label, gates: true, legacy: true, frozenTheta: LEGACY.theta, frozen: H.runConfig(testS, methodById('radar'), LEGACY.theta, true) });
  const history = H.prepareSeasons(H.range(201, 210), { ...sc.noise, outbreaks: false }).map(x => x.matrix);
  const cal = calibrateThreshold(history, { budget: BUDGET });
  calibration.push({ id: sc.id, label: sc.label, h: cal.h, historyFalseAlerts: cal.falseAlertsPerSeason, calibrated: H.runConfig(testS, methodById('cusum'), cal.h, true), shipped: H.runConfig(testS, methodById('cusum'), SHIPPED.theta, true), oracle: rows.find(r => r.method === 'cusum' && r.gates && !r.shipped).retuned, oracleTheta: rows.find(r => r.method === 'cusum' && r.gates && !r.shipped).retunedTheta });
  stress.push({ id: sc.id, label: sc.label, noise: sc.noise, rows });
  if (sc.id === 'heavy') curves.heavy = curveConfigs.map(c => ({ method: c.m.id, name: tag(c), gates: c.gates, points: H.sweep(testS, c.m, c.gates).map(p => ({ theta: p.theta, fa: p.faPerSeason, det: p.detRate, delay: p.meanDelay })) }));
}

log('lead-time sensitivity');
const leadSensitivity = DELAYS.map(delay => {
  const seasons = H.prepareSeasons(testSeeds, cleanScenario.noise, delay);
  const s = H.runConfig(seasons, methodById('cusum'), SHIPPED.theta, true);
  return { hospitalDelay: delay, meanDelay: s.meanDelay, hospitalMeanDelay: s.hospitalMeanDelay, meanLead: s.meanLead, minLead: s.minLead, hospitalMissed: s.hospitalMissed, found: s.found, trials: s.trials };
});

let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
  if (execSync('git status --porcelain -- backend scripts frontend/core', { cwd: root }).toString().trim()) commit += ' plus uncommitted changes';
} catch {}

const staging = (() => {
  const acc = { trueEvents: 0, trueRx: 0, trueHospital: 0, trueConfirmed: 0, falseEvents: 0, falseRx: 0, falseHospital: 0, falseConfirmed: 0, lags: [], leads: [] };
  for (const seed of testSeeds) {
    const R = analyze(generateSeason({ seed }), SEASON.days - 1, (w, sy, d) => hospitalCases(w, sy, d, { seed }));
    for (const e of R.events) {
      const real = OUTBREAKS.some(o => o.ward === e.ward && (o.syndrome === e.syndrome || o.also[e.syndrome]));
      const k = real ? 'true' : 'false';
      acc[k + 'Events']++;
      if (e.rxOnset != null) { acc[k + 'Rx']++; if (real) acc.lags.push(e.rxLag); }
      if (e.official != null) { acc[k + 'Hospital']++; if (real) acc.leads.push(e.lead); }
      if (e.stage === 'confirmed') acc[k + 'Confirmed']++;
    }
  }
  const mean = a => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null);
  return {
    seasons: testSeeds.length, rxShare: RX_SHARE,
    trueEvents: acc.trueEvents, trueRx: acc.trueRx, trueHospital: acc.trueHospital, trueConfirmed: acc.trueConfirmed,
    falseEvents: acc.falseEvents, falseRx: acc.falseRx, falseHospital: acc.falseHospital, falseConfirmed: acc.falseConfirmed,
    meanRxLagDays: mean(acc.lags), meanHospitalLeadDays: mean(acc.leads)
  };
})();

const evidence = {
  meta: {
    generatedAt: new Date().toISOString().slice(0, 10), commit, quick,
    tuneSeeds: [tuneSeeds[0], tuneSeeds.at(-1)], developmentSeeds: [16, 45], selectionSeeds: [101, 145], calibrationHistorySeeds: [201, 210], testSeeds: [testSeeds[0], testSeeds.at(-1)],
    falseAlarmBudget: BUDGET, shippedHospitalDelay: HOSPITAL_DELAY, outbreaksPerSeason: OUTBREAKS.length,
    testCellsPerSeason: H.TEST_CELLS,
    definitions: {
      detected: 'An alert episode for the right ward and symptom group starts between the outbreak start and end.',
      detectionDelay: 'Days from the true outbreak start to the first alert.',
      lead: 'Days between the radar alert and the first alert from the simulated hospital series.',
      coverage: 'Share of the epidemic core (days where the simulated outbreak intensity is at least 0.3) on which the right ward and symptom group is flagged.',
      falseAlarm: 'An alert episode that does not match an outbreak in ward, symptom group and time window (end plus 3 days).',
      tuning: 'Each method picks the threshold with the highest detection rate at no more than the false-alarm budget on the tuning seeds, then is scored on the separate test seeds.',
      gates: 'Gates require the 3-day count to be at least 2.2 times its baseline and its share of all bills at least 1.7 times, as in the shipped radar.'
    }
  },
  scenarios: SCENARIOS.map(s => ({ id: s.id, label: s.label, noise: s.noise })),
  benchmark, stress, calibration, curves, leadSensitivity, staging
};

await writeFile(join(root, 'frontend', 'evidence.json'), JSON.stringify(evidence));
await mkdir(join(root, 'docs'), { recursive: true });
const pct = v => `${Math.round(v * 100)}%`;
const row = r => `| ${r.name} | ${r.theta ?? r.frozenTheta} | ${r.found}/${r.trials} (${pct(r.detLow)} to ${pct(r.detHigh)}) | ${r.meanDelay ?? 'n/a'} | ${r.meanLead ?? 'n/a'} | ${pct(r.coverage)} | ${r.faPerSeason} | ${r.faPer1000} | ${r.jumpPerSeason} |`;
let md = `# Evaluation report\n\nGenerated ${evidence.meta.generatedAt} at commit ${commit}. Tuning seeds ${tuneSeeds[0]} to ${tuneSeeds.at(-1)}, development seeds 16 to 45 (used while designing the detector), selection seeds 101 to 145 (used once to choose the detector family), final test seeds ${testSeeds[0]} to ${testSeeds.at(-1)}. False-alarm budget ${BUDGET} per season. All results are from the simulator in backend/src/core/simulate.mjs. Re-run with \`node scripts/evidence.mjs\`.\n\n## Benchmark on the shipped (Poisson) noise\n\n| Method | Threshold | Detected (95% CI) | Mean delay from start (days) | Mean lead over hospitals (days) | Epidemic days flagged | False alarms per season | False alarms per 1000 tests | Alarms in Kurla |\n|---|---|---|---|---|---|---|---|---|\n${benchmark.map(row).join('\n')}\n`;
for (const sc of stress) {
  md += `\n## ${sc.label}\n\nThresholds frozen from the clean tuning.\n\n| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |\n|---|---|---|---|---|---|---|---|---|\n${sc.rows.map(r => row({ ...r, ...r.frozen })).join('\n')}\n\nRetuned to the same budget on this noise.\n\n| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |\n|---|---|---|---|---|---|---|---|---|\n${sc.rows.filter(r => r.retuned).map(r => row({ ...r, ...r.retuned, theta: r.retunedTheta })).join('\n')}\n`;
}
md += `\n## Label-free threshold calibration\n\nThe threshold h is calibrated on 10 outbreak-free history seasons of the same noise (seeds 201 to 210) so that history yields at most ${BUDGET} false alert per season. No outbreak labels are used.\n\n| Noise | Calibrated h | History alerts per season | Detected (calibrated) | False alarms (calibrated) | Detected (h = ${CUSUM_H}) | False alarms (h = ${CUSUM_H}) | Oracle h | Detected (oracle) | False alarms (oracle) |\n|---|---|---|---|---|---|---|---|---|---|\n${calibration.map(c => `| ${c.label} | ${c.h} | ${c.historyFalseAlerts} | ${c.calibrated.found}/${c.calibrated.trials} | ${c.calibrated.faPerSeason} | ${c.shipped.found}/${c.shipped.trials} | ${c.shipped.faPerSeason} | ${c.oracleTheta} | ${c.oracle.found}/${c.oracle.trials} | ${c.oracle.faPerSeason} |`).join('\n')}\n`;
md += `\n## Sensitivity to the assumed hospital delay\n\n| Hospital delay (days) | Radar mean delay from start | Hospital mean delay from start | Mean lead | Minimum lead | Outbreaks hospitals never flagged |\n|---|---|---|---|---|---|\n${leadSensitivity.map(l => `| ${l.hospitalDelay} | ${l.meanDelay} | ${l.hospitalMeanDelay} | ${l.meanLead} | ${l.minLead} | ${l.hospitalMissed} |`).join('\n')}\n`;
md += `\n## Staged alerts: prescription confirmation\n\nThe simulator derives a prescription channel by thinning each symptom group's count by the share of prescription-only items among that group's dictionary entries (${Object.entries(RX_SHARE).map(([k, v]) => `${k} ${v}`).join(', ')}). This share is our modelling assumption, not measured sales. Dengue and general fever have no prescription-only items, so they can only be confirmed by hospital reports. An alert counts as prescription-confirmed when the same CUSUM detector alerts on the prescription channel for that ward and group.\n\n| | True outbreak alerts | False alarms |\n|---|---|---|\n| Alerts in ${staging.seasons} held-out seasons | ${staging.trueEvents} | ${staging.falseEvents} |\n| Confirmed by prescription sales | ${staging.trueRx} (${Math.round(100 * staging.trueRx / staging.trueEvents)}%) | ${staging.falseRx} (${Math.round(100 * staging.falseRx / staging.falseEvents)}%) |\n| Confirmed by simulated hospital series | ${staging.trueHospital} | ${staging.falseHospital} |\n| Confirmed by either | ${staging.trueConfirmed} | ${staging.falseConfirmed} |\n\nMean prescription confirmation lag after the radar alert: ${staging.meanRxLagDays} days. Mean lead over the hospital series: ${staging.meanHospitalLeadDays} days.\n\nRead this as a trade-off only. The simulator's hospital series reflects only the planted outbreaks, so it can never confirm a false alarm by construction; that column is not evidence of hospital accuracy. Whether prescription confirmation filters real false alarms depends on real prescription data, which we do not have.\n`;
await writeFile(join(root, 'docs', 'evaluation.md'), md);
log('done');

const show = rows => console.log(rows.map(r => `${r.name.padEnd(30)} th=${String(r.theta ?? r.frozenTheta).padEnd(5)} det=${r.found}/${r.trials} delay=${r.meanDelay} lead=${r.meanLead} FA=${r.faPerSeason}`).join('\n'));
console.log('BENCHMARK'); show(benchmark);
for (const sc of stress) { console.log(`\nSTRESS ${sc.id} (frozen)`); show(sc.rows.map(r => ({ ...r, ...r.frozen }))); }
console.log('\nLEAD'); console.log(leadSensitivity.map(l => JSON.stringify(l)).join('\n'));
