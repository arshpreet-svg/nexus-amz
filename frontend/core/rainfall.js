export const HEAVY_MM = 64.5;
export const BOOST_DAYS = 10;
export const BOOST_SCALE = 0.85;

export function heavyRainDays(rain) {
  const out = [];
  rain.forEach((mm, d) => { if (mm >= HEAVY_MM) out.push(d); });
  return out;
}

export function rainScale(rain, day, { days = BOOST_DAYS, scale = BOOST_SCALE } = {}) {
  if (!rain) return 1;
  for (let d = Math.max(0, day - days); d <= day; d++) if ((rain[d] || 0) >= HEAVY_MM) return scale;
  return 1;
}
