import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { generateSeason, hospitalCases, SEASON, OUTBREAKS, HOSPITAL_DELAY } from '../backend/src/core/simulate.mjs';
import { buildMatrix } from '../backend/src/core/detect.mjs';
import { nowcast } from '../backend/src/core/nowcast.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const seeds = Array.from({ length: 45 }, (_, i) => 301 + i);
const origins = Array.from({ length: 25 }, (_, i) => 26 + i);
let n = 0, covered = 0, errModel = 0, errPersist = 0, lagHits = 0, lagNear = 0, fits = 0, skipped = 0;
for (const seed of seeds) {
  const M = buildMatrix(generateSeason({ seed }), SEASON.days - 1);
  for (const o of OUTBREAKS) {
    const chem = M.counts[o.ward][o.syndrome];
    const hosp = Array.from({ length: SEASON.days }, (_, d) => hospitalCases(o.ward, o.syndrome, d, { seed }));
    for (const origin of origins) {
      const nc = nowcast(chem, hosp, origin, 3);
      if (!nc) { skipped++; continue; }
      fits++; if (nc.lag === HOSPITAL_DELAY) lagHits++; if (Math.abs(nc.lag - HOSPITAL_DELAY) <= 2) lagNear++;
      const persist = hosp.slice(origin - 6, origin + 1).reduce((a, b) => a + b, 0) / 7;
      for (const f of nc.forecasts) {
        const actual = hosp[f.day];
        n++;
        if (actual >= f.low && actual <= f.high) covered++;
        errModel += Math.abs(actual - f.pred);
        errPersist += Math.abs(actual - persist);
      }
    }
  }
}
const r = (a, b) => +(a / b).toFixed(2);
const md = `# Hospital-load nowcast (experiment)\n\nFor each planted outbreak series in ${seeds.length} held-out seasons, and for forecast origins on days ${origins[0]} to ${origins.at(-1)}, the nowcast learns the lag between chemist counts and hospital cases from data up to the origin (it is not told the lag), fits a line, and forecasts hospital cases for the next 1 to 3 days with an 80% interval. Baseline: the mean of the last 7 hospital days.\n\n| Measure | Result |\n|---|---|\n| Forecasts scored | ${n} |\n| Fits where the learned lag equals the simulator's ${HOSPITAL_DELAY} days | ${lagHits} of ${fits} (${Math.round(100 * lagHits / fits)}%) |\n| Fits where the learned lag is within 2 days of it | ${lagNear} of ${fits} (${Math.round(100 * lagNear / fits)}%) |\n| Origins skipped (no clear relationship yet) | ${skipped} |\n| Mean absolute error, nowcast | ${r(errModel, n)} cases per day |\n| Mean absolute error, 7-day mean | ${r(errPersist, n)} cases per day |\n| Share of actual values inside the 80% interval | ${Math.round(100 * covered / n)}% |\n\n## Reading\n\nThe nowcast beats the 7-day mean on average error, but not by a wide margin, and its nominal 80% interval covers only about 60% of outcomes, so the intervals are too narrow and should not be shown to officers as they are. The learned lag is often wrong: an outbreak ramps smoothly, so neighbouring lags correlate almost equally well and the best one is unstable. This test is also circular, because the simulator builds hospital cases as a baseline plus 0.45 times the chemist outbreak excess delayed by a fixed ${HOSPITAL_DELAY} days. With that advantage the result is modest, so we expect real data to be harder. The module is a tested experiment, is not wired into the dashboard, and makes no claim about Mumbai.`;
await writeFile(join(root, 'docs', 'nowcast-eval.md'), md);
console.log(md);
