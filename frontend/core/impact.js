export const IMPACT_DEFAULTS = {
  effectiveness: 0.4,
  rampDays: 3,
  decline: 0.05,
  actionLag: 2,
  startOffset: 6,
  horizon: 42,
  fallbackGrowth: 0.12,
  minGrowth: 0.03,
  maxGrowth: 0.3,
  ratioSpanDays: 9
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function estimateGrowth(ratio, o = {}) {
  const d = { ...IMPACT_DEFAULTS, ...o };
  if (ratio == null || !Number.isFinite(ratio) || ratio <= 1) return { growth: d.fallbackGrowth, fromData: false };
  return { growth: clamp(Math.log(ratio) / d.ratioSpanDays, d.minGrowth, d.maxGrowth), fromData: true };
}

export function projectOutbreak({ growth, responseDay, effectiveness, rampDays, decline, horizon } = {}) {
  const d = { ...IMPACT_DEFAULTS };
  const g = growth ?? d.fallbackGrowth;
  const e = clamp(effectiveness ?? d.effectiveness, 0, 1);
  const ramp = Math.max(1, rampDays ?? d.rampDays);
  const dec = decline ?? d.decline;
  const H = horizon ?? d.horizon;
  const series = [1];
  let total = 1;
  for (let t = 1; t <= H; t++) {
    const k = responseDay == null || t <= responseDay ? 0 : Math.min(1, (t - responseDay) / ramp);
    const rate = g - e * k * (g + dec);
    const next = series[t - 1] * Math.exp(rate);
    series.push(next);
    total += next;
  }
  return { series, total };
}

export function compareResponse({ ratio, flagDay, laterDay, ...opts }) {
  const d = { ...IMPACT_DEFAULTS, ...opts };
  const { growth, fromData } = estimateGrowth(ratio, d);
  const daysEarlier = Math.max(0, laterDay - flagDay);
  const early = projectOutbreak({ ...d, growth, responseDay: d.startOffset + d.actionLag });
  const late = projectOutbreak({ ...d, growth, responseDay: d.startOffset + d.actionLag + daysEarlier });
  const reductionPct = late.total > 0 ? Math.round(100 * (1 - early.total / late.total)) : 0;
  return { growth: +growth.toFixed(3), growthFromData: fromData, daysEarlier, early, late, reductionPct, assumptions: { effectiveness: d.effectiveness, rampDays: d.rampDays, decline: d.decline, actionLag: d.actionLag, startOffset: d.startOffset, horizon: d.horizon } };
}
