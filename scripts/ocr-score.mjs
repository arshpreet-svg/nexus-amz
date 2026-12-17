import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { scoreOcr, readCsv } from '../backend/src/eval/ocr-score.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const [truthPath, gotPath] = process.argv.slice(2);
if (!truthPath || !gotPath) { console.error('Usage: node scripts/ocr-score.mjs truth.csv extracted.csv'); process.exit(1); }
const r = scoreOcr(readCsv(await readFile(truthPath, 'utf8')), readCsv(await readFile(gotPath, 'utf8')));
const pct = x => x.value == null ? 'n/a' : `${(100 * x.value).toFixed(0)}% (${x.k} of ${x.n}; 95% interval ${(100 * x.interval[0]).toFixed(0)} to ${(100 * x.interval[1]).toFixed(0)}%)`;
const list = a => a.length ? a.map(([n, c]) => `${n} (${c})`).join(', ') : 'none';
const md = `# Bill reading accuracy (pilot-scale measurement)\n\nBills scored: ${r.bills}. With a sample this small the intervals are wide; read this as a pilot-scale measurement, not a general accuracy.\n\n| Measure | Result |\n|---|---|\n| Medicine-name recall (true names found) | ${pct(r.recall)} |\n| Precision (extracted names that are on the bill) | ${pct(r.precision)} |\n| Symptom-group accuracy among matched names | ${pct(r.groupAccuracy)} |\n\nMost common misses (true name not extracted): ${list(r.commonMisses)}\n\nMost common extras (extracted but not on the bill): ${list(r.commonExtras)}\n\nLimits: the bills were collected and typed out by the team, names were matched through the medicine dictionary where possible, and an extra name may be a real medicine the typed list left out.\n`;
await writeFile(join(root, 'docs', 'ocr-eval.md'), md);
console.log(md);
