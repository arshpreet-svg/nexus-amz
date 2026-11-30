import { WARDS } from './wards.mjs';
import { SYNDROME_IDS } from './medicines.mjs';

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

export const VOLUME_JUMPS = [{ ward: 'L', fromDay: 35, factor: 1.7, story: '15 new chemists in Kurla start reporting' }];

export const HOSPITAL_DELAY = 7;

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

function mulberry32(a) {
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

export function generateSeason() {
  const items = [];
  for (const w of WARDS) {
    for (let day = 0; day < SEASON.days; day++) {
      const rnd = mulberry32(hash(`${SEASON.seed}|${w.id}|${day}`));
      const weekday = new Date(dayToDate(day) + 'T00:00:00Z').getUTCDay();
      let volume = w.pop * BILLS_PER_LAKH * (weekday === 0 ? 0.75 : 1);
      for (const j of VOLUME_JUMPS) if (j.ward === w.id && day >= j.fromDay) volume *= j.factor;
      let total = poisson(volume, rnd);
      const c = {};
      for (const s of SYNDROME_IDS) c[s] = poisson(total * BASE_SHARE[s] * season(s, day), rnd);
      for (const o of OUTBREAKS) {
        if (o.ward !== w.id) continue;
        const k = intensity(o, day);
        if (!k) continue;
        const extra = { [o.syndrome]: o.extra, ...o.also };
        for (const [s, amount] of Object.entries(extra)) {
          const n = poisson(amount * k, rnd);
          c[s] += n; total += n;
        }
      }
      items.push({ ward: w.id, day, total, c });
    }
  }
  return items;
}

export function hospitalCases(wardId, syndrome, day) {
  const w = WARDS.find(x => x.id === wardId);
  if (!w || day < 0) return 0;
  const rnd = mulberry32(hash(`hosp|${SEASON.seed}|${wardId}|${syndrome}|${day}`));
  let lambda = w.pop * BILLS_PER_LAKH * BASE_SHARE[syndrome] * 0.12 * season(syndrome, day);
  for (const o of OUTBREAKS) {
    if (o.ward !== wardId) continue;
    const amount = o.syndrome === syndrome ? o.extra : (o.also[syndrome] || 0);
    lambda += amount * 0.45 * intensity(o, day - HOSPITAL_DELAY);
  }
  return poisson(lambda, rnd);
}
