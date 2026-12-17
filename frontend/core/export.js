export const EXPORT_COLUMNS = [
  'signal_id', 'as_of_date', 'city', 'ward_code', 'ward_name', 'symptom_group', 'signal_start_date', 'status', 'alert_active',
  'peak_level', 'hospital_flag_date', 'observed_bills_3d', 'expected_bills_3d', 'ratio_to_normal', 'officer_review', 'data_flags', 'source', 'note'
];

export const EXPORT_NOTE = 'Unverified signal from pharmacy sales. It is not a count of patients.';
const STATUS = { prescriptions: 'supported by prescription sales', hospital: 'supported by hospital reports' };

export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns, rows) {
  return [columns.join(','), ...rows.map(r => columns.map(c => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
}

export function buildExport(st, { city, wardName, syndromeLabel }) {
  const verdicts = (st.feedback && st.feedback.labels) || {};
  const rows = st.events.map(e => {
    const x = e.explain || {};
    const v = verdicts[`${e.ward}|${e.syndrome}|${e.onset}`];
    return {
      signal_id: `${e.ward}-${e.syndrome}-${e.onsetDate}`,
      as_of_date: st.date,
      city,
      ward_code: e.ward,
      ward_name: wardName(e.ward),
      symptom_group: syndromeLabel(e.syndrome),
      signal_start_date: e.onsetDate,
      status: e.confirmedBy ? STATUS[e.confirmedBy] : 'early signal',
      alert_active: e.active ? 'yes' : 'no',
      peak_level: e.peakLevel,
      hospital_flag_date: e.officialDate || '',
      observed_bills_3d: x.recent == null ? '' : x.recent,
      expected_bills_3d: x.expected == null ? '' : x.expected,
      ratio_to_normal: x.ratio == null ? '' : x.ratio,
      officer_review: v === 'real' ? 'real signal' : v === 'false' ? 'false alarm' : 'not reviewed',
      data_flags: (e.flags || []).map(f => f.label).join('; '),
      source: 'Pharmacy bills read by Aushadh Radar',
      note: EXPORT_NOTE
    };
  });
  return { columns: EXPORT_COLUMNS, rows, csv: toCsv(EXPORT_COLUMNS, rows) };
}
