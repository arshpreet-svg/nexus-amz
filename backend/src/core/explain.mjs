import { publicScore, roundTo, MIN_CELL } from './privacy.mjs';
import { BASELINE_DAYS } from './detect.mjs';

const times = v => (Number.isInteger(v) ? String(v) : String(+v.toFixed(1)));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function buildExplain(e, { cells, wardTotals, alertZ, labels = [], scale = null, syndromeLabel, wardName, dateOf, day }) {
  const trig = e.trigger;
  const view = publicScore(trig, cells.slice(0, e.onset + 1), MIN_CELL);
  const hidden = view.recent == null;
  const from = Math.max(0, day - BASELINE_DAYS + 1);
  const window = wardTotals.slice(from, day + 1);
  const wardDailyBills = window.length ? roundTo(window.reduce((a, b) => a + b, 0) / window.length) : null;
  const wardLabels = labels.filter(l => l.ward === e.ward);
  const falseCount = wardLabels.filter(l => l.verdict === 'false').length;
  const lines = [];
  const date = dateOf(e.onset);
  if (hidden) {
    lines.push(`${syndromeLabel} medicine bills in ward ${e.ward} (${wardName}) rose well above the expected level of about ${view.expected} over the 3 days to ${date}, when the radar first flagged it. Some of the daily counts behind it are too small to publish.`);
  } else {
    lines.push(`${syndromeLabel} medicine bills in ward ${e.ward} (${wardName}) were ${view.recent} in the 3 days to ${date}, against about ${view.expected} expected (${times(view.ratio)} times normal). Their share of all bills was ${times(view.shareRatio)} times its usual level.`);
  }
  lines.push(`The alert fired because the running excess score reached ${times(view.z)} against a limit of ${times(alertZ)}${scale && scale !== 1 ? ` (raised ${times(scale)} times for this ward after officer feedback)` : ''}.`);
  if (e.confirmedBy === 'prescriptions') lines.push(e.rxLag > 0 ? `Prescription-only medicines for the same group also rose ${plural(e.rxLag, 'day')} later, so it is confirmed.` : 'Prescription-only medicines for the same group rose the same day, so it is confirmed.');
  else if (e.confirmedBy === 'hospital') lines.push(`Hospital reports flagged it ${plural(e.lead, 'day')} later, so it is confirmed.`);
  else lines.push('It is an early signal only: prescription sales and hospital reports have not confirmed it yet.');
  const ctx = [];
  if (wardDailyBills != null) ctx.push(`This ward sees about ${wardDailyBills} bills a day.`);
  if (wardLabels.length) ctx.push(`Officers marked ${falseCount} of ${wardLabels.length} earlier alert${wardLabels.length === 1 ? '' : 's'} in this ward as false.`);
  if (ctx.length) lines.push(ctx.join(' '));
  lines.push('This comes from chemist bills only. It is a signal to check, not a count of cases.');
  return {
    triggerDay: e.onset, triggerDate: date, hidden,
    recent: view.recent, expected: view.expected, ratio: view.ratio, shareRatio: view.shareRatio,
    score: +view.z.toFixed(1), limit: +alertZ.toFixed(1), wardDailyBills,
    earlierLabelled: wardLabels.length, earlierFalse: falseCount, lines
  };
}
