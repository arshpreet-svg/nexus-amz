// Cities, wards and the workspaces built on them.
import { WARDS as MUMBAI_WARDS } from './wards.mjs';
import { generateSeason, hospitalCases, simulatedCoverage, SEASON, OUTBREAKS, VOLUME_JUMPS } from './simulate.mjs';

// Nashik Municipal Corporation's six administrative divisions. Populations in lakh (approximate).
// col/row place each division on the schematic map (north at top, Godavari flowing west to east).
export const NASHIK_WARDS = [
  { id: 'ST', name: 'Satpur', pop: 2.9, col: 0, row: 0 },
  { id: 'NW', name: 'Nashik West', pop: 2.7, col: 1, row: 0 },
  { id: 'PV', name: 'Panchavati', pop: 3.9, col: 2, row: 0 },
  { id: 'CD', name: 'New Nashik (CIDCO)', pop: 4.6, col: 0, row: 1 },
  { id: 'NE', name: 'Nashik East', pop: 3.1, col: 1, row: 1 },
  { id: 'NR', name: 'Nashik Road', pop: 3.6, col: 2, row: 1 }
];

export const CITIES = {
  mumbai: { id: 'mumbai', label: 'Mumbai', body: 'BMC', unit: 'ward', units: 'wards', wards: MUMBAI_WARDS },
  nashik: { id: 'nashik', label: 'Nashik', body: 'NMC', unit: 'division', units: 'divisions', wards: NASHIK_WARDS }
};
export const ALL_WARDS = Object.values(CITIES).flatMap(c => c.wards.map(w => ({ ...w, city: c.id })));
export const cityOfWard = id => (ALL_WARDS.find(w => w.id === id) || {}).city || null;

// The partner hospital contributing case data in Nashik.
export const PARTNER_HOSPITAL = { name: 'Partner hospital', area: 'Peth Road, Panchavati, Nashik', ward: 'PV', city: 'nashik' };

// Simulated Nashik monsoon: a dengue cluster near the Godavari ghats in Panchavati,
// a water-borne outbreak in Nashik Road, and a reporting jump in CIDCO that must not alarm.
export const NASHIK_OUTBREAKS = [
  { ward: 'PV', syndrome: 'dengue', start: 23, peak: 33, end: 48, extra: 8, also: { fever: 10 },
    story: 'Dengue cluster around stagnant water near the Godavari ghats in Panchavati' },
  { ward: 'NR', syndrome: 'gastro', start: 37, peak: 43, end: 53, extra: 14, also: { fever: 3 },
    story: 'Contaminated supply after a pipeline repair in Nashik Road' }
];
export const NASHIK_JUMPS = [{ ward: 'CD', fromDay: 30, factor: 1.6, chemists: 9, story: '9 new chemists in CIDCO start reporting' }];
const NASHIK_SEED = 4;

export const WORKSPACES = [
  { id: 'live-nashik', kind: 'live', city: 'nashik', ns: 'LIVE-NSK', label: 'Live data', short: 'Live' },
  { id: 'sim-nashik', kind: 'sim', city: 'nashik', ns: 'SIM-NSK', label: 'Simulation', short: 'Sim' },
  { id: 'sim-mumbai', kind: 'sim', city: 'mumbai', ns: '', label: 'Simulation', short: 'Sim' }
];
export const workspaceById = id => WORKSPACES.find(w => w.id === id) || null;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const istDate = ms => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);

function base(city) {
  const c = CITIES[city];
  const byId = new Map(c.wards.map(w => [w.id, w]));
  return { city, cityLabel: c.label, body: c.body, unit: c.unit, units: c.units, wards: c.wards, wardIds: c.wards.map(w => w.id), wardById: id => byId.get(id) || null };
}
function dates(startDate) {
  const dayToDate = d => addDays(startDate, d);
  const prettyDate = d => { const [y, m, dd] = dayToDate(d).split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
  return { startDate, dayToDate, prettyDate };
}

export function simRegion(city) {
  const mumbai = city === 'mumbai';
  const opts = mumbai ? {} : { wards: NASHIK_WARDS, outbreakList: NASHIK_OUTBREAKS, volumeJumps: NASHIK_JUMPS, seed: NASHIK_SEED };
  return {
    ...base(city), ...dates(SEASON.startDate), kind: 'sim',
    days: SEASON.days, firstPlayableDay: SEASON.firstPlayableDay,
    seed: () => generateSeason(opts),
    hospitalBase: (w, s, d) => hospitalCases(w, s, d, opts),
    outbreaks: mumbai ? OUTBREAKS : NASHIK_OUTBREAKS,
    volumeJumps: mumbai ? VOLUME_JUMPS : NASHIK_JUMPS,
    coverage: (w, d) => simulatedCoverage(w, d, mumbai ? MUMBAI_WARDS : NASHIK_WARDS, mumbai ? VOLUME_JUMPS : NASHIK_JUMPS)
  };
}

// dataset: output of buildDataset(). now: () => epoch ms.
export function liveRegion(city, dataset, now = () => Date.now()) {
  const b = base(city);
  const d = dates(dataset.startDate);
  const hospitalBase = (w, s, day) => (dataset.hospital[w] && dataset.hospital[w][s] && dataset.hospital[w][s][day]) || 0;
  return {
    ...b, ...d, kind: 'live', dataset: dataset.meta,
    lastDataDay: dataset.lastDay,
    todayIndex: () => daysBetween(dataset.startDate, istDate(now())),
    baseDays: () => dataset.days,
    baseDay: (w, day) => dataset.days.find(i => i.ward === w && i.day === day) || null,
    hospitalSources: (w, day) => (dataset.hospitalSources[w] && dataset.hospitalSources[w][day]) || [],
    hospitalBase,
    outbreaks: [], volumeJumps: [], coverage: null
  };
}
