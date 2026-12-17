import { WARD_IDS } from './wards.mjs';
import { SYNDROME_IDS, RX_SHARE } from './medicines.mjs';

export const LEVELS = ['normal', 'watch', 'alert', 'high'];
export const WINDOW = 3, BASELINE_DAYS = 14;
export const MIN_DAY = WINDOW - 1 + BASELINE_DAYS;

export const T = {
  persist: false,
  watch: { z: 3.5, ratio: 1.6, share: 1.3 },
  alert: { z: 5, ratio: 2.2, share: 1.7 },
  high: { z: 7, ratio: 3, share: 2.2 }
};

const rank = l => LEVELS.indexOf(l);
const sumRange = (xs, from, to) => { let s = 0; for (let d = from; d <= to; d++) s += xs[d] || 0; return s; };

export function shareRatioOf(recent, baseSum, totals, t) {
  const b0 = t - WINDOW - BASELINE_DAYS + 1, b1 = t - WINDOW;
  const tr = sumRange(totals, t - WINDOW + 1, t), tb = sumRange(totals, b0, b1);
  return ((recent + 0.5) / (tr + 1)) / ((baseSum + 0.5) / (tb + 1));
}

export function thresholds(z, gates = true, persist = false) {
  const g = lv => (gates ? { ratio: T[lv].ratio, share: T[lv].share } : { ratio: 0, share: 0 });
  return {
    persist,
    watch: { z: 0.7 * z, ...g('watch') },
    alert: { z, ...g('alert') },
    high: { z: 1.4 * z, ...g('high') }
  };
}

export function score(xs, t, totals, minCount = 10, base = xs, thr = T) {
  const x = xs[t] || 0;
  if (t < MIN_DAY) return { level: 'normal', z: 0, ratio: 1, x, recent: 0, expected: 0, mu: 0, shareRatio: 1 };
  const recent = sumRange(xs, t - WINDOW + 1, t);
  const b0 = t - WINDOW - BASELINE_DAYS + 1, b1 = t - WINDOW;
  const baseSum = sumRange(base, b0, b1);
  const mu = baseSum / BASELINE_DAYS;
  let v = 0;
  for (let d = b0; d <= b1; d++) v += ((base[d] || 0) - mu) ** 2;
  const sd = Math.sqrt(v / (BASELINE_DAYS - 1));
  const expected = mu * WINDOW;
  const spread = Math.max(Math.sqrt(WINDOW) * sd, Math.sqrt(Math.max(expected, 1)), 1);
  const z = (recent - expected) / spread;
  const ratio = (recent + 1) / (expected + 1);
  let shareRatio = ratio;
  if (totals) shareRatio = shareRatioOf(recent, baseSum, totals, t);
  let level = 'normal';
  if (z >= thr.high.z && ratio >= thr.high.ratio && shareRatio >= thr.high.share && recent >= minCount) level = 'high';
  else if (z >= thr.alert.z && ratio >= thr.alert.ratio && shareRatio >= thr.alert.share && recent >= minCount) level = 'alert';
  else if (z >= thr.watch.z && ratio >= thr.watch.ratio && shareRatio >= thr.watch.share && recent >= Math.ceil(minCount * 0.6)) level = 'watch';
  return {
    level, z: +z.toFixed(2), ratio: +ratio.toFixed(2), x, recent,
    expected: +expected.toFixed(1), mu, shareRatio: +shareRatio.toFixed(2)
  };
}

export function scanSeries(xs, totals, t, minCount = 10, thr = T) {
  const base = xs.slice(0, t + 1);
  const out = [];
  let prevRaw = 0, prevConfirmed = 0;
  for (let d = 0; d <= t; d++) {
    const sc = score(xs, d, totals, minCount, base, thr);
    const raw = rank(sc.level);
    let level = sc.level;
    if (level === 'high' && prevRaw < rank('alert')) level = 'alert';
    if (level === 'alert' && prevRaw < rank('watch')) level = 'watch';
    const confirmed = rank(level);
    if (confirmed >= rank('alert')) base[d] = sc.mu;
    if (thr.persist && confirmed >= rank('alert') && prevConfirmed < rank('alert') && !(sc.z >= thr.high.z && sc.ratio >= thr.high.ratio)) level = 'watch';
    prevConfirmed = confirmed;
    prevRaw = raw;
    const { mu, ...rest } = sc;
    out.push({ ...rest, level });
  }
  return out;
}

export const CUSUM_K = 0.5;
export const CUSUM_H = 8;
export const CUSUM_GRID = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30];
export const DEFAULT_THRESHOLDS = thresholds(CUSUM_H, true);

export function cusumSeries(xs, totals, t, minCount = 10, thr = DEFAULT_THRESHOLDS, k = CUSUM_K, phi = null) {
  const out = [];
  const base = xs.slice(0, t + 1);
  const cap = 2 * thr.alert.z;
  let s = 0, prevRaw = 0;
  for (let d = 0; d <= t; d++) {
    if (d < MIN_DAY) {
      out.push({ level: 'normal', z: 0, ratio: 1, x: xs[d] || 0, recent: 0, expected: 0, shareRatio: 1 });
      continue;
    }
    const b0 = d - WINDOW - BASELINE_DAYS + 1, b1 = d - WINDOW;
    const baseSum = sumRange(base, b0, b1), mu = baseSum / BASELINE_DAYS;
    let v = 0;
    for (let i = b0; i <= b1; i++) v += ((base[i] || 0) - mu) ** 2;
    const sd = Math.sqrt(v / (BASELINE_DAYS - 1));
    const spread = phi == null ? Math.max(sd, Math.sqrt(Math.max(mu, 1))) : Math.sqrt(Math.max(mu, 1) + phi * mu * mu);
    const z = ((xs[d] || 0) - mu) / spread;
    s = Math.min(Math.max(0, s + z - k), cap);
    const recent = sumRange(xs, d - WINDOW + 1, d), expected = mu * WINDOW;
    const ratio = (recent + 1) / (expected + 1);
    const shareRatio = totals ? shareRatioOf(recent, baseSum, totals, d) : ratio;
    let raw = 'normal';
    if (s >= thr.high.z && ratio >= thr.high.ratio && shareRatio >= thr.high.share && recent >= minCount) raw = 'high';
    else if (s >= thr.alert.z && ratio >= thr.alert.ratio && shareRatio >= thr.alert.share && recent >= minCount) raw = 'alert';
    else if (s >= thr.watch.z && ratio >= thr.watch.ratio && shareRatio >= thr.watch.share && recent >= Math.ceil(minCount * 0.6)) raw = 'watch';
    let level = raw;
    if (level === 'high' && prevRaw < rank('alert')) level = 'alert';
    if (level === 'alert' && prevRaw < rank('watch')) level = 'watch';
    if (rank(level) >= rank('alert')) base[d] = mu;
    prevRaw = rank(raw);
    out.push({ level, z: +s.toFixed(2), ratio: +ratio.toFixed(2), x: xs[d] || 0, recent, expected: +expected.toFixed(1), shareRatio: +shareRatio.toFixed(2) });
  }
  return out;
}

export const defaultDetector = (xs, totals, t) => cusumSeries(xs, totals, t);

export function estimateDispersion(matrices, minMean = 3) {
  let excess = 0, weight = 0;
  for (const { counts } of matrices) {
    for (const w of WARD_IDS) for (const sy of SYNDROME_IDS) {
      const xs = counts[w][sy];
      for (let d = MIN_DAY; d < xs.length; d += 7) {
        const b0 = d - WINDOW - BASELINE_DAYS + 1, b1 = d - WINDOW;
        const mu = sumRange(xs, b0, b1) / BASELINE_DAYS;
        if (mu < minMean) continue;
        let v = 0;
        for (let i = b0; i <= b1; i++) v += ((xs[i] || 0) - mu) ** 2;
        excess += v / (BASELINE_DAYS - 1) - mu;
        weight += mu * mu;
      }
    }
  }
  return weight ? +Math.max(0, excess / weight).toFixed(4) : 0;
}

export function calibrateThreshold(matrices, { budget = 1, grid = CUSUM_GRID, minCount = 10, margin = 0.84 } = {}) {
  let last = null;
  const k = matrices.length;
  for (const h of grid) {
    const thr = thresholds(h, true);
    let n = 0;
    for (const { counts, totals } of matrices) {
      for (const w of WARD_IDS) for (const sy of SYNDROME_IDS) {
        const xs = counts[w][sy];
        n += episodes(cusumSeries(xs, totals[w], xs.length - 1, minCount, thr)).length;
      }
    }
    const upper = (n + margin * Math.sqrt(n + 1) + 0.5) / k;
    last = { h, falseAlertsPerSeason: +(n / k).toFixed(2), upperBound: +upper.toFixed(2) };
    if (upper <= budget) return last;
  }
  return last;
}

export function buildMatrix(items, uptoDay, wardIds = WARD_IDS) {
  const counts = {}, totals = {}, rx = {};
  for (const w of wardIds) {
    totals[w] = new Array(uptoDay + 1).fill(0);
    counts[w] = {};
    rx[w] = {};
    for (const s of SYNDROME_IDS) { counts[w][s] = new Array(uptoDay + 1).fill(0); rx[w][s] = new Array(uptoDay + 1).fill(0); }
  }
  for (const it of items) {
    if (it.day > uptoDay || it.day < 0 || !totals[it.ward]) continue;
    totals[it.ward][it.day] += it.total || 0;
    for (const s of SYNDROME_IDS) { counts[it.ward][s][it.day] += (it.c && it.c[s]) || 0; rx[it.ward][s][it.day] += (it.r && it.r[s]) || 0; }
  }
  return { counts, totals, rx };
}

export function episodes(scores) {
  const out = [];
  let cur = null, quiet = 0;
  for (let d = 0; d < scores.length; d++) {
    const sc = scores[d];
    if (rank(sc.level) >= rank('alert')) {
      if (!cur) cur = { onset: d, last: d, peakRatio: sc.ratio, peakLevel: sc.level };
      cur.last = d; quiet = 0;
      if (sc.ratio > cur.peakRatio) cur.peakRatio = sc.ratio;
      if (rank(sc.level) > rank(cur.peakLevel)) cur.peakLevel = sc.level;
    } else if (cur && ++quiet >= 3) { out.push(cur); cur = null; quiet = 0; }
  }
  if (cur) out.push(cur);
  return out;
}

export function officialDay(hospitalSeries, from, t) {
  const scores = scanSeries(hospitalSeries, null, t, 6);
  for (let d = Math.max(MIN_DAY, from); d <= t; d++) if (rank(scores[d].level) >= rank('alert')) return d;
  return null;
}

export function analyze(items, day, hospitalFn, detector = defaultDetector, wardIds = WARD_IDS) {
  return analyzeMatrix(buildMatrix(items, day, wardIds), day, hospitalFn, detector);
}

export function rxAlertDay(scores, from, to) {
  for (let d = Math.max(from, 0); d <= to && d < scores.length; d++) if (rank(scores[d].level) >= rank('alert')) return d;
  return null;
}

export const BROAD_RATIO = 1.5, BROAD_MIN_RECENT = 6, BROAD_OTHERS = 3;

export function analyzeMatrix({ counts, totals, rx = null }, day, hospitalFn, detector = defaultDetector) {
  const levels = {}, wardTop = {}, events = [];
  for (const w of Object.keys(counts)) {
    levels[w] = {};
    let top = { level: 'normal', syndrome: null, z: 0, ratio: 1 };
    const all = {};
    for (const s of SYNDROME_IDS) all[s] = detector(counts[w][s], totals[w], day, w);
    for (const s of SYNDROME_IDS) {
      const scores = all[s];
      const rxScores = rx && RX_SHARE[s] > 0 ? cusumSeries(rx[w][s], totals[w], day, Math.max(3, Math.ceil(10 * RX_SHARE[s]))) : null;
      const sc = scores[day];
      levels[w][s] = sc;
      if (rank(sc.level) > rank(top.level) || (sc.level === top.level && sc.level !== 'normal' && sc.z > top.z)) top = { ...sc, syndrome: s };
      for (const ep of episodes(scores)) {
        let official = null;
        if (hospitalFn) {
          const hospital = [];
          for (let d = 0; d <= day; d++) hospital.push(hospitalFn(w, s, d));
          official = officialDay(hospital, ep.onset - 3, day);
        }
        const rxOnset = rxScores ? rxAlertDay(rxScores, ep.onset - 3, day) : null;
        const confirmedBy = rxOnset != null ? 'prescriptions' : official != null ? 'hospital' : null;
        events.push({
          ward: w, syndrome: s, onset: ep.onset, last: ep.last, peakRatio: ep.peakRatio, peakLevel: ep.peakLevel,
          active: day - ep.last < 3, levelNow: sc.level, official, lead: official == null ? null : official - ep.onset,
          rxOnset, rxLag: rxOnset == null ? null : rxOnset - ep.onset,
          stage: confirmedBy ? 'confirmed' : 'signal', confirmedBy,
          trigger: { ...scores[ep.onset] },
          broad: SYNDROME_IDS.filter(o => o !== s && all[o][ep.onset] && all[o][ep.onset].ratio >= BROAD_RATIO && all[o][ep.onset].recent >= BROAD_MIN_RECENT).length
        });
      }
    }
    wardTop[w] = top;
  }
  events.sort((a, b) => (b.active - a.active) || (b.onset - a.onset));
  return { day, levels, wardTop, events, counts, totals };
}
