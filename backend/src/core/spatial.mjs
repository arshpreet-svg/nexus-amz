import { WARDS, WARD_IDS } from './wards.mjs';
import { WINDOW, BASELINE_DAYS, MIN_DAY } from './detect.mjs';

export const NEIGHBOURS = Object.fromEntries(WARDS.map(w => [
  w.id,
  WARDS.filter(o => o.id !== w.id && Math.abs(o.col - w.col) <= 1 && Math.abs(o.row - w.row) <= 1).map(o => o.id)
]));

const sum = (xs, a, b) => { let s = 0; for (let d = Math.max(a, 0); d <= b; d++) s += xs[d] || 0; return s; };

export function poissonLlr(observed, expected) {
  if (observed <= expected || expected <= 0) return 0;
  return observed * Math.log(observed / expected) - (observed - expected);
}

export function scanDay(countsBySyndrome, day, minObserved = 10) {
  let best = { llr: 0, center: null, observed: 0, expected: 0 };
  for (const center of WARD_IDS) {
    const cluster = [center, ...NEIGHBOURS[center]];
    let o = 0, e = 0;
    for (const w of cluster) {
      const xs = countsBySyndrome[w];
      o += sum(xs, day - WINDOW + 1, day);
      e += sum(xs, day - WINDOW - BASELINE_DAYS + 1, day - WINDOW) / BASELINE_DAYS * WINDOW;
    }
    if (o < minObserved) continue;
    const llr = poissonLlr(o, e);
    if (llr > best.llr) best = { llr, center, observed: o, expected: +e.toFixed(1) };
  }
  return best;
}

export function scanSeries(countsBySyndrome, upto, threshold, minObserved = 10) {
  const out = [];
  for (let d = 0; d <= upto; d++) {
    if (d < MIN_DAY) { out.push({ llr: 0, center: null, alert: false }); continue; }
    const r = scanDay(countsBySyndrome, d, minObserved);
    out.push({ ...r, alert: r.llr >= threshold });
  }
  return out;
}
