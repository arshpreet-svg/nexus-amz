import { WARDS } from './wards.mjs';
import { SYNDROME_IDS, RX_SHARE } from './medicines.mjs';

export const SEASON = { days: 60, startDate: '2026-06-10', seed: 7, firstPlayableDay: 16 };

const BASE_SHARE = { gastro: 0.06, dengue: 0.006, lepto: 0.004, malaria: 0.008, fever: 0.10, respiratory: 0.12 };
const BILLS_PER_LAKH = 12;

export const OUTBREAKS = [
  { ward: 'M/E', syndrome: 'gastro', start: 21, peak: 29, end: 41, extra: 22, also: { fever: 4 },
    story: 'Contaminated water supply in Govandi after a pipeline breach' },
  { ward: 'K/E', syndrome: 'dengue', start: 29, peak: 38, end: 52, extra: 9, also: { fever: 14 },
    story: 'Dengue cluster around construction sites in Andheri East' },
  { ward: 'P/N', syndrome: 'lepto', start: 41, peak: 46, end: 56, extra: 7, also: { fever: 6 },
    story: 'Leptospirosis after the Day 40 cloudburst flooded Malad' }
];

export const VOLUME_JUMPS = [{ ward: 'L', fromDay: 35, factor: 1.7, chemists: 15, story: '15 new chemists in Kurla start reporting' }];

export const CHEMISTS_PER_LAKH = 2.4;
export function simulatedCoverage(wardId, day, wards = WARDS, jumps = VOLUME_JUMPS) {
  const w = wards.find(x => x.id === wardId);
  if (!w) return 0;
  let n = Math.round(w.pop * CHEMISTS_PER_LAKH);
  for (const j of jumps) if (j.ward === wardId && day >= j.fromDay) n += j.chemists || 0;
  return n;
}

export const HOSPITAL_DELAY = 7;

export const NOISE_OFF = { nbTheta: 0, volSigma: 0, synSigma: 0, dropout: 0 };

export function dayToDate(day) {
  const d = new Date(SEASON.startDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + day);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function prettyDate(day) {
  const [y, m, d] = dayToDate(day).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function poisson(lambda, rnd) {
  if (lambda <= 0) return 0;
  if (lambda > 40) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gaussian(rnd)));
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}
function gaussian(rnd) {
  return Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
}
function gammaSample(shape, rnd) {
  if (shape < 1) return gammaSample(shape + 1, rnd) * Math.pow(rnd() + 1e-12, 1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = gaussian(rnd); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = rnd();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u + 1e-12) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
function count(lambda, theta, rnd, noise) {
  if (lambda <= 0) return 0;
  if (!theta) return poisson(lambda, rnd);
  return poisson(lambda * gammaSample(1 / theta, noise) * theta, rnd);
}
function lognormal(sigma, noise) {
  return sigma ? Math.exp(sigma * gaussian(noise) - sigma * sigma / 2) : 1;
}

export function intensity(o, day) {
  if (day < o.start || day > o.end) return 0;
  if (day <= o.peak) return Math.pow((day - o.start) / (o.peak - o.start), 1.6);
  return Math.max(0, 1 - (day - o.peak) / (o.end - o.peak));
}

function season(syndrome, day) {
  const p = day / SEASON.days;
  if (syndrome === 'fever' || syndrome === 'respiratory') return 1 + 0.3 * p;
  if (syndrome === 'gastro') return 1 + 0.2 * p;
  if (syndrome === 'malaria' || syndrome === 'dengue') return 1 + 0.4 * p;
  return 1;
}

export function generateSeason(opts = {}) {
  const seed = opts.seed ?? SEASON.seed;
  const nz = { ...NOISE_OFF, ...opts };
  const items = [];
  const wards = opts.wards || WARDS, jumps = opts.volumeJumps || VOLUME_JUMPS, outbreaks = opts.outbreakList || OUTBREAKS;
  for (const w of wards) {
    for (let day = 0; day < SEASON.days; day++) {
      const rnd = mulberry32(hash(`${seed}|${w.id}|${day}`));
      const noise = mulberry32(hash(`noise|${seed}|${w.id}|${day}`));
      const weekday = new Date(dayToDate(day) + 'T00:00:00Z').getUTCDay();
      let volume = w.pop * BILLS_PER_LAKH * (weekday === 0 ? 0.75 : 1);
      for (const j of jumps) if (j.ward === w.id && day >= j.fromDay) volume *= j.factor;
      if (nz.dropout && noise() < nz.dropout) volume *= 0.4 * noise();
      volume *= lognormal(nz.volSigma, noise);
      let total = count(volume, nz.nbTheta, rnd, noise);
      const c = {};
      for (const s of SYNDROME_IDS) c[s] = count(total * BASE_SHARE[s] * season(s, day) * lognormal(nz.synSigma, noise), nz.nbTheta, rnd, noise);
      for (const so of opts.stockouts || []) {
        if (so.ward !== w.id) continue;
        const s = so.syndrome;
        if (day >= so.fromDay && day < so.fromDay + so.days) { const keep = Math.floor(c[s] * 0.05); total -= c[s] - keep; c[s] = keep; }
        else if (day >= so.fromDay + so.days && day < so.fromDay + so.days + 3) { const up = Math.round(c[s] * (so.catchUp ?? 1)); c[s] += up; total += up; }
      }
      if (opts.monthStart) {
        const dom = Number(dayToDate(day).slice(8, 10));
        if (dom <= 5) for (const s of opts.monthStart.syndromes) { const up = Math.round(c[s] * (opts.monthStart.factor - 1)); c[s] += up; total += up; }
      }
      for (const o of (opts.outbreaks === false ? [] : outbreaks)) {
        if (o.ward !== w.id) continue;
        const k = intensity(o, day);
        if (!k) continue;
        const extra = { [o.syndrome]: o.extra, ...o.also };
        for (const [s, amount] of Object.entries(extra)) {
          const n = poisson(amount * k, rnd);
          c[s] += n; total += n;
        }
      }
      const rxr = mulberry32(hash(`rx|${seed}|${w.id}|${day}`));
      const r = {};
      for (const s of SYNDROME_IDS) {
        let k = 0;
        for (let i = 0; i < c[s]; i++) if (rxr() < RX_SHARE[s]) k++;
        r[s] = k;
      }
      items.push({ ward: w.id, day, total, c, r });
    }
  }
  return items;
}

export function hospitalCases(wardId, syndrome, day, opts = {}) {
  const w = (opts.wards || WARDS).find(x => x.id === wardId);
  if (!w || day < 0) return 0;
  const seed = opts.seed ?? SEASON.seed, delay = opts.delay ?? HOSPITAL_DELAY;
  const rnd = mulberry32(hash(`hosp|${seed}|${wardId}|${syndrome}|${day}`));
  let lambda = w.pop * BILLS_PER_LAKH * BASE_SHARE[syndrome] * 0.12 * season(syndrome, day);
  for (const o of (opts.outbreakList || OUTBREAKS)) {
    if (o.ward !== wardId) continue;
    const amount = o.syndrome === syndrome ? o.extra : (o.also[syndrome] || 0);
    lambda += amount * 0.45 * intensity(o, day - delay);
  }
  return poisson(lambda, rnd);
}
