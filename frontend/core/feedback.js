export const PRIOR_FALSE = 1;
export const PRIOR_REAL = 3;
export const SLOPE = 2;
export const MIN_MULT = 0.9;
export const MAX_MULT = 1.5;

export function posteriorFalseRate(real, falseCount) {
  return (PRIOR_FALSE + falseCount) / (PRIOR_FALSE + PRIOR_REAL + real + falseCount);
}

export function multiplierFor(real, falseCount) {
  if (!real && !falseCount) return 1;
  const prior = PRIOR_FALSE / (PRIOR_FALSE + PRIOR_REAL);
  const m = 1 + SLOPE * (posteriorFalseRate(real, falseCount) - prior);
  return +Math.min(MAX_MULT, Math.max(MIN_MULT, m)).toFixed(3);
}

export function wardMultipliers(labels) {
  const tally = {};
  for (const l of labels) {
    const t = (tally[l.ward] ||= { real: 0, false: 0 });
    if (l.verdict === 'false') t.false++; else if (l.verdict === 'real') t.real++;
  }
  const out = {};
  for (const [w, t] of Object.entries(tally)) {
    const m = multiplierFor(t.real, t.false);
    if (m !== 1) out[w] = m;
  }
  return out;
}
