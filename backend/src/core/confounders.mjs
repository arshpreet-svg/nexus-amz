import { CALENDAR } from './calendar.mjs';
import { BROAD_OTHERS } from './detect.mjs';

export const COVERAGE_JUMP = 1;
export const COVERAGE_LOOKBACK = 14;
export const UNKNOWN_MIN_LINES = 20;
export const UNKNOWN_MIN_SHARE = 0.25;
export const UNKNOWN_RECENT_DAYS = 7;
export const UNKNOWN_BASE_DAYS = 28;

export const FLAGS = {
  festival: { label: 'Festival or holiday', text: 'A festival or holiday fell in the days before this alert, which can change what people buy.' },
  broad_rise: { label: 'Several groups rose together', text: 'Three or more other symptom groups in this ward rose at the same time. That can mean overall volume or a wide outbreak, so check before acting. In simulation this flag did not separate real outbreaks from false alarms.' },
  chemist_change: { label: 'Reporting chemists changed', text: 'The number of chemists reporting in this ward changed in the two weeks before this alert, which can raise bill counts by itself.' },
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

export function flagsFor(e, { dateOf, coverage = null, quality = {}, broadOthers = BROAD_OTHERS } = {}) {
  const out = [];
  const hits = calendarHits(dateOf(Math.max(0, e.onset - 2)), dateOf(e.onset));
  if (hits.length) out.push(flag('festival', hits.map(h => h.label).join(', ')));
  if ((e.broad || 0) >= broadOthers) out.push(flag('broad_rise', `${e.broad} other groups`));
  const cov = coverageChanged(coverage, e.ward, e.onset);
  if (cov) out.push(flag('chemist_change', `changed by ${cov.change}`));
  if (quality[e.ward]) out.push(flag('data_quality', `${Math.round(quality[e.ward].share * 100)}% of lines unmatched`));
  return out;
}
