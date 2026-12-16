import { $, el, ico, toast, withBusy, fmtTime, ago, initials, modal, csv, download } from './ui.js';
import { ALL_WARDS, CITIES } from './core/regions.js';

const anyWard = id => ALL_WARDS.find(w => w.id === id);

const ROLE_LABEL = { admin: 'Super admin', gov: 'Government', chemist: 'Chemist', hospital: 'Hospital' };
const ACTION_LABEL = {
  'auth.login': 'Signed in', 'auth.failed': 'Failed sign-in', 'bill.report': 'Bill reported', 'hospital.report': 'Hospital report', 'hospital.import': 'Hospital CSV import',
  'alert.sent': 'Alert sent', 'alert.label': 'Alert reviewed', 'user.create': 'User created', 'user.delete': 'User deleted',
  'user.password': 'Password changed', 'sim.reset': 'Season restarted', 'sim.day': 'Replay date set', 'data.edit': 'Data corrected'
};
const ACTION_TONE = { 'auth.failed': 'bad', 'alert.sent': 'warn', 'user.delete': 'bad', 'sim.reset': 'warn', 'data.edit': 'bad' };

const emptyRow = (cols, icon, text) => el('tr', { class: 'empty-row' }, el('td', { colspan: cols }, el('div', { class: 'empty' }, ico(icon), el('span', { text }))));
const skRows = (cols, n = 4) => Array.from({ length: n }, () => el('tr', {}, Array.from({ length: cols }, (_, i) => el('td', {}, el('span', { class: 'sk sk-line', style: `width:${[70, 55, 80, 45, 60][i % 5]}%` })))));

export function initPages(ctx) {
  const { api, getState, getUser, canDo, synLabel, synShort, fmtIso, fmtDate, wardName, refresh, openAlert } = ctx;
  let hospRows = null;

  /* ---------------- Alert history ---------------- */
  function histRows() {
    const S = getState();
    if (!S || S.slim) return [];
    const q = $('histQ').value.trim().toLowerCase(), st = $('histStatus').value, stage = $('histStage').value;
    return S.events
      .filter(e => !st || (st === 'active' ? e.active : !e.active))
      .filter(e => !stage || e.stage === stage)
      .filter(e => !q || `${e.ward} ${wardName(e.ward)} ${synLabel(e.syndrome)}`.toLowerCase().includes(q))
      .sort((a, b) => b.onset - a.onset);
  }

  function renderHistory() {
    const S = getState();
    if (!S || S.slim) return;
    const all = S.events;
    const leads = all.filter(e => e.lead != null && e.lead > 0).map(e => e.lead).sort((a, b) => a - b);
    $('hTotal').textContent = all.length;
    $('hTotalSub').textContent = `${all.filter(e => e.active).length} active now`;
    $('hConfirmed').textContent = all.filter(e => e.stage === 'confirmed').length;
    $('hLead').textContent = leads.length ? `${leads[Math.floor((leads.length - 1) / 2)]} days` : '–';
    const labels = (S.feedback && S.feedback.labels) || {};
    const rows = histRows();
    $('histSub').textContent = `${rows.length} of ${all.length} alerts · up to ${fmtDate(S.day, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const body = $('histBody');
    if (!rows.length) { body.replaceChildren(emptyRow(9, 'shield', all.length ? 'No alerts match these filters.' : 'No alerts have been raised yet this season.')); }
    else body.replaceChildren(...rows.map(e => {
      const lab = labels[`${e.ward}|${e.syndrome}|${e.onset}`];
      return el('tr', { class: 'clickable', tabindex: 0, title: 'Open on the overview', onclick: () => openAlert(e.ward, e.syndrome), onkeydown: k => { if (k.key === 'Enter') openAlert(e.ward, e.syndrome); } },
        el('td', {}, el('span', { class: `pill ${e.active ? (e.levelNow === 'high' ? 'high' : e.levelNow === 'alert' ? 'alert' : 'watch') : 'normal'}`, text: e.active ? 'Active' : 'Ended' })),
        el('td', {}, el('b', { text: e.ward }), el('small', { class: 'cell-sub', text: wardName(e.ward) })),
        el('td', { text: synLabel(e.syndrome) }),
        el('td', { text: fmtIso(e.onsetDate) }),
        el('td', {}, el('span', { class: 'stage ' + e.stage, text: e.stage === 'signal' ? 'Early signal' : e.confirmedBy === 'prescriptions' ? 'Confirmed · Rx' : 'Confirmed · hospital' })),
        el('td', { text: e.officialDate ? fmtIso(e.officialDate) : '–' }),
        el('td', { class: 'num', text: e.lead != null ? `${e.lead} d` : '–' }),
        el('td', { class: 'num', text: e.peakRatio != null ? `×${e.peakRatio}` : '–' }),
        el('td', {}, lab ? el('span', { class: 'review ' + lab, text: lab === 'real' ? 'Real outbreak' : 'False alarm' }) : el('span', { class: 'muted', text: 'Not reviewed' })));
    }));

    const tl = [];
    for (const e of all) {
      tl.push({ day: e.onset, kind: 'signal', e });
      if (e.stage === 'confirmed') tl.push({ day: e.confirmedBy === 'prescriptions' ? e.onset + (e.rxLag || 0) : e.official, kind: 'confirmed', e });
    }
    tl.sort((a, b) => b.day - a.day);
    $('timeline').replaceChildren(...(tl.length ? tl.slice(0, 12).map(t => el('li', { class: t.kind },
      el('span', { class: 'tl-dot' }),
      el('div', {},
        el('b', { text: `${t.kind === 'signal' ? 'Early signal' : 'Confirmed'} · ${synShort(t.e.syndrome)} in ${t.e.ward} ${wardName(t.e.ward)}` }),
        el('small', { text: `${fmtDate(t.day, { weekday: 'short', day: 'numeric', month: 'short' })} · ${t.kind === 'signal' ? 'SNS alert to ward team' : t.e.confirmedBy === 'prescriptions' ? 'prescription sales rising too' : 'hospital reports rising too'}` })))) :
      [el('li', { class: 'tl-empty' }, el('div', { class: 'empty' }, ico('clock'), el('span', { text: 'Events will appear here as the season unfolds.' })))]));
    renderHospList($('histHosp'), hospRows, true);
  }

  async function loadHospRows() {
    if (!canDo('hospital') && !canDo('dashboard')) return;
    try { hospRows = (await api('GET', '/api/hospital')).reports; } catch { hospRows = []; }
    $('hHosp').textContent = hospRows.length;
  }

  function renderHospList(box, rows, showBy) {
    if (rows == null) { box.replaceChildren(...[0, 1, 2].map(() => el('div', { class: 'sk-row' }, el('span', { class: 'sk-col' }, el('span', { class: 'sk sk-line', style: 'width:60%' }), el('span', { class: 'sk sk-line', style: 'width:40%' }))))); return; }
    if (!rows.length) { box.replaceChildren(el('div', { class: 'feed-empty' }, ico('hospital'), el('span', { text: 'No hospital reports yet this season.' }))); return; }
    const groups = new Map();
    for (const r of rows) {
      const k = `${r.by}|${r.ward}|${r.day}`;
      if (!groups.has(k)) groups.set(k, { ...r, items: [] });
      groups.get(k).items.push(r);
    }
    box.replaceChildren(el('div', { class: 'feed' }, [...groups.values()].slice(0, 12).map(g => el('div', { class: 'feed-row' },
      el('span', {}, el('b', { text: `Ward ${g.ward} · ${fmtIso(g.date)}` }), el('small', { text: `${showBy ? `@${g.by} · ` : ''}${g.items.map(i => `${synShort(i.syndrome)} ${i.cases}`).join(' · ')} · ${ago(g.at)}` })),
      el('span', { class: 'gtag', text: `${g.items.reduce((a, i) => a + i.cases, 0)} cases` })))));
  }

  $('histQ').addEventListener('input', renderHistory);
  $('histStatus').addEventListener('change', renderHistory);
  $('histStage').addEventListener('change', renderHistory);
  $('histCsv').addEventListener('click', () => {
    const S = getState();
    const labels = (S.feedback && S.feedback.labels) || {};
    const rows = histRows().map(e => [e.active ? 'active' : 'ended', e.ward, wardName(e.ward), synLabel(e.syndrome), e.onsetDate, e.stage, e.confirmedBy || '', e.officialDate || '', e.lead ?? '', e.peakRatio ?? '', labels[`${e.ward}|${e.syndrome}|${e.onset}`] || '']);
    download(`aushadh-radar-alerts-${S.date}.csv`, csv([['status', 'ward', 'ward_name', 'symptom_group', 'radar_alert', 'stage', 'confirmed_by', 'hospital_flag', 'lead_days', 'peak_ratio', 'officer_review'], ...rows]));
    toast(`Exported ${rows.length} alerts.`);
  });

  /* ---------------- Hospital reporting ---------------- */
  let hospReady = false;
  function setupHospital() {
    const S = getState(), me = getUser();
    if (!S || hospReady) return;
    hospReady = true;
    const w = $('hospWard');
    w.replaceChildren(...S.wards.slice().sort((a, b) => a.id.localeCompare(b.id)).filter(x => me.role !== 'hospital' || x.id === me.ward).map(x => el('option', { value: x.id, text: `${x.id} · ${x.name}` })));
    if (me.role === 'hospital') { w.value = me.ward; w.disabled = true; }
    $('caseGrid').replaceChildren(...S.syndromes.map(s => el('div', { class: 'case' },
      el('label', { for: 'case_' + s.id }, s.label, el('small', { text: s.hint })),
      el('input', { id: 'case_' + s.id, type: 'number', min: 0, max: 5000, step: 1, inputmode: 'numeric', placeholder: '0' }))));
  }
  function fillDays() {
    const S = getState();
    if (!S) return;
    const sel = $('hospDay'), keep = sel.value;
    const cur = S.currentDay ?? S.day;
    const opts = [];
    for (let d = cur; d >= Math.max(0, cur - 13); d--) opts.push(el('option', { value: d, text: `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}${d === cur ? ' (today)' : ''}` }));
    sel.replaceChildren(...opts);
    if (keep && [...sel.options].some(o => o.value === keep)) sel.value = keep;
  }
  async function loadHospital() {
    setupHospital(); fillDays();
    renderHospList($('hospList'), null);
    try { await refresh(); fillDays(); } catch {}
    await loadHospRows();
    $('tplWard').textContent = getUser().role === 'hospital' ? getUser().ward : 'the ward chosen above';
    $('hospListTitle').textContent = getUser().role === 'hospital' ? 'Your submissions' : 'All hospital submissions';
    renderHospList($('hospList'), hospRows, getUser().role !== 'hospital');
  }
  $('hospForm').addEventListener('submit', async e => {
    e.preventDefault();
    const S = getState();
    const cases = {};
    for (const s of S.syndromes) { const v = $('case_' + s.id).value.trim(); if (v !== '') cases[s.id] = Number(v); }
    const out = $('hospResult');
    if (!Object.keys(cases).length) { out.replaceChildren(el('p', { class: 'err' }, ico('warn'), 'Enter at least one case count.')); return; }
    await withBusy($('hospSubmit'), 'Submitting', async () => {
      try {
        const r = await api('POST', '/api/hospital', { body: { ward: $('hospWard').value, day: Number($('hospDay').value), cases } });
        out.replaceChildren(el('div', { class: 'result' }, el('div', { class: 'result-head' }, ico('check'), el('span', { text: `Recorded ${r.total} cases for ward ${r.ward} on ${fmtIso(r.date)}.` })),
          el('ul', {}, r.rows.map(x => el('li', {}, el('span', { text: synLabel(x.syndrome) }), el('span', { class: 'gtag', text: `${x.cases}` }))))));
        for (const s of S.syndromes) $('case_' + s.id).value = '';
        toast('Hospital report submitted.');
        await loadHospRows();
        renderHospList($('hospList'), hospRows, getUser().role !== 'hospital');
        if (canDo('dashboard')) refresh().catch(() => {});
      } catch (ex) { out.replaceChildren(el('p', { class: 'err' }, ico('warn'), ex.message)); }
    });
  });

  /* ---------------- Hospital CSV import ---------------- */
  let csvText = null;
  const tplWard = () => getUser().role === 'hospital' ? getUser().ward : ($('hospWard').value || (getState().wards[0] || {}).id || 'PV');
  $('tplBtn').addEventListener('click', () => {
    const S = getState(), w = tplWard();
    const cur = S.currentDay ?? S.day;
    const ids = S.syndromes.map(s => s.id);
    const sample = { gastro: [6, 5, 7], dengue: [1, 0, 1], lepto: [0, 0, 0], malaria: [0, 1, 0], fever: [9, 8, 10], respiratory: [7, 8, 6] };
    const rows = [['date', 'ward', ...ids]];
    for (let k = 2; k >= 0; k--) rows.push([S.workspace.kind === 'live' ? addIso(S.startDate, Math.max(0, cur - k)) : addIso(S.startDate, Math.max(0, cur - k)), w, ...ids.map(id => (sample[id] || [0, 0, 0])[2 - k])]);
    download(`hospital-cases-template-${w}.csv`, csv(rows) + '\n');
    toast('Template downloaded. Replace the example rows with your own figures.');
  });
  function addIso(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  async function pickCsv(file) {
    $('csvResult').replaceChildren();
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { $('csvResult').replaceChildren(el('p', { class: 'err' }, ico('warn'), 'Please choose a .csv file.')); return; }
    if (file.size > 400000) { $('csvResult').replaceChildren(el('p', { class: 'err' }, ico('warn'), 'That file is too large. Split it into files of up to 2,000 rows.')); return; }
    csvText = await file.text();
    const lines = csvText.split(/\r?\n/).filter(l => l.trim()).length - 1;
    $('csvName').textContent = file.name;
    $('csvMeta').textContent = `${Math.max(0, lines)} data row${lines === 1 ? '' : 's'} · ${(file.size / 1024).toFixed(1)} KB`;
    $('csvImport').disabled = lines < 1;
  }
  $('csvFile').addEventListener('change', e => pickCsv(e.target.files && e.target.files[0]));
  const cdrop = $('csvDrop');
  ['dragenter', 'dragover'].forEach(t => cdrop.addEventListener(t, e => { e.preventDefault(); cdrop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => cdrop.addEventListener(t, e => { e.preventDefault(); cdrop.classList.remove('over'); }));
  cdrop.addEventListener('drop', e => pickCsv(e.dataTransfer.files && e.dataTransfer.files[0]));
  function clearCsv() {
    csvText = null; $('csvFile').value = '';
    $('csvName').textContent = 'Choose a CSV file or drop it here';
    $('csvMeta').textContent = 'Columns: date, ward, then case counts per group';
    $('csvImport').disabled = true;
  }
  $('csvImport').addEventListener('click', () => withBusy($('csvImport'), 'Importing', async () => {
    const out = $('csvResult');
    try {
      const r = await api('POST', '/api/hospital/import', { body: { csv: csvText } });
      out.replaceChildren(el('div', { class: 'result' + (r.skipped ? ' held' : '') },
        el('div', { class: 'result-head' }, ico(r.imported ? 'check' : 'warn'), el('span', { text: r.imported ? `Imported ${r.imported} row${r.imported === 1 ? '' : 's'} (${r.cases} cases${r.from ? `, ${fmtIso(r.from)} to ${fmtIso(r.to)}` : ''}).` : 'Nothing was imported.' })),
        r.skipped ? el('ul', {}, [el('li', {}, el('span', { text: `${r.skipped} row${r.skipped === 1 ? ' was' : 's were'} skipped:` })), ...r.problems.map(p => el('li', {}, el('span', { text: p })))]) : null));
      if (r.imported) {
        toast(`Imported ${r.imported} rows.`);
        clearCsv();
        await loadHospRows();
        renderHospList($('hospList'), hospRows, getUser().role !== 'hospital');
        refresh().catch(() => {});
      }
    } catch (ex) { out.replaceChildren(el('p', { class: 'err' }, ico('warn'), ex.message)); }
  }));

  /* ---------------- Users ---------------- */
  async function loadUsers() {
    const body = $('usersBody');
    body.replaceChildren(...skRows(6));
    try {
      const { users } = await api('GET', '/api/users');
      const me = getUser();
      $('usersSub').textContent = `${users.length} accounts · ${Object.entries(users.reduce((m, u) => ((m[u.role] = (m[u.role] || 0) + 1), m), {})).map(([r, n]) => `${n} ${ROLE_LABEL[r].toLowerCase()}`).join(', ')}`;
      body.replaceChildren(...users.map(u => el('tr', {},
        el('td', {}, el('div', { class: 'user-cell' }, el('span', { class: 'avatar sm ' + u.role, text: initials(u.name) }), el('span', {}, el('b', { text: u.name }), el('small', { class: 'cell-sub', text: `@${u.username}${u.username === me.username ? ' · you' : ''}` })))),
        el('td', {}, el('span', { class: 'role-tag ' + u.role, text: ROLE_LABEL[u.role] })),
        el('td', { text: u.city ? CITIES[u.city].label : 'All cities' }),
        el('td', { text: u.ward ? `${u.ward} · ${(anyWard(u.ward) || { name: '' }).name}` : '–' }),
        el('td', { text: u.createdAt ? fmtTime(u.createdAt) : '–' }),
        el('td', { class: 'num' }, el('div', { class: 'row-actions' },
          el('button', { type: 'button', class: 'btn sm', onclick: () => resetPassword(u) }, ico('key'), 'Reset password'),
          u.username === me.username ? null : el('button', { type: 'button', class: 'btn sm icon danger-ghost', 'aria-label': `Delete ${u.username}`, title: 'Delete user', onclick: () => deleteUser(u) }, ico('trash')))))));
    } catch (ex) { body.replaceChildren(emptyRow(6, 'warn', ex.message)); }
  }
  async function resetPassword(u) {
    const ok = await modal({
      title: `Reset password for @${u.username}`, confirm: 'Set password',
      fields: [{ name: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters, with a letter and a number. Share it with the user securely.' }],
      onSubmit: v => api('POST', '/api/users/password', { body: { username: u.username, password: v.password } })
    });
    if (ok) toast(`Password updated for @${u.username}.`);
  }
  async function deleteUser(u) {
    const ok = await modal({
      title: 'Delete user', danger: true, confirm: 'Delete user',
      body: `@${u.username} (${u.name}) will be signed out at once and can no longer sign in. Data they submitted is kept.`,
      onSubmit: () => api('POST', '/api/users/delete', { body: { username: u.username } })
    });
    if (ok) { toast(`Deleted @${u.username}.`); loadUsers(); }
  }
  $('addUser').addEventListener('click', async () => {
    const wardOpts = [['', 'Not needed'], ...ALL_WARDS.map(w => [w.id, `${CITIES[w.city].label} · ${w.id} ${w.name}`])];
    const made = await modal({
      title: 'Add user', confirm: 'Create account',
      fields: [
        { name: 'name', label: 'Display name', hint: 'For example, the pharmacy, hospital or department name.' },
        { name: 'username', label: 'Username', hint: 'Lower-case letters, numbers, dot, dash or underscore.' },
        { name: 'role', label: 'Role', type: 'select', options: Object.entries(ROLE_LABEL).map(([k, v]) => [k, v]), value: 'chemist' },
        { name: 'city', label: 'City', type: 'select', options: [['', 'All cities'], ['nashik', 'Nashik'], ['mumbai', 'Mumbai']], hint: 'For government accounts. Chemist and hospital accounts take the city of their ward.' },
        { name: 'ward', label: 'Ward or division', type: 'select', options: wardOpts, hint: 'Required for chemist and hospital accounts.' },
        { name: 'password', label: 'Initial password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters, with a letter and a number.' }
      ],
      onSubmit: async v => (await api('POST', '/api/users', { body: { ...v, ward: v.ward || undefined, city: v.city || undefined } })).user
    });
    if (made) { toast(`Created @${made.username}.`); loadUsers(); }
  });

  /* ---------------- Audit ---------------- */
  let auditRows = null;
  async function loadAudit() {
    $('auditBody').replaceChildren(...skRows(4, 6));
    try { auditRows = (await api('GET', '/api/audit', { query: { limit: 300 } })).entries; } catch (ex) { $('auditBody').replaceChildren(emptyRow(4, 'warn', ex.message)); return; }
    renderAudit();
  }
  function renderAudit() {
    if (!auditRows) return;
    const f = $('auditFilter').value;
    const rows = auditRows.filter(r => !f || r.action.startsWith(f + '.'));
    if (!rows.length) { $('auditBody').replaceChildren(emptyRow(4, 'list', 'No activity recorded yet.')); return; }
    $('auditBody').replaceChildren(...rows.map(r => el('tr', {},
      el('td', {}, el('span', { text: fmtTime(r.at) }), el('small', { class: 'cell-sub', text: ago(r.at) })),
      el('td', {}, el('b', { text: r.actor === 'system' ? 'System' : `@${r.actor}` }), el('small', { class: 'cell-sub', text: r.role === 'system' ? 'Automated' : ROLE_LABEL[r.role] || r.role })),
      el('td', {}, el('span', { class: 'evt ' + (ACTION_TONE[r.action] || ''), text: ACTION_LABEL[r.action] || r.action })),
      el('td', { class: 'wrap', text: r.detail || '' }))));
  }
  $('auditFilter').addEventListener('change', renderAudit);
  $('auditRefresh').addEventListener('click', () => withBusy($('auditRefresh'), 'Refreshing', loadAudit));

  /* ---------------- Data records (super admin corrections) ---------------- */
  let dataTab = 'days';
  // Step 1: make the risk explicit and get a deliberate confirmation.
  async function confirmRisk() {
    return modal({
      title: 'Edit recorded data?', danger: true, confirm: 'I understand, continue',
      body: 'These figures have already been used to raise alerts, measure lead times and build the alert history. Changing them recalculates all of that, cannot withdraw alerts that were already sent, and can make past reports disagree with what officers saw at the time. Your name, the old and new values and your reason are kept in the audit log.',
      fields: [{ name: 'word', label: 'Type EDIT to continue', hint: 'Only correct genuine errors, such as a mistyped count or a late batch of bills.' }],
      onSubmit: v => { if (v.word.trim().toUpperCase() !== 'EDIT') throw new Error('Type EDIT to confirm you want to change recorded data.'); return true; }
    });
  }
  const reasonField = { name: 'reason', label: 'Reason for the change', hint: 'At least 8 characters. Shown in the audit log.' };

  async function editDayRow(r) {
    if (!(await confirmRisk())) return;
    const S = getState();
    const done = await modal({
      title: `Correct ${r.ward} · ${fmtIso(r.date)}`, confirm: 'Save correction', danger: true,
      fields: [
        { name: 'total', label: 'Total bills', type: 'number', value: String(r.total) },
        ...S.syndromes.map(s => ({ name: s.id, label: s.label, type: 'number', value: String(r.counts[s.id]) })),
        reasonField
      ],
      onSubmit: async v => {
        const values = {};
        for (const k of ['total', ...S.syndromes.map(s => s.id)]) values[k] = Number(v[k]);
        return api('POST', '/api/data/day', { body: { ward: r.ward, day: r.day, values, confirm: true, reason: v.reason } });
      }
    });
    if (done) { toast(`Corrected ${done.changes.length} value${done.changes.length === 1 ? '' : 's'} for ${r.ward}.`); loadData(); refresh().catch(() => {}); }
  }

  async function editHospRow(r) {
    if (!(await confirmRisk())) return;
    const done = await modal({
      title: `Correct hospital entry · ${fmtIso(r.date)}`, confirm: 'Save correction', danger: true,
      body: `${synLabel(r.syndrome)} in ${r.ward}, reported by @${r.by}.`,
      fields: [{ name: 'cases', label: 'Cases', type: 'number', value: String(r.cases) }, reasonField],
      onSubmit: v => api('POST', '/api/data/hospital', { body: { ward: r.ward, day: r.day, syndrome: r.syndrome, by: r.by, cases: Number(v.cases), confirm: true, reason: v.reason } })
    });
    if (done) { toast('Hospital entry corrected.'); loadData(); refresh().catch(() => {}); }
  }

  const editBtn = fn => el('button', { type: 'button', class: 'btn sm danger-ghost', onclick: fn }, ico('lock'), 'Edit');

  async function loadData() {
    const S = getState();
    if (!S) return;
    const sel = $('dataWard');
    if (!sel.childElementCount) sel.replaceChildren(...S.wards.map(w => el('option', { value: w.id, text: `${w.id} · ${w.name}` })));
    sel.hidden = dataTab !== 'days';
    $('dataTabs').querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === dataTab)));
    $('dataSub').textContent = `${S.workspace.kind === 'live' ? 'Live data' : 'Simulation'} · ${S.workspace.cityLabel}`;
    const body = $('dataBody');
    if (dataTab === 'days') {
      $('dataHead').replaceChildren(el('tr', {}, el('th', { text: 'Date' }), el('th', { class: 'num', text: 'Total bills' }), S.syndromes.map(s => el('th', { class: 'num', text: s.short })), el('th', { class: 'num', text: '' })));
      body.replaceChildren(...skRows(S.syndromes.length + 3, 5));
      try {
        const { rows } = await api('GET', '/api/data/days', { query: { ward: sel.value, days: 21 } });
        body.replaceChildren(...rows.map(r => el('tr', {},
          el('td', {}, el('b', { text: fmtDate(r.day, { weekday: 'short', day: 'numeric', month: 'short' }) })),
          el('td', { class: 'num', text: r.total }),
          S.syndromes.map(s => el('td', { class: 'num', text: r.counts[s.id] })),
          el('td', { class: 'num' }, editBtn(() => editDayRow(r))))));
      } catch (ex) { body.replaceChildren(emptyRow(S.syndromes.length + 3, 'warn', ex.message)); }
    } else {
      $('dataHead').replaceChildren(el('tr', {}, ['Date', 'Ward', 'Reported by', 'Symptom group'].map(t => el('th', { text: t })), el('th', { class: 'num', text: 'Cases' }), el('th', { class: 'num', text: '' })));
      body.replaceChildren(...skRows(6, 5));
      try {
        const { reports } = await api('GET', '/api/hospital');
        body.replaceChildren(...(reports.length ? reports.map(r => el('tr', {},
          el('td', {}, el('b', { text: fmtIso(r.date) })), el('td', { text: r.ward }), el('td', { text: `@${r.by}` }),
          el('td', { text: synLabel(r.syndrome) }), el('td', { class: 'num', text: r.cases }),
          el('td', { class: 'num' }, editBtn(() => editHospRow(r))))) : [emptyRow(6, 'hospital', 'No hospital entries submitted through the app yet in this workspace.')]));
      } catch (ex) { body.replaceChildren(emptyRow(6, 'warn', ex.message)); }
    }
  }
  $('dataTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; dataTab = b.dataset.tab; loadData(); });
  $('dataWard').addEventListener('change', loadData);

  /* ---------------- routing hooks ---------------- */
  addEventListener('view:shown', async ({ detail: v }) => {
    if (v === 'history') { renderHistory(); await loadHospRows(); renderHistory(); }
    if (v === 'hospital') loadHospital();
    if (v === 'users') loadUsers();
    if (v === 'audit') loadAudit();
    if (v === 'data') loadData();
  });
  addEventListener('state:changed', () => {
    if (!$('histTable').closest('.view').hidden) renderHistory();
    if (!$('hospForm').closest('.view').hidden) fillDays();
  });
  // Called when the user switches workspace: everything below depends on the city and data set.
  function reset() {
    hospReady = false; hospRows = null; auditRows = null;
    $('dataWard').replaceChildren(); $('dataBody').replaceChildren();
    clearCsv(); $('csvResult').replaceChildren();
    $('hospList').replaceChildren(); $('histHosp').replaceChildren(); $('histBody').replaceChildren(); $('timeline').replaceChildren();
    $('histQ').value = ''; $('histStatus').value = ''; $('histStage').value = '';
  }
  return { renderHistory, reset };
}
