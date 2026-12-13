import { SEASON, OUTBREAKS, VOLUME_JUMPS, HOSPITAL_DELAY, generateSeason, hospitalCases, intensity } from '../core/simulate.mjs';
import { buildMatrix, analyzeMatrix, MIN_DAY } from '../core/detect.mjs';
import { WARD_IDS } from '../core/wards.mjs';
import { SYNDROME_IDS } from '../core/medicines.mjs';
import { buildDetector } from './methods.mjs';

export const DAYS = SEASON.days;
export const TEST_CELLS = WARD_IDS.length * SYNDROME_IDS.length * (DAYS - MIN_DAY);

export function prepareSeason(seed, noise = {}, delay = HOSPITAL_DELAY) {
  const matrix = buildMatrix(generateSeason({ seed, ...noise }), DAYS - 1);
  const cache = new Map();
  const hospitalFn = (w, s, d) => {
    const key = `${w}|${s}|${d}`;
    let v = cache.get(key);
    if (v === undefined) { v = hospitalCases(w, s, d, { seed, delay }); cache.set(key, v); }
    return v;
  };
  return { seed, matrix, hospitalFn };
}

export const prepareSeasons = (seeds, noise, delay) => seeds.map(s => prepareSeason(s, noise, delay));

const isTrue = (o, e) => o.ward === e.ward && (o.syndrome === e.syndrome || o.also[e.syndrome] !== undefined) && e.onset >= o.start && e.onset <= o.end + 3;

export function evaluateSeason(season, detector) {
  const R = analyzeMatrix(season.matrix, DAYS - 1, season.hospitalFn, detector);
  const out = { found: 0, delays: [], leads: [], hospitalMissed: 0, hospitalDelays: [], falseEpisodes: 0, falseAlertDays: 0, jump: 0, coverage: [] };
  for (const o of OUTBREAKS) {
    const own = R.events.filter(e => e.ward === o.ward && e.syndrome === o.syndrome);
    let flagged = 0, core = 0;
    for (let d = o.start; d <= o.end; d++) {
      if (intensity(o, d) < 0.3) continue;
      core++;
      if (own.some(e => e.onset <= d && d <= e.last)) flagged++;
    }
    out.coverage.push(core ? flagged / core : 1);
    const hits = R.events.filter(e => e.ward === o.ward && e.syndrome === o.syndrome && e.onset >= o.start && e.onset <= o.end).sort((a, b) => a.onset - b.onset);
    if (!hits.length) continue;
    const e = hits[0];
    out.found++;
    out.delays.push(e.onset - o.start);
    if (e.official == null) out.hospitalMissed++;
    else { out.leads.push(e.lead); out.hospitalDelays.push(e.official - o.start); }
  }
  for (const e of R.events) {
    if (!OUTBREAKS.some(o => isTrue(o, e))) { out.falseEpisodes++; out.falseAlertDays += e.last - e.onset + 1; }
    if (VOLUME_JUMPS.some(v => v.ward === e.ward)) out.jump++;
  }
  return out;
}

export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}

const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = xs => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = v => (v == null ? null : +v.toFixed(1));
const r2 = v => (v == null ? null : +v.toFixed(2));

export function summarize(results) {
  const n = results.length, trials = n * OUTBREAKS.length;
  const found = results.reduce((a, r) => a + r.found, 0);
  const delays = results.flatMap(r => r.delays), leads = results.flatMap(r => r.leads), hosp = results.flatMap(r => r.hospitalDelays);
  const fa = results.reduce((a, r) => a + r.falseEpisodes, 0), faDays = results.reduce((a, r) => a + r.falseAlertDays, 0);
  const [lo, hi] = wilson(found, trials);
  return {
    seasons: n, found, trials,
    detRate: r2(found / trials), detLow: r2(lo), detHigh: r2(hi),
    meanDelay: r1(mean(delays)), medianDelay: r1(median(delays)),
    hospitalMeanDelay: r1(mean(hosp)), hospitalMissed: results.reduce((a, r) => a + r.hospitalMissed, 0),
    meanLead: r1(mean(leads)), minLead: leads.length ? Math.min(...leads) : null, leadN: leads.length,
    faPerSeason: r2(fa / n), faAlertDaysPerSeason: r1(faDays / n), faPer1000: r2(fa / n / TEST_CELLS * 1000),
    coverage: r2(mean(results.flatMap(r => r.coverage))),
    jumpPerSeason: r2(results.reduce((a, r) => a + r.jump, 0) / n)
  };
}

export function runConfig(seasons, method, theta, gates = true) {
  const detector = buildDetector(method, theta, gates);
  return summarize(seasons.map(s => evaluateSeason(s, detector)));
}

export function sweep(seasons, method, gates = true) {
  return method.grid.map(theta => ({ theta, ...runConfig(seasons, method, theta, gates) }));
}

export function pickTheta(points, budget) {
  const ok = points.filter(p => p.faPerSeason <= budget);
  const key = p => [-p.detRate, p.meanDelay ?? 99, -p.theta];
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  if (ok.length) return [...ok].sort(cmp)[0];
  return [...points].sort((a, b) => a.faPerSeason - b.faPerSeason || b.detRate - a.detRate)[0];
}

export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
