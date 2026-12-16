import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { cusumSeries, thresholds, CUSUM_H } from '../backend/src/core/detect.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const csv = process.argv[2];
const rows = (await readFile(csv, 'utf8')).trim().split('\n').slice(1).map(l => l.split(','));
const CATS = { M01AB: 'anti-inflammatory (acetic acid)', M01AE: 'anti-inflammatory (propionic acid)', N02BA: 'aspirin-type analgesic', N02BE: 'paracetamol-type analgesic', N05B: 'anxiolytic', N05C: 'hypnotic', R03: 'obstructive airway drugs', R06: 'antihistamine' };
const ids = Object.keys(CATS);
const col = Object.fromEntries(ids.map((c, i) => [c, i + 1]));
const years = rows.map(r => +r[9]);
const series = Object.fromEntries(ids.map(c => [c, rows.map(r => Math.round(+r[col[c]] || 0))]));
const totals = rows.map((_, i) => ids.reduce((a, c) => a + series[c][i], 0));
const n = rows.length;
const from = years.findIndex(y => y === 2016), to = years.findLastIndex(y => y === 2018);
const thr = thresholds(CUSUM_H, true);
const RAMP = 7, HOLD = 14, SPAN = 21, STEP = 7, LEAD_IN = 28;
const PEAKS = [1.5, 2, 3, 5];
const alertDays = sc => sc.map((s, d) => (s.level === 'alert' || s.level === 'high') ? d : -1).filter(d => d >= 0);
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const q90 = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)] : null; };
const wilson = (k, m) => {
  if (!m) return [0, 0];
  const z = 1.96, p = k / m, d = 1 + z * z / m;
  const c = p + z * z / (2 * m), r = z * Math.sqrt(p * (1 - p) / m + z * z / (4 * m * m));
  return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
};

const results = {};
for (const pk of PEAKS) results[pk] = { all: [], byCat: Object.fromEntries(ids.map(c => [c, []])) };
let excluded = 0, windows = 0;
const meanCount = Object.fromEntries(ids.map(c => [c, series[c].slice(from, to + 1).reduce((a, b) => a + b, 0) / (to - from + 1)]));

for (const c of ids) {
  for (let start = from; start + SPAN + 1 <= to; start += STEP) {
    windows++;
    const t = start + SPAN + 4;
    const ctrl = cusumSeries(series[c], totals, t, 10, thr);
    const pre = alertDays(ctrl).filter(d => d >= start - 7 && d <= start + SPAN);
    if (pre.length) { excluded++; continue; }
    const mu0 = series[c].slice(start - LEAD_IN, start).reduce((a, b) => a + b, 0) / LEAD_IN;
    for (const pk of PEAKS) {
      const xs = series[c].slice(), tt = totals.slice();
      for (let k = 0; k < SPAN; k++) {
        const m = k < RAMP ? 1 + (pk - 1) * (k + 1) / RAMP : pk;
        const extra = Math.round(mu0 * (m - 1));
        xs[start + k] += extra; tt[start + k] += extra;
      }
      const sc = cusumSeries(xs, tt, t, 10, thr);
      const hit = alertDays(sc).find(d => d >= start && d <= start + SPAN);
      const rec = hit == null ? { hit: false } : { hit: true, delay: hit - start };
      results[pk].all.push(rec);
      results[pk].byCat[c].push(rec);
    }
  }
}

const row = (a) => {
  const k = a.filter(r => r.hit).length, m = a.length, [lo, hi] = wilson(k, m);
  const dl = a.filter(r => r.hit).map(r => r.delay);
  return { m, k, pct: m ? 100 * k / m : 0, lo: 100 * lo, hi: 100 * hi, med: med(dl), p90: q90(dl) };
};
const f = x => x == null ? 'n/a' : (+x.toFixed(0)).toString();
let md = `# Detector on real pharmacy sales with injected outbreaks\n\nThe false-alarm check in \`docs/real-sales-check.md\` shows how often the detector fires on real noise. This check asks the other half: if an outbreak-like rise is added on top of the same real series, how often and how fast does the detector catch it.\n\nData: the same public Kaggle "Pharma sales data" set (daily sales of one pharmacy, 8 drug categories, outside India as far as the page says; country not confirmed). Categories are drug classes, not symptom groups.\n\nMethod: for each category, an outbreak starts every ${STEP} days from 2016 to 2018. The extra sales ramp linearly over ${RAMP} days to a peak multiple of the category's own average of the previous ${LEAD_IN} days, then hold to day ${SPAN}. The extra bills are added to both the category and the day's total. The shipped detector (CUSUM, h = ${CUSUM_H}, minimum 10 bills in 3 days) runs on the result. A start is excluded if the untouched series already alerts within 7 days before to ${SPAN} days after it. A hit is the first alert-level day within ${SPAN} days of the start; delay is counted from the start day. The injection is deterministic (no random numbers), so the result is reproducible. ${windows - excluded} injection windows were used and ${excluded} excluded.\n\nThis is not a real outbreak: the shape and size of the rise are my assumption, and the series has no real outbreak in it. It measures the detector's sensitivity against real day-to-day noise, nothing more.\n\n## Detection by size of rise\n\n| Peak level | Injections | Detected | 95% interval | Median delay (days) | 90th percentile delay |\n|---|---|---|---|---|---|\n`;
for (const pk of PEAKS) {
  const r = row(results[pk].all);
  md += `| ${pk}x normal | ${r.m} | ${r.pct.toFixed(0)}% | ${r.lo.toFixed(0)} to ${r.hi.toFixed(0)}% | ${f(r.med)} | ${f(r.p90)} |\n`;
}
md += `\n## By category (peak of 3x normal)\n\nThe detector needs at least 10 bills in 3 days, so a category that averages under about one bill a day is almost invisible. A category that is most of all bills is also hard to catch, because its share of bills can hardly rise. The average daily count shows both cases.\n\n| Category | Average bills per day, 2016 to 2018 | Injections | Detected | Median delay (days) |\n|---|---|---|---|---|\n`;
for (const c of ids) {
  const r = row(results[3].byCat[c]);
  md += `| ${c} ${CATS[c]} | ${meanCount[c].toFixed(1)} | ${r.m} | ${r.pct.toFixed(0)}% | ${f(r.med)} |\n`;
}
md += `\n## Reading\n\nThe alert gates are strict by design: an alert needs the 3-day count to reach 2.2 times normal and the group's share of all bills to reach 1.7 times normal, as well as the CUSUM score and at least 10 bills in 3 days. So a 1.5x or 2x rise rarely alerts, however long it lasts; the CUSUM score alone passes its limit within days, and the gates are what hold the alert back. The gates are what keep false alarms low (see \`docs/real-sales-check.md\`), and the price is that moderate outbreaks are missed. The simulator's outbreaks are larger than the moderate rises tested here, which is why its detection rate is near 100%; that number should not be read as general sensitivity.\n\nTwo further limits show in the tables. A category that averages under about one bill a day (the hypnotic class here) rarely reaches the 10-bill minimum. And a category that is most of all bills (paracetamol here, about half) can hardly raise its share, so it is almost undetectable. In Mumbai a ward's symptom group will be a small share of that ward's bills, so the share gate matters less, but ward groups are also small, so the minimum count matters more.\n\nThis check does not show lead over hospitals, accuracy on real outbreaks or performance in India.\n`;
await writeFile(join(root, 'docs', 'injection-eval.md'), md);
console.log(md);
