import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { classifyLines, medicineAliases } from '../backend/src/core/medicines.mjs';
import { mulberry32 } from '../backend/src/core/simulate.mjs';
import { scoreOcr } from '../backend/src/eval/ocr-score.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const BILLS = Number(process.argv[2] || 2000), SEED = Number(process.argv[3] || 501);
const aliases = medicineAliases().filter(a => a.alias.length >= 4);
const FORMS = ['Tab', 'Tablet', 'Syp', 'Syrup', 'Cap', 'Strip of', 'Sachet', ''];
const STRENGTH = ['', '', '500 mg', '650 mg', '10 mg', '100 mg', '200 mg', '5 ml'];
const CONFUSE = [['o', '0'], ['0', 'o'], ['l', '1'], ['1', 'l'], ['i', 'l'], ['m', 'rn'], ['e', 'c'], ['a', 'o'], ['s', '5'], ['b', '6']];

function distort(text, level, rnd) {
  if (!level) return text;
  const out = [];
  for (const ch of text) {
    const r = rnd();
    if (r < level * 0.25) continue;
    if (r < level) {
      const c = CONFUSE.filter(([a]) => a === ch.toLowerCase());
      if (c.length) { out.push(c[Math.floor(rnd() * c.length)][1]); continue; }
    }
    out.push(ch);
  }
  return out.join('');
}

const LEVELS = [['No reading errors (by construction a perfect score)', 0], ['Light: about 1 in 50 characters wrong', 0.02], ['Moderate: about 1 in 20', 0.05], ['Heavy: about 1 in 10', 0.1]];
const rows = [];
for (const fuzzy of [false, true]) for (const [label, level] of LEVELS) {
  const rnd = mulberry32(SEED + Math.round(level * 1000));
  const truth = [], got = [];
  let unmatched = 0, lines = 0;
  for (let b = 0; b < BILLS; b++) {
    const n = 1 + Math.floor(rnd() * 4), chosen = [];
    for (let i = 0; i < n; i++) {
      const a = aliases[Math.floor(rnd() * aliases.length)];
      const line = [FORMS[Math.floor(rnd() * FORMS.length)], a.alias.replace(/\b\w/g, c => (rnd() < 0.5 ? c.toUpperCase() : c)), STRENGTH[Math.floor(rnd() * STRENGTH.length)]].filter(Boolean).join(' ');
      truth.push({ bill_id: `b${b}`, medicine: a.generic, group: a.syndrome });
      chosen.push(distort(line, level, rnd));
    }
    const { items, unmatched: um } = classifyLines(chosen, { fuzzy });
    lines += chosen.length; unmatched += um.length;
    for (const it of items) got.push({ bill_id: `b${b}`, medicine: it.generic, group: it.syndrome });
  }
  const r = scoreOcr(truth, got);
  rows.push({ label, fuzzy, level, lines, unmatched, r });
}
const pct = x => `${(100 * x.value).toFixed(1)}% (${(100 * x.interval[0]).toFixed(1)} to ${(100 * x.interval[1]).toFixed(1)})`;
let md = `# Bill reading on simulated bills

**Everything here is simulated.** ${BILLS} synthetic bills per row (seed ${SEED}) are built from medicine names in the project's own dictionary, with random dosage-form and strength words and random character errors. The dictionary matcher then reads each line, once with exact matching only and once with the fuzzy matching added later (one or two wrong characters allowed in names of 6 or more letters), and the scorer in \`backend/src/eval/ocr-score.mjs\` compares the result with what the bill was built from.

## What this does and does not show

- It tests only the step from text to medicine and symptom group (the dictionary matcher, with and without fuzzy matching). It does not test Textract, handwriting, photo quality, Devanagari text, or brand names that are missing from the dictionary. In the deployed system those go to the Bedrock model, which is not measured here.
- The first row scores 100% because the bills are built from the same dictionary. The useful rows are the ones with errors, and even they rest on my assumed error model (random substitutions and deletions), not on real Textract output.
- It says nothing about real bills. The real measurement still needs scanned bills with a typed answer key: see \`docs/ocr-eval.md\`.

| Matching | Reading errors | Lines | Lines the dictionary could not match | Medicines found (recall, 95% interval) | Correct among those found (precision) | Right symptom group among found |
|---|---|---|---|---|---|---|
`;
for (const x of rows) md += `| ${x.fuzzy ? 'With fuzzy matching' : 'Exact only'} | ${x.label} | ${x.lines} | ${(100 * x.unmatched / x.lines).toFixed(1)}% | ${pct(x.r.recall)} | ${pct(x.r.precision)} | ${pct(x.r.groupAccuracy)} |\n`;
md += `\nWhen the dictionary cannot match a line, the line is kept for the AI fallback. Those lines are not counted as wrong here, only as not found.\n`;
await writeFile(join(root, 'docs', 'ocr-sim-eval.md'), md);
console.log(md);
