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
