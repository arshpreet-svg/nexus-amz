import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { compareResponse } from '../backend/src/core/impact.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const rows = [], fourteen = [];
for (const ratio of [2.5, 4, 6]) for (const e of [0.2, 0.4, 0.7]) {
  const cells = [3, 7, 14].map(d => compareResponse({ ratio, flagDay: 30, laterDay: 30 + d, effectiveness: e }).reductionPct);
  fourteen.push(cells[2]);
  rows.push(`| ${ratio} | ${Math.round(e * 100)}% | ${cells.map(c => c + '%').join(' | ')} |`);
}
const md = `# Cases-averted estimator: behaviour and sanity check\n\nThe estimator is a stylised growth model, not a forecast. Cases grow at a daily rate estimated from the alert's ratio (ln of the ratio over ${9} days, capped between 3% and 30% a day). A response that takes ${2} days to organise then slows growth in proportion to its effectiveness over ${3} days, and under full control spread would fall 5% a day. Every one of those numbers is an assumption, shown on the dashboard.\n\nProjected fall in cases over 42 days from the start of the outbreak, if action begins N days earlier:\n\n| Alert ratio | Response slows spread by | 3 days earlier | 7 days earlier | 14 days earlier |\n|---|---|---|---|---|\n${rows.join('\n')}\n\n## Sanity check, not calibration\n\nA published Cairns simulation reports that starting vector control two weeks sooner cut median dengue cases by about half. For 14 days earlier our table gives ${Math.min(...fourteen)}% to ${Math.max(...fourteen)}%, depending on ratio and effectiveness, which is the same order of magnitude. No parameter was adjusted to match it. Other published models (Chaozhou, Lodi) differ in setting and intervention, and none gives a general rule per day of delay.\n\n## Limits\n\nThe model has one population, no mosquito or water-source dynamics, and a response effect we cannot measure. Treat the percentage as showing why timing matters, not as a prediction for a ward. Dashboard wording says projected cases, never lives saved.\n`;
await writeFile(join(root, 'docs', 'impact-model.md'), md);
console.log(md);
