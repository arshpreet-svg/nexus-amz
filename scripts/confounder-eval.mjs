import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { OUTBREAKS, SEASON, dayToDate, simulatedCoverage } from '../backend/src/core/simulate.mjs';
import { analyzeMatrix, buildMatrix } from '../backend/src/core/detect.mjs';
import { flagsFor } from '../backend/src/core/confounders.mjs';
import { generateSeason } from '../backend/src/core/simulate.mjs';
import { SCENARIOS } from '../backend/src/eval/scenarios.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const FIRST = Number(process.argv[2] || 401), N = Number(process.argv[3] || 45);
const isTrue = (o, e) => o.ward === e.ward && (o.syndrome === e.syndrome || o.also[e.syndrome] !== undefined) && e.onset >= o.start && e.onset <= o.end + 3;
const PICK = ['clean', 'only-promotions', 'only-volume', 'heavy'];
const FLAG_IDS = ['festival', 'broad_rise', 'chemist_change'];
const pct = (k, n) => (n ? `${(100 * k / n).toFixed(0)}%` : 'n/a');

let md = `# Confounder flags: what they catch in simulation\n\nEach alert carries flags for festival or holiday days, several symptom groups rising together, and a change in the number of reporting chemists. A flag never suppresses an alert; it tells the officer to check the data first. This table measures, on ${N} fresh simulated seasons (seeds ${FIRST} to ${FIRST + N - 1}, not used to tune anything), how often each flag is raised on alerts that match a simulated outbreak and on alerts that do not.\n\nThe unreliable-lines flag (medicine names the dictionary could not match) is not simulated, because the simulator produces no bill text; it is covered by a unit test instead.\n\nSimulator only. The simulated season runs ${dayToDate(0)} to ${dayToDate(SEASON.days - 1)}, so only one calendar entry (Moharum, 26 Jun 2026) can fall inside it.\n\n| Noise scenario | Alerts matching an outbreak | Flagged | Alerts not matching an outbreak (false alarms) | Flagged | False alarms per season, all | False alarms per season, unflagged only |\n|---|---|---|---|---|---|---|\n`;
const detail = [];
for (const id of PICK) {
  const sc = SCENARIOS.find(s => s.id === id);
  let tAll = 0, tFlag = 0, fAll = 0, fFlag = 0;
  const byFlag = Object.fromEntries(FLAG_IDS.map(f => [f, { t: 0, f: 0 }]));
  for (let seed = FIRST; seed < FIRST + N; seed++) {
    const items = generateSeason({ seed, ...sc.noise });
    const R = analyzeMatrix(buildMatrix(items, SEASON.days - 1), SEASON.days - 1, null);
    for (const e of R.events) {
      const flags = flagsFor(e, { dateOf: dayToDate, coverage: simulatedCoverage ? (w, d) => simulatedCoverage(w, d) : null });
      const truth = OUTBREAKS.some(o => isTrue(o, e));
      if (truth) { tAll++; if (flags.length) tFlag++; } else { fAll++; if (flags.length) fFlag++; }
      for (const f of flags) if (byFlag[f.id]) byFlag[f.id][truth ? 't' : 'f']++;
    }
  }
  md += `| ${sc.label} | ${tAll} | ${pct(tFlag, tAll)} | ${fAll} | ${pct(fFlag, fAll)} | ${(fAll / N).toFixed(2)} | ${((fAll - fFlag) / N).toFixed(2)} |\n`;
  detail.push(`- ${sc.label}: ` + FLAG_IDS.map(f => `${f} on ${byFlag[f].t} true and ${byFlag[f].f} false alerts`).join('; '));
}
md += `\nBy flag:\n\n${detail.join('\n')}\n\n## Reading\n\nThe chemist-change flag separates cleanly here only because the one coverage change in the simulator is the Kurla reporting jump, which the simulator treats as a non-outbreak by construction; that is a built-in match, not evidence about real chemists. The festival flag never fires because the simulated season holds no listed date in an alert window. The several-groups flag is weak: in the heavy-noise scenario it is raised about as often on true outbreaks as on false alarms. A flag is useful only if it is raised on false alarms more often than on true outbreaks. Where the two flagged shares are similar, the flag is not discriminating and officers should not read it as a verdict. Flags never remove an alert, so every number above is about how an officer might prioritise, not about what the detector reports.\n\nNot covered: lagged official counts as a covariate, which needs real BMC counts (see \`docs/confounders.md\`).\n`;
await writeFile(join(root, 'docs', 'confounder-eval.md'), md);
console.log(md);
