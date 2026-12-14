import { WINDOW, BASELINE_DAYS, MIN_DAY, LEVELS, scanSeries, cusumSeries, shareRatioOf, thresholds, CUSUM_H, CUSUM_GRID } from '../core/detect.mjs';

const rank = l => LEVELS.indexOf(l);

function sum(xs, a, b) {
  let s = 0;
  for (let d = Math.max(a, 0); d <= b; d++) s += xs[d] || 0;
  return s;
}

function moments(xs, a, b) {
  const n = b - a + 1;
  const mu = sum(xs, a, b) / n;
  let v = 0;
  for (let d = a; d <= b; d++) v += ((xs[d] || 0) - mu) ** 2;
  return { mu, sd: Math.sqrt(v / (n - 1)) };
}

const spreadOf = (mu, sd) => Math.max(sd, Math.sqrt(Math.max(mu, 1)));

function earsC2(xs, t) {
  const z = new Array(t + 1).fill(0);
  for (let d = MIN_DAY; d <= t; d++) {
    const { mu, sd } = moments(xs, d - 9, d - 3);
    z[d] = ((xs[d] || 0) - mu) / spreadOf(mu, sd);
  }
  return z;
}

function earsC3Stat(z2, t) {
  const out = new Array(t + 1).fill(0);
  for (let d = MIN_DAY; d <= t; d++) {
    let s = 0;
    for (let i = 0; i < 3; i++) s += Math.max(0, z2[d - i] - 1);
    out[d] = s;
  }
  return out;
}

function irls(y, w, trend) {
  const n = y.length, tc = (n - 1) / 2;
  const tt = y.map((_, i) => (trend ? i - tc : 0));
  let ws = 0, ys = 0;
  for (let i = 0; i < n; i++) { ws += w[i]; ys += w[i] * y[i]; }
  let b0 = Math.log(Math.max(ys / ws, 0.1)), b1 = 0;
  let s00 = 0, s01 = 0, s11 = 0;
  for (let it = 0; it < 30; it++) {
    s00 = 0; s01 = 0; s11 = 0;
    let r0 = 0, r1 = 0;
    for (let i = 0; i < n; i++) {
      const eta = b0 + b1 * tt[i], mu = Math.exp(Math.min(Math.max(eta, -10), 20)), wt = w[i] * mu, zz = eta + (y[i] - mu) / mu;
      s00 += wt; s01 += wt * tt[i]; s11 += wt * tt[i] * tt[i]; r0 += wt * zz; r1 += wt * zz * tt[i];
    }
    if (!trend) {
      const nb0 = Math.max(r0 / s00, -10), done = Math.abs(nb0 - b0) < 1e-8;
      b0 = nb0;
      if (done) break;
      continue;
    }
    const det = s00 * s11 - s01 * s01;
    if (det < 1e-9) break;
    const nb0 = Math.max((s11 * r0 - s01 * r1) / det, -10), nb1 = (s00 * r1 - s01 * r0) / det;
    const done = Math.abs(nb0 - b0) + Math.abs(nb1 - b1) < 1e-8;
    b0 = nb0; b1 = nb1;
    if (done) break;
  }
  return { b0, b1, s00, s01, s11, tt, tc };
}

function fitted(f, y, w) {
  const n = y.length;
  let chi = 0;
  const mu = f.tt.map((t, i) => Math.exp(Math.min(Math.max(f.b0 + f.b1 * t, -10), 20)));
  for (let i = 0; i < n; i++) chi += w[i] * (y[i] - mu[i]) ** 2 / Math.max(mu[i], 1e-3);
  return { mu, phi: Math.max(1, chi / Math.max(n - 2, 1)) };
}

function farringtonZ(xs, d) {
  const n = BASELINE_DAYS, a = d - WINDOW - n + 1;
  const y = [];
  for (let i = 0; i < n; i++) y.push(xs[a + i] || 0);
  let w = new Array(n).fill(1);
  let f = irls(y, w, true);
  let { mu, phi } = fitted(f, y, w);
  w = y.map((v, i) => {
    const r = 1.5 * (v ** (2 / 3) - mu[i] ** (2 / 3)) / Math.max(mu[i], 1e-3) ** (1 / 6) / Math.sqrt(phi);
    return r > 1 ? 1 / (r * r) : 1;
  });
  f = irls(y, w, true);
  ({ mu, phi } = fitted(f, y, w));
  const det = f.s00 * f.s11 - f.s01 * f.s01;
  const tStar = (n - 1 + WINDOW) - f.tc;
  let mu0, varEta;
  const slopeZ = det > 1e-9 ? Math.abs(f.b1) / Math.sqrt(Math.max(phi * f.s00 / det, 1e-12)) : 0;
  if (det > 1e-9 && slopeZ >= 1.96) {
    mu0 = Math.exp(Math.min(f.b0 + f.b1 * tStar, 20));
    varEta = phi * (f.s11 - 2 * tStar * f.s01 + tStar * tStar * f.s00) / det;
  } else {
    const g = irls(y, w, false);
    ({ phi } = fitted({ ...g, tt: y.map(() => 0), b1: 0 }, y, w));
    mu0 = Math.exp(Math.min(g.b0, 20));
    varEta = phi / Math.max(g.s00, 1e-9);
  }
  const v = Math.max(phi * mu0 + mu0 * mu0 * varEta, mu0, 1);
  const m = Math.max(mu0, 0.5);
  return ((xs[d] || 0) ** (2 / 3) - m ** (2 / 3)) / ((2 / 3) * m ** (-1 / 3) * Math.sqrt(v));
}

function farringtonSeries(xs, t) {
  const z = new Array(t + 1).fill(0);
  for (let d = MIN_DAY; d <= t; d++) z[d] = farringtonZ(xs, d);
  return z;
}

export const METHODS = [
  { id: 'cusum-nb', label: 'CUSUM with pooled negative-binomial dispersion (experimental)', short: 'CUSUM + NB dispersion', grid: CUSUM_GRID, core: true, nb: true },
  { id: 'cusum', label: 'Radar v2: CUSUM with ratio and share gates (shipped)', short: 'Radar v2 (CUSUM)', grid: CUSUM_GRID, shipped: CUSUM_H, core: true },
  { id: 'radar', label: 'Radar v1: 3-day z-score with ratio and share gates (previous release)', short: 'Radar v1 (z-score)', grid: [2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8, 10, 12], shipped: 5 },
  { id: 'radar-p', label: 'Radar v1 with graded persistence', short: 'Radar v1 + persistence', grid: [2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8, 10, 12], persist: true },
  { id: 'c2', label: 'EARS C2 (7-day baseline, 2-day guard)', short: 'EARS C2', grid: [2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10, 12, 15], prep: earsC2, stat: (z, t, th) => z },
  { id: 'c3', label: 'EARS C3 (3-day cumulation of C2)', short: 'EARS C3', grid: [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20], prep: earsC2, stat: (z, t) => earsC3Stat(z, t) },
  { id: 'farrington', label: 'Farrington-style (simplified quasi-Poisson trend, reweighted)', short: 'Farrington-style', grid: [2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10, 12, 15], prep: farringtonSeries, stat: (z, t, th) => z }
];

export const methodById = id => METHODS.find(m => m.id === id);

const memo = new WeakMap();

function prepared(method, xs, totals, t) {
  let bucket = memo.get(xs);
  if (!bucket) { bucket = new Map(); memo.set(xs, bucket); }
  const key = `${method.id}|${t}`;
  let p = bucket.get(key);
  if (p) return p;
  const recent = new Array(t + 1).fill(0), ratio = new Array(t + 1).fill(1), share = new Array(t + 1).fill(1);
  for (let d = MIN_DAY; d <= t; d++) {
    const baseSum = sum(xs, d - WINDOW - BASELINE_DAYS + 1, d - WINDOW);
    const r = sum(xs, d - WINDOW + 1, d);
    recent[d] = r;
    ratio[d] = (r + 1) / (baseSum / BASELINE_DAYS * WINDOW + 1);
    share[d] = shareRatioOf(r, baseSum, totals, d);
  }
  p = { z: method.prep(xs, t), recent, ratio, share };
  bucket.set(key, p);
  return p;
}

function levelFor(stat, ratio, share, recent, thr, minCount) {
  if (stat >= thr.high.z && ratio >= thr.high.ratio && share >= thr.high.share && recent >= minCount) return 'high';
  if (stat >= thr.alert.z && ratio >= thr.alert.ratio && share >= thr.alert.share && recent >= minCount) return 'alert';
  if (stat >= thr.watch.z && ratio >= thr.watch.ratio && share >= thr.watch.share && recent >= Math.ceil(minCount * 0.6)) return 'watch';
  return 'normal';
}

export function buildDetector(method, theta, gates = true, minCount = 10) {
  const thr = thresholds(theta, gates);
  if (method.nb) return (xs, totals, t) => cusumSeries(xs, totals, t, minCount, thr, undefined, method.phi ?? 0);
  if (method.core) return (xs, totals, t) => cusumSeries(xs, totals, t, minCount, thr);
  if (method.id === 'radar' || method.persist) {
    const rthr = thresholds(theta, gates, !!method.persist);
    return (xs, totals, t) => scanSeries(xs, totals, t, minCount, rthr);
  }
  return (xs, totals, t) => {
    const p = prepared(method, xs, totals, t);
    const st = method.stat(p.z, t, theta);
    const out = [];
    let prevRaw = 0;
    for (let d = 0; d <= t; d++) {
      const raw = d < MIN_DAY ? 'normal' : levelFor(st[d], p.ratio[d], p.share[d], p.recent[d], thr, minCount);
      let level = raw;
      if (level === 'high' && prevRaw < rank('alert')) level = 'alert';
      if (level === 'alert' && prevRaw < rank('watch')) level = 'watch';
      prevRaw = rank(raw);
      out.push({ level, z: +st[d].toFixed(2), ratio: +p.ratio[d].toFixed(2), x: xs[d] || 0, recent: p.recent[d], expected: 0, shareRatio: +p.share[d].toFixed(2) });
    }
    return out;
  };
}
