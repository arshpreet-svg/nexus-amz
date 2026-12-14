import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { generateSeason, hospitalCases, SEASON, OUTBREAKS } from '../backend/src/core/simulate.mjs';
import { analyze, cusumSeries, thresholds, defaultDetector, CUSUM_H } from '../backend/src/core/detect.mjs';
import { WARD_IDS } from '../backend/src/core/wards.mjs';
import { wardMultipliers } from '../backend/src/core/feedback.mjs';
import { SCENARIOS } from '../backend/src/eval/scenarios.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const FIRST = 301, N = 45;
const isReal = e => OUTBREAKS.some(o => o.ward === e.ward && (o.syndrome === e.syndrome || o.also[e.syndrome]));

function run(noise, adaptive, globalScale = 0) {
  const labels = [];
  const rows = [];
  for (let i = 0; i < N; i++) {
    const seed = FIRST + i;
    const mult = adaptive ? wardMultipliers(labels) : globalScale ? Object.fromEntries(WARD_IDS.map(w => [w, globalScale])) : {};
    const detector = Object.keys(mult).length
      ? (xs, totals, t, w) => (mult[w] ? cusumSeries(xs, totals, t, 10, thresholds(CUSUM_H * mult[w], true)) : defaultDetector(xs, totals, t))
      : defaultDetector;
    const R = analyze(generateSeason({ seed, ...noise }), SEASON.days - 1, (w, s, d) => hospitalCases(w, s, d, { seed }), detector);
    let found = 0, fa = 0;
    for (const o of OUTBREAKS) if (R.events.some(e => e.ward === o.ward && e.syndrome === o.syndrome && e.onset >= o.start && e.onset <= o.end)) found++;
    const seen = new Set();
    for (const e of R.events) {
      const real = isReal(e);
      if (!real) fa++;
      const k = `${e.ward}|${e.syndrome}|${e.onset}|${seed}`;
      if (!seen.has(k)) { seen.add(k); labels.push({ ward: e.ward, verdict: real ? 'real' : 'false' }); }
    }
    rows.push({ found, fa });
  }
  const tail = rows.slice(10);
  const sum = (a, k) => a.reduce((x, r) => x + r[k], 0);
  return { seasons: tail.length, found: sum(tail, 'found'), trials: tail.length * OUTBREAKS.length, faPerSeason: +(sum(tail, 'fa') / tail.length).toFixed(2), wardsAdjusted: Object.keys(wardMultipliers(labels)).length, labels, meanScale: +(Object.values(wardMultipliers(labels)).reduce((a, b) => a + b, 0) / Math.max(1, Object.keys(wardMultipliers(labels)).length)).toFixed(2) || 1 };
}

const pick = id => SCENARIOS.find(x => x.id === id);
const scenarios = ['clean', 'moderate', 'heavy', 'severe'].map(id => [pick(id).label.split(':')[0], pick(id).noise]);
const out = scenarios.map(([label, noise]) => {
  const adaptive = run(noise, true);
    return { label, fixed: run(noise, false), adaptive, control: run(noise, false, adaptive.meanScale) };
});
let md = `# Officer feedback loop in simulation\n\nSeasons ${FIRST} to ${FIRST + N - 1} are replayed in order. A truthful officer labels every alert real or false. Each season uses per-ward thresholds learned from earlier seasons (Beta prior of 25% false alarms, multiplier clamped to 0.9 to 1.5). Results cover seasons 11 to ${N}, after ten seasons of labels. The labels are generated from the simulator's own ground truth, so this shows the mechanism, not how officers will really behave. The control column applies the adaptive run's average scale to every ward at once: in the simulator false alarms land on random wards, so any gain beyond the control would be ward-specific learning.\n\n| Noise | Fixed: detected | Fixed: false alarms per season | Adaptive: detected | Adaptive: false alarms per season | Wards adjusted | Mean scale | Control: same scale on every ward, detected | Control: false alarms per season |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const r of out) md += `| ${r.label} | ${r.fixed.found}/${r.fixed.trials} | ${r.fixed.faPerSeason} | ${r.adaptive.found}/${r.adaptive.trials} | ${r.adaptive.faPerSeason} | ${r.adaptive.wardsAdjusted} | ×${r.adaptive.meanScale} | ${r.control.found}/${r.control.trials} | ${r.control.faPerSeason} |\n`;
md += '\n## Reading\n\nThe feedback loop does reduce false alarms against the fixed threshold with almost no loss of detection. But the control, one scale applied to every ward, does at least as well, so this simulation gives no evidence that learning per ward helps beyond raising thresholds in general. The simulator scatters false alarms randomly across wards; real false alarms may cluster in particular wards (a chemist with irregular reporting, a market area), which is where per-ward learning could matter. That needs real labels from officers. Until then the feature is a tested mechanism and the shipped defaults are unchanged.\n';
await writeFile(join(root, 'docs', 'feedback-eval.md'), md);
console.log(md);
