const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

function corr(x, y) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

export function fitLag(chemist, hospital, origin, { minLag = 3, maxLag = 12, window = 40 } = {}) {
  const from = Math.max(maxLag, origin - window + 1);
  let best = null;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const x = [], y = [];
    for (let t = from; t <= origin; t++) { x.push(chemist[t - lag] || 0); y.push(hospital[t] || 0); }
    if (x.length < 8) continue;
    const r = corr(x, y);
    if (!best || r > best.r) best = { lag, r };
  }
  return best;
}

export function nowcast(chemist, hospital, origin, horizon = 3, opts = {}) {
  const fit = fitLag(chemist, hospital, origin, opts);
  if (!fit || fit.r < 0.3) return null;
  const { lag } = fit;
  const from = Math.max(lag, origin - (opts.window || 40) + 1);
  const x = [], y = [];
  for (let t = from; t <= origin; t++) { x.push(chemist[t - lag] || 0); y.push(hospital[t] || 0); }
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  if (!sxx) return null;
  const b = sxy / sxx, a = my - b * mx;
  let rss = 0;
  for (let i = 0; i < x.length; i++) rss += (y[i] - (a + b * x[i])) ** 2;
  const s = Math.sqrt(rss / Math.max(x.length - 2, 1));
  const out = [];
  for (let k = 1; k <= Math.min(horizon, lag); k++) {
    const xv = chemist[origin + k - lag] || 0;
    const pred = Math.max(0, a + b * xv);
    const half = 1.28 * s * Math.sqrt(1 + 1 / x.length + (xv - mx) ** 2 / sxx);
    out.push({ day: origin + k, pred: +pred.toFixed(2), low: +Math.max(0, pred - half).toFixed(2), high: +(pred + half).toFixed(2) });
  }
  return { lag, r: +fit.r.toFixed(2), forecasts: out };
}
