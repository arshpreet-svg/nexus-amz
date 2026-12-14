import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { cusumSeries, episodes, thresholds, CUSUM_GRID, CUSUM_H } from '../backend/src/core/detect.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const csv = process.argv[2];
const rows = (await readFile(csv, 'utf8')).trim().split('\n').slice(1).map(l => l.split(','));
const CATS = { M01AB: 'anti-inflammatory (acetic acid)', M01AE: 'anti-inflammatory (propionic acid)', N02BA: 'aspirin-type analgesic', N02BE: 'paracetamol-type analgesic', N05B: 'anxiolytic', N05C: 'hypnotic', R03: 'obstructive airway drugs', R06: 'antihistamine' };
const ids = Object.keys(CATS);
const col = Object.fromEntries(ids.map((c, i) => [c, i + 1]));
const dates = rows.map(r => r[0]);
const years = rows.map(r => +r[9]);
const series = Object.fromEntries(ids.map(c => [c, rows.map(r => Math.round(+r[col[c]] || 0))]));
const totals = rows.map((_, i) => ids.reduce((a, c) => a + series[c][i], 0));
const n = rows.length;

const yearOf = i => years[i];
const trainEnd = years.findLastIndex(y => y <= 2015);
const testYears = [2016, 2017, 2018];
const testFrom = years.findIndex(y => y === 2016), testTo = years.findLastIndex(y => y === 2018);
const testDays = testTo - testFrom + 1;

function count(h, from, to, minCount = 10) {
  const thr = thresholds(h, true);
  const per = {};
  let total = 0;
  for (const c of ids) {
    const sc = cusumSeries(series[c], totals, n - 1, minCount, thr);
    const eps = episodes(sc).filter(e => e.onset >= from && e.onset <= to);
    per[c] = eps.length;
    total += eps.length;
  }
  return { per, total };
}

const seasons = (to, from) => (to - from + 1) / 365;
let calH = CUSUM_GRID.at(-1);
for (const h of CUSUM_GRID) {
  const r = count(h, 0, trainEnd);
  const perYear = r.total / seasons(trainEnd, 0);
  const perCatYear = perYear / ids.length;
  if (perCatYear <= 1) { calH = h; break; }
}
const def = count(CUSUM_H, testFrom, testTo), cal = count(calH, testFrom, testTo);
const yrs = testDays / 365;
const fmt = x => +(x / yrs).toFixed(2);

const R03 = series.R03, thr = thresholds(CUSUM_H, true);
const r03 = episodes(cusumSeries(R03, totals, n - 1, 10, thr)).filter(e => e.onset >= testFrom && e.onset <= testTo).map(e => dates[e.onset]);

let md = `# Detector on real daily pharmacy sales (false-alarm check)\n\nData: daily sales of one pharmacy, 8 drug categories, ${dates[0]} to ${dates.at(-1)} (${n} days), the public "Pharma sales data" set on Kaggle (CC BY-NC 4.0; copy read from a public GitHub mirror). The pharmacy is, as far as the dataset page says, outside India; I did not confirm the country. Categories are drug classes, not symptom groups, and there are no outbreak labels, so this is a noise check, not a detection test.\n\nMethod: each category is a series, the day's total across the 8 categories is the denominator, the threshold is calibrated on 2014 to 2015 so that the average over categories is at most 1 alert episode per category-year, and alerts are counted on 2016 to 2018 (${testDays} days). Counts are rounded to whole units; minimum count 10.\n\n| Setting | Threshold h | Alert episodes per category-year, 2016 to 2018 |\n|---|---|---|\n| Shipped default | ${CUSUM_H} | ${fmt(def.total / ids.length)} |\n| Calibrated on 2014 to 2015 | ${calH} | ${fmt(cal.total / ids.length)} |\n\nPer category at the shipped default (episodes per year): ${ids.map(c => `${c} ${fmt(def.per[c])}`).join(', ')}.\n\nPer category at the calibrated threshold: ${ids.map(c => `${c} ${fmt(cal.per[c])}`).join(', ')}.\n\nDates of R03 (obstructive airway drugs) episodes at the shipped default: ${r03.join(', ') || 'none'}.\n\n## Reading\n\nAlert episodes here are not necessarily false: real sales rise with seasons, and nothing labels them. The check shows how often the detector fires on real, noisy, single-pharmacy data and whether threshold calibration carries over from one period to the next. It says nothing about detection of outbreaks or about Mumbai.\n`;
await writeFile(join(root, 'docs', 'real-sales-check.md'), md);
console.log(md);
