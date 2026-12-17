import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { generateSeason, hospitalCases, SEASON, mulberry32 } from '../backend/src/core/simulate.mjs';
import { analyze } from '../backend/src/core/detect.mjs';
import { WARDS } from '../backend/src/core/wards.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const FIRST = Number(process.argv[2] || 401), N = Number(process.argv[3] || 20);
const SYN = 'gastro', START = 24, PEAK = 35, END = 46, SHARE = Number(process.argv[4] || 3);
const tri = d => (d < START || d > END ? 0 : d <= PEAK ? (d - START) / (PEAK - START) : 1 - (d - PEAK) / (END - PEAK));
function poisson(l, rnd) {
  if (l <= 0) return 0;
  if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * (rnd() + rnd() + rnd() + rnd() - 2) * 1.73));
  const L = Math.exp(-l); let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}
const stats = new Map(WARDS.map(w => [w.id, { found: 0, trials: 0, delay: [], volume: 0 }]));
for (let i = 0; i < N; i++) {
  const seed = FIRST + i;
  const base = generateSeason({ seed, outbreaks: false });
  for (const w of WARDS) {
    const items = base.map(x => ({ ...x, c: { ...x.c }, r: { ...x.r } }));
    const mine = items.filter(x => x.ward === w.id);
    const meanGastro = mine.slice(0, 20).reduce((a, x) => a + x.c[SYN], 0) / 20;
    const meanTotal = mine.slice(0, 20).reduce((a, x) => a + x.total, 0) / 20;
    const rnd = mulberry32(seed * 104729 + w.id.charCodeAt(0) * 31 + w.id.length);
    for (const it of mine) {
      const k = tri(it.day);
      if (!k) continue;
      const n = poisson(SHARE * meanGastro * k, rnd);
      it.c[SYN] += n; it.total += n; it.r[SYN] += Math.round(n * 0.44);
    }
    const R = analyze(items, SEASON.days - 1, (ww, s, d) => hospitalCases(ww, s, d, { seed }));
    const hit = R.events.filter(e => e.ward === w.id && e.syndrome === SYN && e.onset >= START - 2 && e.onset <= END);
    const s = stats.get(w.id);
    s.trials++; s.volume += meanTotal / N;
    if (hit.length) { s.found++; s.delay.push(Math.min(...hit.map(e => e.onset)) - START); }
  }
}
const rows = [...stats.entries()].map(([id, s]) => ({ id, vol: s.volume, found: s.found, trials: s.trials, delay: s.delay.length ? s.delay.reduce((a, b) => a + b, 0) / s.delay.length : null })).sort((a, b) => a.vol - b.vol);
const groups = [['Lowest third by bill volume', rows.slice(0, 8)], ['Middle third', rows.slice(8, 16)], ['Highest third', rows.slice(16)]];
const sum = a => a.reduce((x, y) => x + y, 0);
let md = `# Detection by ward size (simulated, equity check)\n\n**All simulated.** In each of ${N} outbreak-free simulated seasons (seeds ${FIRST} to ${FIRST + N - 1}), one ward at a time gets a gastro outbreak whose extra bills are ${SHARE * 100}% of that ward's normal gastro bills at its peak (days ${START} to ${END}). The same share is used for every ward, so a small ward gets a small absolute rise. Bill volume is a stand-in for how many chemists report; it is not real coverage.\n\n| Ward group | Wards | Bills per day (typical) | Outbreaks detected | Detection rate | Average delay after start (days) |\n|---|---|---|---|---|---|\n`;
for (const [label, g] of groups) {
  const f = sum(g.map(x => x.found)), t = sum(g.map(x => x.trials));
  const ds = g.filter(x => x.delay != null).map(x => x.delay);
  md += `| ${label} | ${g.map(x => x.id).join(', ')} | ${Math.round(Math.min(...g.map(x => x.vol)))} to ${Math.round(Math.max(...g.map(x => x.vol)))} | ${f} of ${t} | ${(100 * f / t).toFixed(0)}% | ${ds.length ? (sum(ds) / ds.length).toFixed(1) : 'n/a'} |\n`;
}
const rate = g => sum(g.map(x => x.found)) / sum(g.map(x => x.trials));
const gap = Math.round(100 * (rate(groups[2][1]) - rate(groups[0][1])));
md += `\n## Reading\n\nIn this simulation the lowest-volume third of wards was detected ${gap >= 0 ? gap + ' percentage points less often' : Math.abs(gap) + ' percentage points more often'} than the highest-volume third, for an outbreak of the same proportion of each ward's usual bills. Because every ward gets a proportional outbreak, this understates the problem in real life, where a small ward's outbreak is also small in absolute terms; that case was not tested. Bill volume is only a stand-in for chemist coverage. The simulation has no real coverage data, real ward populations or real outbreaks, so it cannot say which Mumbai wards are under-covered.\n`;
await writeFile(join(root, 'docs', 'equity-eval.md'), md);
console.log(md);
