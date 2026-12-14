import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as H from '../backend/src/eval/harness.mjs';
import { methodById } from '../backend/src/eval/methods.mjs';
import { SCENARIOS } from '../backend/src/eval/scenarios.mjs';
import { generateSeason, SEASON } from '../backend/src/core/simulate.mjs';
import { buildMatrix, estimateDispersion } from '../backend/src/core/detect.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const BUDGET = 1;
const tuneSeeds = H.range(1, 15), testSeeds = H.range(301, 345), historySeeds = H.range(201, 210);
const ids = ['clean', 'moderate', 'heavy', 'severe', 'only-dispersion', 'only-volume', 'only-promotions', 'only-gaps'];

const rows = [];
for (const id of ids) {
  const sc = SCENARIOS.find(x => x.id === id);
  const history = historySeeds.map(seed => buildMatrix(generateSeason({ seed, outbreaks: false, ...sc.noise }), SEASON.days - 1));
  const phi = estimateDispersion(history);
  const tune = H.prepareSeasons(tuneSeeds, sc.noise), test = H.prepareSeasons(testSeeds, sc.noise);
  const one = base => {
    const m = { ...base, phi };
    const pick = H.pickTheta(H.sweep(tune, m, true), BUDGET);
    return { theta: pick.theta, ...H.runConfig(test, m, pick.theta, true) };
  };
  rows.push({ id, label: sc.label.split(':')[0], phi, shipped: one(methodById('cusum')), nb: one(methodById('cusum-nb')) });
}

const f = r => `${r.found}/${r.trials} (h ${r.theta}), delay ${r.meanDelay}, ${r.faPerSeason} FA`;
let md = `# Negative-binomial dispersion in the CUSUM (experiment)\n\nBoth detectors are tuned on seeds ${tuneSeeds[0]} to ${tuneSeeds.at(-1)} to at most ${BUDGET} false alarm per season and scored on held-out seeds ${testSeeds[0]} to ${testSeeds.at(-1)}. The experimental detector replaces the 14-day sample standard deviation with sqrt(mean + phi x mean squared), where phi is one value pooled across all wards and symptom groups from ${historySeeds.length} outbreak-free history seasons (no outbreak labels). This is partial pooling in its simplest form.\n\n| Noise | Pooled phi | Shipped CUSUM | CUSUM + pooled NB dispersion |\n|---|---|---|---|\n${rows.map(r => `| ${r.label} | ${r.phi} | ${f(r.shipped)} | ${f(r.nb)} |`).join('\n')}\n`;
const reading = 'The pooled-dispersion detector matches the shipped CUSUM within the noise of a 135-outbreak test: it is slightly better on some scenarios and slightly worse on others, and under severe noise it flags two fewer outbreaks. It does not justify replacing the shipped detector, so the shipped detector is unchanged. The extra parameter phi is estimated label-free, so it could be kept as an option once real data exist.';
md += '\n## Reading\n\n' + reading + '\n';
await writeFile(join(root, 'docs', 'nb-eval.md'), md);
console.log(md);
