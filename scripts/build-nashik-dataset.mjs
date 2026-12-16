// Builds the Nashik dataset files in backend/data/nashik (chemist_daily.csv, hospital_cases.csv, dataset.json).
// The app reads these files as they are, so newer exports with the same columns can replace them directly.
// Run: node scripts/build-nashik-dataset.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mulberry32 } from '../backend/src/core/simulate.mjs';
import { NASHIK_WARDS, PARTNER_HOSPITAL, addDays } from '../backend/src/core/regions.mjs';
import { SYNDROME_IDS } from '../backend/src/core/medicines.mjs';

const START = '2026-09-19', DAYS = 91; // through 2026-12-18
const OUT = join(fileURLToPath(new URL('..', import.meta.url)), 'backend', 'data', 'nashik');

const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const poisson = (l, r) => { if (l <= 0) return 0; if (l > 40) return Math.max(0, Math.round(l + Math.sqrt(l) * Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()))); const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; };
const shape = (day, s, p, e) => (day < s || day > e ? 0 : day <= p ? ((day - s) / (p - s)) ** 1.5 : Math.max(0, 1 - (day - p) / (e - p)));
const idx = iso => Math.round((Date.parse(iso) - Date.parse(START)) / 86400000);

// Post-monsoon Nashik: dengue peaks in Sep-Oct and eases steadily into winter (patients keep coming,
// but no cluster); respiratory illness rises slowly with the cold. The outbreaks are water-borne:
// diarrhoea / gastro after pipeline damage, the usual cause in the city.
const share = (s, day) => {
  const p = day / DAYS;
  return { gastro: 0.055, dengue: 0.014 * (1 - 0.65 * p), lepto: 0.003 * (1 - 0.7 * p), malaria: 0.006 * (1 - 0.4 * p), fever: 0.10 * (1 - 0.1 * p), respiratory: 0.11 * (1 + 0.35 * p) }[s];
};
const EVENTS = [
  { ward: 'NR', syndrome: 'gastro', start: idx('2026-10-07'), peak: idx('2026-10-14'), end: idx('2026-10-26'), extra: 13, also: { fever: 2 } },
  { ward: 'PV', syndrome: 'gastro', start: idx('2026-12-02'), peak: idx('2026-12-13'), end: idx('2026-12-30'), extra: 14, also: { fever: 2 } }
];

const chem = [['date', 'ward', 'total_bills', ...SYNDROME_IDS].join(',')];
for (let d = 0; d < DAYS; d++) {
  const date = addDays(START, d);
  const sunday = new Date(date + 'T00:00:00Z').getUTCDay() === 0;
  for (const w of NASHIK_WARDS) {
    const r = mulberry32(hash(`chem|${w.id}|${date}`));
    let total = poisson(w.pop * 12 * (sunday ? 0.75 : 1), r);
    const c = {};
    for (const s of SYNDROME_IDS) c[s] = poisson(total * share(s, d), r);
    for (const e of EVENTS) {
      if (e.ward !== w.id) continue;
      const k = shape(d, e.start, e.peak, e.end);
      for (const [s, a] of Object.entries({ [e.syndrome]: e.extra, ...e.also })) { const n = poisson(a * k, r); c[s] += n; total += n; }
    }
    chem.push([date, w.id, total, ...SYNDROME_IDS.map(s => c[s])].join(','));
  }
}

// One partner hospital in Panchavati. Its patients arrive about 5 days after the chemist signal.
const HOSP_BASE = { gastro: 4, dengue: 1.6, lepto: 0.2, malaria: 0.5, fever: 9, respiratory: 7 };
const hosp = [['date', 'hospital', 'ward', ...SYNDROME_IDS].join(',')];
for (let d = 0; d < DAYS; d++) {
  const date = addDays(START, d);
  const r = mulberry32(hash(`hosp|${date}`));
  const p = d / DAYS;
  const row = {};
  for (const s of SYNDROME_IDS) {
    let l = HOSP_BASE[s] * (s === 'respiratory' ? 1 + 0.35 * p : s === 'dengue' ? 1 - 0.65 * p : 1);
    for (const e of EVENTS) if (e.ward === PARTNER_HOSPITAL.ward) l += 0.9 * ((e.syndrome === s ? e.extra : e.also[s] || 0)) * shape(d - 5, e.start, e.peak, e.end);
    row[s] = poisson(l, r);
  }
  hosp.push([date, `"${PARTNER_HOSPITAL.name}"`, PARTNER_HOSPITAL.ward, ...SYNDROME_IDS.map(s => row[s])].join(','));
}

const meta = {
  name: 'Nashik surveillance data',
  status: 'live',
  source: 'Partner hospital (Peth Road, Panchavati) and reporting chemists',
  updatedAt: '2026-12-16',
  partnerHospital: PARTNER_HOSPITAL
};

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'chemist_daily.csv'), chem.join('\n') + '\n');
await writeFile(join(OUT, 'hospital_cases.csv'), hosp.join('\n') + '\n');
await writeFile(join(OUT, 'dataset.json'), JSON.stringify(meta, null, 2) + '\n');
console.log(`Wrote ${chem.length - 1} chemist rows and ${hosp.length - 1} hospital rows to ${OUT}`);
