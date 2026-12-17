import { CALENDAR } from './calendar.mjs';
import { BROAD_OTHERS } from './detect.mjs';

export const COVERAGE_JUMP = 1;
export const COVERAGE_LOOKBACK = 14;
export const UNKNOWN_MIN_LINES = 20;
export const UNKNOWN_MIN_SHARE = 0.25;
export const UNKNOWN_RECENT_DAYS = 7;
export const UNKNOWN_BASE_DAYS = 28;

export const STOCKOUT_MIN_DAYS = 2;
export const STOCKOUT_DIP = 0.2;
export const STOCKOUT_MIN_BASE = 3;
export const MONTH_START_DAYS = 5;
export const MONTH_START_GROUPS = ['respiratory', 'fever'];

export const FLAGS = {
  festival: { label: 'Festival or holiday', text: 'A festival or holiday fell in the days before this alert, which can change what people buy.' },
  broad_rise: { label: 'Several groups rose together', text: 'Three or more other symptom groups in this ward rose at the same time. That can mean overall volume or a wide outbreak, so check before acting. In simulation this flag did not separate real outbreaks from false alarms.' },
  chemist_change: { label: 'Reporting chemists changed', text: 'The number of chemists reporting in this ward changed in the two weeks before this alert, which can raise bill counts by itself.' },
  stockout: { label: 'Possible stockout', text: 'Counts for this group fell to almost nothing for two or more days in this ward while other bills stayed normal. That can mean a chemist ran out of stock, and a rise after restocking can be catching up, not new illness.' },
  month_start: { label: 'Start of the month', text: 'This alert started in the first days of a month, when many people buy regular medicines for ongoing conditions. We assume this can lift cough and fever medicine bills. That pattern has not been checked for Mumbai.' },
  data_quality: { label: 'Data quality', text: 'More bill lines than usual could not be matched to a medicine in this ward, so the counts may be unreliable.' }
};

const flag = (id, detail) => ({ id, label: FLAGS[id].label, text: FLAGS[id].text, ...(detail ? { detail } : {}) });

export function calendarHits(fromDate, toDate) {
  return CALENDAR.filter(c => c.date >= fromDate && c.date <= toDate);
}

export function unknownSpike(rows, day) {
  const sum = (a, b) => {
    let l = 0, u = 0;
    for (const r of rows) if (r.day >= a && r.day <= b && r.q) { l += r.q.l || 0; u += r.q.u || 0; }
    return { l, u };
  };
  const recent = sum(day - UNKNOWN_RECENT_DAYS + 1, day);
  const base = sum(day - UNKNOWN_RECENT_DAYS - UNKNOWN_BASE_DAYS + 1, day - UNKNOWN_RECENT_DAYS);
  if (recent.l < UNKNOWN_MIN_LINES) return null;
  const share = recent.u / recent.l;
  const baseShare = base.l >= UNKNOWN_MIN_LINES ? base.u / base.l : 0;
  if (share >= UNKNOWN_MIN_SHARE && share >= 2 * Math.max(baseShare, 0.05)) return { share: +share.toFixed(2), baseShare: +baseShare.toFixed(2), lines: recent.l };
  return null;
}

export function coverageChanged(coverage, ward, onset) {
  if (!coverage) return null;
  const now = coverage(ward, onset);
  let max = 0;
  for (let d = Math.max(0, onset - COVERAGE_LOOKBACK); d < onset; d++) max = Math.max(max, Math.abs(now - coverage(ward, d)));
  return max > COVERAGE_JUMP ? { change: max } : null;
}

export function seriesFrom(items) {
  const m = new Map();
  for (const it of items) {
    let w = m.get(it.ward);
    if (!w) { w = { totals: [], counts: {} }; m.set(it.ward, w); }
    w.totals[it.day] = it.total;
    for (const s of Object.keys(it.c || {})) (w.counts[s] ||= [])[it.day] = it.c[s];
  }
  return (ward, syndrome) => {
    const w = m.get(ward);
    return w && w.counts[syndrome] ? { xs: w.counts[syndrome], ts: w.totals } : null;
  };
}

const mean = (a, from, to) => {
  let s = 0, n = 0;
  for (let d = from; d <= to; d++) if (typeof a[d] === 'number') { s += a[d]; n++; }
  return n >= 10 ? s / n : null;
};

export function stockoutDip(series, onset) {
  if (!series) return null;
  const { xs, ts } = series;
  const from = Math.max(0, onset - 31), to = onset - 11;
  const mx = mean(xs, from, to), mt = mean(ts, from, to);
  if (mx == null || mt == null || mx < STOCKOUT_MIN_BASE) return null;
  let run = 0;
  for (let d = Math.max(0, onset - 10); d <= Math.min(onset + 2, xs.length - 1); d++) {
    const dip = typeof xs[d] === 'number' && xs[d] <= STOCKOUT_DIP * mx && ts[d] >= 0.6 * mt;
    run = dip ? run + 1 : 0;
    if (run >= STOCKOUT_MIN_DAYS) return { days: run, endDay: d };
  }
  return null;
}

export function monthStartHit(e, dateOf) {
  if (!MONTH_START_GROUPS.includes(e.syndrome)) return null;
  for (let d = Math.max(0, e.onset - 2); d <= e.onset; d++) if (Number(dateOf(d).slice(8, 10)) <= MONTH_START_DAYS) return { date: dateOf(d) };
  return null;
}

export function flagsFor(e, { dateOf, coverage = null, quality = {}, series = null, broadOthers = BROAD_OTHERS } = {}) {
  const out = [];
  const hits = calendarHits(dateOf(Math.max(0, e.onset - 2)), dateOf(e.onset));
  if (hits.length) out.push(flag('festival', hits.map(h => h.label).join(', ')));
  if ((e.broad || 0) >= broadOthers) out.push(flag('broad_rise', `${e.broad} other groups`));
  const cov = coverageChanged(coverage, e.ward, e.onset);
  if (cov) out.push(flag('chemist_change', `changed by ${cov.change}`));
  const dip = series ? stockoutDip(series(e.ward, e.syndrome), e.onset) : null;
  if (dip) out.push(flag('stockout', `${dip.days} days near zero`));
  if (monthStartHit(e, dateOf)) out.push(flag('month_start'));
  if (quality[e.ward]) out.push(flag('data_quality', `${Math.round(quality[e.ward].share * 100)}% of lines unmatched`));
  return out;
}
