export const MIN_CELL = 5;

export function suppressSmall(counts, k = MIN_CELL) {
  const out = {};
  let hidden = 0;
  for (const w of Object.keys(counts)) {
    out[w] = {};
    for (const s of Object.keys(counts[w])) {
      out[w][s] = counts[w][s].map(v => {
        if (v > 0 && v < k) { hidden++; return null; }
        return v;
      });
    }
  }
  return { counts: out, hidden };
}

export const TOTAL_STEP = 5;

const hiddenCell = (v, k) => v > 0 && v < k;

export function roundTo(v, step = TOTAL_STEP) {
  return Math.round(v / step) * step;
}

export function publicTotals(totals, step = TOTAL_STEP) {
  const out = {};
  for (const w of Object.keys(totals)) out[w] = totals[w].map(v => roundTo(v, step));
  return out;
}

export function publicScore(score, cells, k = MIN_CELL) {
  const last = cells.length - 1;
  const window = cells.slice(Math.max(0, last - 2), last + 1);
  const xHidden = hiddenCell(cells[last] || 0, k);
  const recentHidden = window.some(v => hiddenCell(v || 0, k));
  return {
    level: score.level,
    z: score.z,
    x: xHidden ? null : score.x,
    recent: recentHidden ? null : score.recent,
    expected: Math.round(score.expected),
    ratio: recentHidden ? null : score.ratio,
    shareRatio: recentHidden ? null : score.shareRatio
  };
}

export function publicWards(wards, rawCounts, day, k = MIN_CELL) {
  return wards.map(w => {
    const scores = {};
    for (const s of Object.keys(w.scores)) scores[s] = publicScore(w.scores[s], rawCounts[w.id][s].slice(0, day + 1), k);
    const top = w.top && w.top.syndrome && scores[w.top.syndrome] ? { ...w.top, ratio: scores[w.top.syndrome].ratio } : w.top;
    return { ...w, scores, top };
  });
}
