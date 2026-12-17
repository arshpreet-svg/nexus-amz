// Loads the live (actual) dataset from plain CSV files, so real hospital and chemist exports can be dropped in.
//
// chemist_daily.csv   date,ward,total_bills,gastro,dengue,lepto,malaria,fever,respiratory
// hospital_cases.csv  date,hospital,ward,gastro,dengue,lepto,malaria,fever,respiratory
//
// Dates are YYYY-MM-DD. Ward is a division code (PV, NW, NE, NR, CD, ST). Blank cells count as 0.
import { SYNDROME_IDS } from './medicines.mjs';
import { daysBetween } from './regions.mjs';

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const src = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const toInt = (v, where) => {
  if (v === '' || v === undefined) return 0;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) throw new Error(`${where}: "${v}" is not a whole number`);
  return n;
};

// Returns { startDate, lastDay, days: [{ward, day, total, c, r}], hospital: {ward: {syndrome: {day: cases}}}, meta }.
export function buildDataset({ chemistCsv = '', hospitalCsv = '', meta = {}, wardIds }) {
  const chem = parseCsv(chemistCsv), hosp = parseCsv(hospitalCsv);
  const valid = new Set(wardIds);
  const problems = [];
  const check = (r, file, i) => {
    if (!ISO.test(r.date || '')) { problems.push(`${file} row ${i + 2}: date must be YYYY-MM-DD`); return false; }
    if (!valid.has(r.ward)) { problems.push(`${file} row ${i + 2}: unknown ward "${r.ward}"`); return false; }
    return true;
  };
  const chemOk = chem.filter((r, i) => check(r, 'chemist_daily.csv', i));
  const hospOk = hosp.filter((r, i) => check(r, 'hospital_cases.csv', i));
  const allDates = [...chemOk, ...hospOk].map(r => r.date).sort();
  if (!allDates.length) throw new Error('The live dataset is empty: add rows to chemist_daily.csv or hospital_cases.csv');
  const startDate = allDates[0], endDate = allDates[allDates.length - 1];

  const dayMap = new Map();
  chemOk.forEach((r, i) => {
    const day = daysBetween(startDate, r.date);
    const key = `${day}|${r.ward}`;
    const it = dayMap.get(key) || { ward: r.ward, day, total: 0, c: Object.fromEntries(SYNDROME_IDS.map(s => [s, 0])), r: Object.fromEntries(SYNDROME_IDS.map(s => [s, 0])) };
    const where = `chemist_daily.csv row ${i + 2}`;
    let groupSum = 0;
    for (const s of SYNDROME_IDS) { const v = toInt(r[s], where); it.c[s] += v; groupSum += v; }
    it.total += Math.max(toInt(r.total_bills, where), groupSum);
    dayMap.set(key, it);
  });

  const hospital = {};
  const hospitalSources = {}; // ward -> day -> [{ hospital, counts }], kept for tracing figures back to their source
  const hospitals = new Set();
  hospOk.forEach((r, i) => {
    const day = daysBetween(startDate, r.date);
    if (r.hospital) hospitals.add(r.hospital);
    const src = { hospital: r.hospital || 'Hospital (unnamed in file)', counts: {} };
    ((hospitalSources[r.ward] ||= {})[day] ||= []).push(src);
    const w = (hospital[r.ward] ||= {});
    for (const s of SYNDROME_IDS) {
      const v = toInt(r[s], `hospital_cases.csv row ${i + 2}`);
      (w[s] ||= {})[day] = ((w[s] || {})[day] || 0) + v;
      src.counts[s] = v;
    }
  });

  return {
    startDate, lastDay: daysBetween(startDate, endDate),
    days: [...dayMap.values()], hospital, hospitalSources,
    meta: {
      ...meta, startDate, endDate,
      chemistRows: chemOk.length, hospitalRows: hospOk.length, hospitals: [...hospitals],
      skippedRows: problems.length, problems: problems.slice(0, 20)
    }
  };
}
