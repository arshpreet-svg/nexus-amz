import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { generateSeason, hospitalCases, SEASON, mulberry32 } from '../backend/src/core/simulate.mjs';
import { analyze, buildMatrix } from '../backend/src/core/detect.mjs';
import { scanSeries, NEIGHBOURS } from '../backend/src/core/spatial.mjs';
import { SYNDROME_IDS } from '../backend/src/core/medicines.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const CENTER = 'H/E', SYN = 'gastro', START = 24, PEAK = 35, END = 46;
const TEST_FIRST = Number(process.argv[2] || 301), HIST_FIRST = Number(process.argv[3] || 201), OUT = process.argv[4] || 'spatial-eval.md';
const history = Array.from({ length: 10 }, (_, i) => HIST_FIRST + i), tests = Array.from({ length: 45 }, (_, i) => TEST_FIRST + i);

function poisson(l, rnd) {
  if (l <= 0) return 0;
  if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * (rnd() + rnd() + rnd() + rnd() - 2) * 1.73));
  const L = Math.exp(-l); let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}
const tri = d => (d < START || d > END ? 0 : d <= PEAK ? (d - START) / (PEAK - START) : 1 - (d - PEAK) / (END - PEAK));

function season(seed, cPeak, nPeak) {
  const items = generateSeason({ seed, outbreaks: false });
  if (!cPeak) return items;
  const rnd = mulberry32(seed * 7919 + 13);
  for (const it of items) {
    const k = tri(it.day);
    if (!k) continue;
    const peak = it.ward === CENTER ? cPeak : NEIGHBOURS[CENTER].includes(it.ward) ? nPeak : 0;
    if (!peak) continue;
    const n = poisson(peak * k, rnd);
    it.c[SYN] += n; it.total += n;
    it.r[SYN] += Math.round(n * 0.44);
  }
  return items;
}

const clusterWards = [CENTER, ...NEIGHBOURS[CENTER]];
function episodesOf(flags) { let n = 0, prev = false; for (const f of flags) { if (f && !prev) n++; prev = f; } return n; }

const histMatrices = history.map(seed => buildMatrix(season(seed, 0, 0), SEASON.days - 1));
function falseEpisodes(lambda) {
  let n = 0;
  for (const M of histMatrices) for (const s of SYNDROME_IDS) {
    const by = Object.fromEntries(Object.keys(M.counts).map(w => [w, M.counts[w][s]]));
    n += episodesOf(scanSeries(by, SEASON.days - 1, lambda).map(x => x.alert));
  }
  return n / histMatrices.length;
}
let lambda = 4;
while (falseEpisodes(lambda) > 1 && lambda < 60) lambda += 0.5;

function evaluate(cPeak, nPeak) {
  let cu = 0, cuDelay = [], sc = 0, scDelay = [], cuFa = 0, scFa = 0;
  for (const seed of tests) {
    const items = season(seed, cPeak, nPeak);
    const R = analyze(items, SEASON.days - 1, (w, s, d) => hospitalCases(w, s, d, { seed }));
    const hit = R.events.filter(e => e.syndrome === SYN && clusterWards.includes(e.ward) && e.onset >= START - 2 && e.onset <= END);
    if (hit.length) { cu++; cuDelay.push(Math.min(...hit.map(e => e.onset)) - START); }
    cuFa += R.events.filter(e => !(e.syndrome === SYN && clusterWards.includes(e.ward)) && !(e.ward === 'L')).length;
    const M = buildMatrix(items, SEASON.days - 1);
    const by = Object.fromEntries(Object.keys(M.counts).map(w => [w, M.counts[w][SYN]]));
    const ser = scanSeries(by, SEASON.days - 1, lambda);
    let first = null;
    for (let d = START - 2; d <= END; d++) if (ser[d].alert && clusterWards.includes(ser[d].center) ) { first = d; break; }
    if (first !== null) { sc++; scDelay.push(first - START); }
    for (const s of SYNDROME_IDS) {
      const b2 = Object.fromEntries(Object.keys(M.counts).map(w => [w, M.counts[w][s]]));
      const sr = scanSeries(b2, SEASON.days - 1, lambda).map((x, d) => x.alert && !(s === SYN && d >= START - 2 && d <= END + 3));
      scFa += episodesOf(sr);
    }
  }
  const m = a => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null);
  return { cuFound: cu, cuDelay: m(cuDelay), scFound: sc, scDelay: m(scDelay), cuFa: +(cuFa / tests.length).toFixed(2), scFa: +(scFa / tests.length).toFixed(2) };
}

const cases = [['Strong centre, weak neighbours', 10, 4], ['Weak centre, weak neighbours', 5, 3], ['Very weak everywhere', 3, 2]];
const rows = cases.map(([label, c, n]) => ({ label, c, n, ...evaluate(c, n) }));
let md = `# Spatial scan across neighbouring wards (experiment)\n\nWards are neighbours when their cells touch in the dashboard's schematic grid (eight-neighbourhood). That is a drawing convenience, not real ward adjacency, which needs the BMC ward map. A planted ${SYN} outbreak starts in ward ${CENTER} and spills into its ${NEIGHBOURS[CENTER].length} neighbours, days ${START} to ${END}, peak per day extra bills shown below. The scan is an expectation-based Poisson scan over each ward plus its neighbours, with its threshold (log-likelihood ratio ${lambda}) set on 10 outbreak-free seasons so it gives at most 1 false episode per season. Detected means an alert on the right group in the right cluster; the shipped detector is credited for an alert in any ward of the cluster. Results are over ${tests.length} held-out seasons.\n\n| Case | Peak extra bills per day: centre, each neighbour | Shipped detector: detected | Delay from start | Scan: detected | Delay from start |\n|---|---|---|---|---|---|\n${rows.map(r => `| ${r.label} | ${r.c}, ${r.n} | ${r.cuFound}/${tests.length} | ${r.cuDelay} | ${r.scFound}/${tests.length} | ${r.scDelay} |`).join('\n')}\n\nFalse alerts per season elsewhere: shipped detector ${rows[0].cuFa}, scan ${rows[0].scFa}.\n`;
const reading = 'The scan flags weak, spread-out outbreaks a little earlier and a little more often than the single-ward detector (by a day or so, and 2 to 5 outbreaks out of 45). It does this at about 1 false episode per season against 0.36 for the shipped detector, so the comparison is not budget-matched and the gap could shrink or vanish at equal false-alarm rates. The planted spillover and the schematic adjacency are our own assumptions. The scan is therefore kept as a tested module and an experiment. It is not wired into the dashboard.';
md += OUT === 'spatial-eval.md' ? '\n## Reading\n\n' + reading + '\n' : `\n## Seeds\n\nTest seeds ${TEST_FIRST} to ${TEST_FIRST + 44}; threshold set on seeds ${HIST_FIRST} to ${HIST_FIRST + 9}. Compare with docs/spatial-eval.md, which uses other seeds. All outbreaks are simulated.\n`;
await writeFile(join(root, 'docs', OUT), md);
console.log(md);
