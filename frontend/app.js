import { init, api, setToken, hasToken, getWorkspace, setWorkspace } from './api.js';
import * as apiModule from './api.js';
import { drawSampleBill, sampleText } from './sample-bill.js';
import { compareResponse, IMPACT_DEFAULTS } from './core/impact.js';
import { can, DEMO_USERS } from './core/auth.js';
import { $, el, ico, toast, withBusy, initials, modal } from './ui.js';
import { initPages } from './pages.js';
const LEVEL_NAME = { normal: 'Normal', watch: 'Watch', alert: 'Alert', high: 'High alert' };
const RANK = { normal: 0, watch: 1, alert: 2, high: 3 };
const WINDOW = 3, BASELINE = 14;

let S = null;
let sel = { ward: 'M/E', syndrome: 'gastro' };
let filter = 'top';
let follow = true;
let playing = false, busy = false;
let photoData = null;
let sampleFor = null;
const adviceCache = new Map();
let health = { ocr: false, ai: false, notify: false };
let ME = null;
let WS = [];
const DEFAULT_SEL = { mumbai: { ward: 'M/E', syndrome: 'gastro' }, nashik: { ward: 'PV', syndrome: 'dengue' } };
const isLive = () => !!(S && S.workspace && S.workspace.kind === 'live');
const canDo = perm => can(ME, perm);
let myBills = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtNum = n => new Intl.NumberFormat('en-IN').format(n);
function dateOf(day) {
  const d = new Date(S.startDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + day);
  return d;
}
const fmtDate = (day, opts = { day: 'numeric', month: 'short' }) => dateOf(day).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
const fmtIso = iso => iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
const synLabel = id => (S.syndromes.find(s => s.id === id) || { label: id }).label;
const synShort = id => (S.syndromes.find(s => s.id === id) || { short: id }).short;
const ward = id => S.wards.find(w => w.id === id);

/* ---------- views ---------- */
const VIEWS = {
  overview: ['Overview', 'dashboard'], history: ['Alert history', 'dashboard'],
  report: ['Chemist portal', 'bills'], hospital: ['Hospital reports', 'hospital'],
  users: ['Users & access', 'users'], audit: ['Audit log', 'audit'], data: ['Data records', 'edit'],
  evidence: ['Evaluation', null], method: ['How it works', null]
};
const HOME = { admin: 'overview', gov: 'overview', chemist: 'report', hospital: 'hospital' };
let currentView = null;
function showView() {
  if (!ME) return;
  const m = /^#\/(\w+)/.exec(location.hash);
  let v = m && VIEWS[m[1]] ? m[1] : HOME[ME.role];
  if (VIEWS[v][1] && !canDo(VIEWS[v][1])) v = HOME[ME.role];
  if (location.hash !== '#/' + v) history.replaceState(null, '', '#/' + v);
  currentView = v;
  document.querySelectorAll('.view').forEach(s => { s.hidden = s.dataset.view !== v; });
  document.querySelectorAll('[data-nav]').forEach(a => { if (a.dataset.nav === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('viewTitle').textContent = VIEWS[v][0];
  $('heroRow').hidden = !['overview', 'report', 'hospital'].includes(v);
  $('replayCard').hidden = v !== 'overview';
  $('heroRow').classList.toggle('solo', v !== 'overview');
  document.title = `${VIEWS[v][0]} · Aushadh Radar`;
  if (v === 'overview' && S && !S.slim) requestAnimationFrame(renderDetailChartOnly);
  dispatchEvent(new CustomEvent('view:shown', { detail: v }));
}
addEventListener('hashchange', () => { showView(); scrollTo({ top: 0 }); });

function setText(id, text) {
  const n = $(id);
  if (n.textContent === String(text)) return;
  n.textContent = text;
  n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump');
}

function renderStatus(online, onAws) {
  const rows = [
    ['API', online ? (onAws ? 'AWS Lambda' : 'Local server') : 'In browser', online],
    ['Textract OCR', health.ocr ? 'On' : 'Off', health.ocr],
    ['Bedrock · Claude', health.ai ? 'On' : 'Off', health.ai],
    ['SNS alerts', health.notify ? 'On' : 'Off', health.notify]
  ];
  $('services').replaceChildren(...rows.map(([k, v, on]) => el('li', {}, el('span', { class: 'dot' + (on ? ' on' : online ? '' : ' warn') }), k, el('small', { text: v }))));
  if (!online) $('services').append(el('li', { class: 'side-note', text: 'Offline demo: the full pipeline runs in your browser.' }));
}

// City, data kind and role decide the labels, the banner and what is safe to show.
function renderWorkspaceChrome() {
  const w = S.workspace;
  if (!w) return;
  const live = w.kind === 'live';
  document.body.dataset.ws = w.kind;
  $('crumbRoot').textContent = `${w.cityLabel} · ${S.wards.length} ${w.body} ${w.units}`;
  $('kWardsName').textContent = `${w.units[0].toUpperCase()}${w.units.slice(1)} monitored`;
  $('kWardsSub').textContent = `${w.body} administrative ${w.units}`;
  $('revealBox').hidden = live;
  document.querySelector('.foot span:last-child').textContent = live
    ? `Live workspace · ${w.cityLabel}. Counts are aggregates; no patient details are stored.`
    : `Simulated ${w.cityLabel} season. Nothing in this workspace is real data.`;

  const b = $('wsBanner');
  const role = ME ? ME.role : '';
  let tone, icon, title, text;
  if (live) {
    tone = 'live'; icon = 'pulse'; title = `Live data · ${w.cityLabel}`;
    text = role === 'chemist' ? 'Bills you report here count towards live surveillance for your ward.'
      : role === 'hospital' ? 'Case counts you submit here confirm or rule out chemist alerts for your ward.'
      : `Chemist bills and partner-hospital reports across ${S.wards.length} ${w.units}, refreshed as reports arrive.`;
  } else if (role === 'chemist' || role === 'hospital') {
    tone = 'sim'; icon = 'layers'; title = 'Practice mode';
    text = `You are in the simulated ${w.cityLabel} season. Submissions here are for practice and never reach the live record.`;
  } else {
    tone = 'sim'; icon = 'layers'; title = `Simulation · ${w.cityLabel}`;
    text = 'A replayed monsoon season with hidden outbreaks. The detector is never told where they are.';
  }
  b.className = `ws-banner ${tone}`;
  b.replaceChildren(ico(icon), el('div', {}, el('b', { text: title }), el('span', { text })),
    WS.length > 1 ? el('button', { type: 'button', class: 'btn sm', onclick: e => { e.stopPropagation(); toggleWs(true); } }, 'Switch workspace') : null);
  b.hidden = live;
}

// Friendly greeting card at the top of the main pages.
function renderHero() {
  if (!S || !ME || !S.workspace) return;
  const w = S.workspace, live = w.kind === 'live';
  const hour = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()));
  $('heroHello').textContent = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${ME.name}`;
  $('heroDate').replaceChildren(ico(live ? 'pulse' : 'layers'), live
    ? new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })
    : `Simulated season · ${fmtDate(S.day, { day: 'numeric', month: 'long' })}`);
  const acts = [];
  let line;
  const wardLabel = id => (ward(id) || { name: id }).name;
  if (canDo('dashboard') && !S.slim) {
    const active = S.events.filter(e => e.active);
    if (active.length) {
      const top = active[0];
      const ratio = top.peakRatio != null ? `, ${top.peakRatio}× the usual level` : '';
      line = `${active.length} active alert${active.length === 1 ? '' : 's'} in ${w.cityLabel}. Leading: ${synLabel(top.syndrome).toLowerCase()} in ${wardLabel(top.ward)}${ratio}.`;
      acts.push(el('button', { type: 'button', class: 'btn hero-btn', onclick: () => { follow = false; sel = { ward: top.ward, syndrome: top.syndrome }; location.hash = '#/overview'; render(); $('detailTitle').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, `Open ${wardLabel(top.ward)}`, ico('chev')));
    } else line = `All ${S.wards.length} ${w.units} in ${w.cityLabel} are within their normal range. Nice and quiet.`;
    acts.push(el('a', { class: 'btn hero-ghost', href: '#/history' }, 'Alert history'));
  } else if (ME.role === 'chemist') {
    line = `Reporting for ${wardLabel(ME.ward)}, ${w.cityLabel}. Every bill you share helps your neighbourhood stay a step ahead.`;
    acts.push(el('button', { type: 'button', class: 'btn hero-btn', onclick: () => { location.hash = '#/report'; $('text').focus(); } }, 'Report a bill', ico('chev')));
  } else if (ME.role === 'hospital') {
    line = `Reporting for ${wardLabel(ME.ward)}, ${w.cityLabel}. Your daily counts confirm what local chemists are seeing.`;
    acts.push(el('button', { type: 'button', class: 'btn hero-btn', onclick: () => { location.hash = '#/hospital'; const f = document.querySelector('#caseGrid input'); if (f) f.focus(); } }, 'Enter today’s cases', ico('chev')));
  } else line = `Welcome to ${w.cityLabel}.`;
  $('heroLine').textContent = line;
  $('heroActions').replaceChildren(...acts);
}

let lastSync = null;
function render() {
  if (!S) return;
  const online = apiModule.mode === 'online';
  const onAws = online && health.mode === 'aws';
  const mode = $('mode');
  mode.dataset.state = onAws ? 'aws' : online ? 'local' : 'offline';
  mode.querySelector('span').textContent = onAws ? 'Live on AWS' : online ? 'Local server' : 'Offline demo';
  renderStatus(online, onAws);
  renderWorkspaceChrome();
  renderHero();
  renderFeed();
  if (S.slim) return;
  const live = isLive();
  $('simControls').hidden = live || !canDo('sim');
  $('simNote').hidden = !live && canDo('sim');
  $('simNote').replaceChildren(ico(live ? 'pulse' : 'lock'), live ? 'Live · refreshes as reports arrive' : 'Replay run by the administrator');
  $('simNote').classList.toggle('live', live);
  $('dayRange').disabled = live || !canDo('sim');
  $('dayRange').closest('.slider').classList.toggle('static', live);
  $('dateText').textContent = fmtDate(S.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('dayLabel').textContent = live
    ? `Reporting date · data from ${fmtDate(0, { day: 'numeric', month: 'short' })}`
    : `Day ${S.day + 1} of ${S.maxDay + 1} · Monsoon 2026 replay`;
  const range = $('dayRange');
  range.min = S.firstDay; range.max = S.maxDay; range.value = S.day;
  range.style.setProperty('--pct', `${((S.day - S.firstDay) / Math.max(1, S.maxDay - S.firstDay)) * 100}%`);
  $('rangeLabel').textContent = `${fmtDate(S.firstDay)} – ${fmtDate(S.maxDay)}`;
  if (lastSync) $('lastSync').textContent = `Synced ${lastSync.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  $('next').disabled = busy || S.day >= S.maxDay;
  $('reset').disabled = busy;
  $('play').disabled = S.day >= S.maxDay && !playing;
  $('play').querySelector('span').textContent = playing ? 'Pause' : S.day >= S.maxDay ? 'Season ended' : 'Play season';
  $('play').querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');

  document.querySelector('.kpi-lead .kpi-sub').textContent = live ? 'ahead of partner-hospital reports' : 'ahead of simulated hospital reports';
  setText('kLead', S.stats.avgLeadDays == null ? '–' : `${S.stats.avgLeadDays} days`);
  setText('kActive', S.stats.activeAlerts);
  setText('kBills', fmtNum(S.stats.billsAnalysed));
  setText('kWards', S.stats.wardsMonitored);
  const nav = $('navAlerts');
  nav.hidden = !S.stats.activeAlerts;
  nav.textContent = S.stats.activeAlerts;

  renderChips(); renderMap(); renderAlerts(); renderDetail();
  dispatchEvent(new CustomEvent('state:changed'));
}

function renderChips() {
  const box = $('chips');
  if (box.childElementCount) {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.f === filter));
    return;
  }
  const opts = [['top', 'Strongest signal'], ...S.syndromes.map(s => [s.id, s.short])];
  for (const [f, label] of opts) {
    box.append(el('button', { class: 'chip', type: 'button', 'data-f': f, 'aria-pressed': String(f === filter), onclick: () => { filter = f; if (f !== 'top') { sel.syndrome = f; follow = false; } render(); } }, label));
  }
}

function tileInfo(w) {
  if (filter === 'top') return w.top.level === 'normal' ? { level: 'normal' } : { level: w.top.level, syndrome: w.top.syndrome, ratio: w.top.ratio };
  const s = w.scores[filter];
  return { level: s.level, syndrome: filter, ratio: s.ratio };
}

function renderMap() {
  const map = $('map');
  map.dataset.city = S.workspace.city;
  map.querySelectorAll('.tile, .sk-tile').forEach(t => t.remove());
  for (const w of S.wards) {
    const info = tileInfo(w);
    const lv = info.level === 'normal' ? '' : `${LEVEL_NAME[info.level]} · ${synShort(info.syndrome)}${info.ratio == null ? '' : ` ×${info.ratio}`}`;
    const t = el('button', {
      type: 'button', class: `tile ${info.level}${w.id === sel.ward ? ' sel' : ''}${info.level === 'high' ? ' pulse' : ''}`,
      style: `grid-column:${w.col + 1};grid-row:${w.row + 1}`,
      'aria-label': `Ward ${w.id}, ${w.name}: ${LEVEL_NAME[info.level]}${info.syndrome ? ', ' + synLabel(info.syndrome) : ''}`,
      onclick: () => {
        follow = false;
        sel = { ward: w.id, syndrome: info.syndrome || (filter !== 'top' ? filter : bestSyndrome(w)) };
        render();
        $('detailTitle').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
      }
    }, el('span', { class: 'code', text: w.id }), el('span', { class: 'nm', text: w.name }), el('span', { class: 'lv', text: lv }));
    map.append(t);
  }
}

function bestSyndrome(w) {
  let best = S.syndromes[0].id, z = -Infinity;
  for (const s of S.syndromes) if (w.scores[s.id].z > z) { z = w.scores[s.id].z; best = s.id; }
  return best;
}

function renderAlerts() {
  const box = $('alerts');
  box.replaceChildren();
  const active = S.events.filter(e => e.active);
  const past = S.events.filter(e => !e.active);
  const watches = S.wards.filter(w => w.top.level === 'watch');
  $('alertsSub').textContent = `${active.length} active · ${past.length} ended · ${watches.length} on watch`;
  if (!S.events.length) {
    box.append(el('div', { class: 'empty' }, ico('shield'), el('b', { text: 'All wards within normal range' }), el('span', { text: 'Press Play season to replay the monsoon day by day.' })));
  }
  for (const e of [...active, ...past].slice(0, 8)) {
    const w = ward(e.ward);
    const strong = RANK[e.levelNow] >= RANK.alert;
    const level = e.active ? (strong ? e.levelNow : 'watch') : 'normal';
    const pillText = !e.active ? 'Ended' : strong ? LEVEL_NAME[level] : 'Easing';
    const hosp = e.official != null
      ? el('span', { class: 'lead-tag', text: `Hospital reports flagged it ${fmtIso(e.officialDate)}: ${e.lead} day${e.lead === 1 ? '' : 's'} later` })
      : el('span', { text: 'Hospital reports: not flagged yet' });
    const ratio = e.active ? w.scores[e.syndrome].ratio : e.peakRatio;
    const ratioText = ratio == null ? 'hidden' : `×${ratio}`;
    box.append(el('button', {
      type: 'button', class: 'alert-row' + (sel.ward === e.ward && sel.syndrome === e.syndrome ? ' sel' : ''),
      onclick: () => { follow = false; sel = { ward: e.ward, syndrome: e.syndrome }; render(); }
    },
      el('span', { class: `pill ${level}`, text: pillText }),
      el('span', {}, el('b', { text: `${synLabel(e.syndrome)} · ${e.ward} ${w.name}` }), el('small', { text: `${e.stage === 'signal' ? 'Early signal, not yet confirmed' : e.confirmedBy === 'prescriptions' ? 'Confirmed by prescription sales' : 'Confirmed by hospital reports'}: radar alert ${fmtIso(e.onsetDate)}. ` }, hosp)),
      el('span', { class: 'ratio', text: ratioText })
    ));
  }
  if (watches.length) {
    box.append(el('p', { class: 'watch-note', text: 'On watch: ' + watches.map(w => `${w.id} ${synShort(w.top.syndrome)}`).join(', ') }));
  }
}

function renderDetail() {
  const w = ward(sel.ward);
  if (!w) return;
  const synSel = $('synSelect');
  if (!synSel.childElementCount) {
    for (const s of S.syndromes) synSel.append(el('option', { value: s.id, text: s.label }));
    synSel.addEventListener('change', () => { follow = false; sel.syndrome = synSel.value; render(); });
  }
  synSel.value = sel.syndrome;
  const title = $('detailTitle');
  title.replaceChildren(document.createTextNode(w.id + ' '), el('span', { text: w.name }));
  const sc = w.scores[sel.syndrome];
  const ev = S.events.find(e => e.ward === sel.ward && e.syndrome === sel.syndrome && e.active)
    || S.events.find(e => e.ward === sel.ward && e.syndrome === sel.syndrome);
  $('detailSub').textContent = `${synLabel(sel.syndrome)}: ${LEVEL_NAME[sc.level].toLowerCase()}. ` +
    (ev ? `Radar alert on ${fmtIso(ev.onsetDate)}` + (ev.official != null ? `, hospital reports flagged it ${ev.lead} days later.` : ', not yet visible in hospital reports.') : 'No alert for this group in this ward.');
  drawChart(ev);
  renderFeedback(ev);
  const pv = S.privacy;
  const hiddenHere = S.counts[sel.ward][sel.syndrome].some(v => v === null);
  $('privacyNote').textContent = hiddenHere ? `Days with fewer than ${pv.minCell} bills sit in the shaded band as hollow points, so small counts stay private. The detector still uses the exact figures.` : '';
  $('legendHidden').hidden = !hiddenHere;
  const facts = $('facts');
  facts.replaceChildren(
    el('div', {}, el('b', { text: sc.recent == null ? `under ${S.privacy.minCell}` : `${sc.recent}` }), 'bills in last 3 days'),
    el('div', {}, el('b', { text: `about ${sc.expected}` }), 'expected normally'),
    el('div', {}, el('b', { text: sc.ratio == null ? 'hidden' : `×${sc.ratio}` }), 'compared with normal'),
    el('div', {}, el('b', { text: sc.shareRatio == null ? 'hidden' : `×${sc.shareRatio}` }), 'share of all bills')
  );
  renderExplain(ev);
  renderImpact(sc, ev);
  renderAdvisory(sc, ev);
  renderTabs();
}

let activeTab = 'explainBox';
function renderTabs() {
  const bar = $('detailTabs');
  const btns = [...bar.querySelectorAll('[data-tab]')];
  const avail = btns.filter(b => !$(b.dataset.tab).hidden).map(b => b.dataset.tab);
  bar.hidden = !avail.length;
  if (!avail.includes(activeTab)) activeTab = avail[0];
  for (const b of btns) {
    const id = b.dataset.tab;
    b.classList.toggle('off', !avail.includes(id));
    b.setAttribute('aria-selected', String(id === activeTab));
    $(id).classList.toggle('tab-off', id !== activeTab);
  }
}
$('detailTabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  activeTab = b.dataset.tab;
  renderTabs();
});

async function renderAdvisory(sc, ev) {
  const box = $('advisoryBox');
  const relevant = RANK[sc.level] >= RANK.alert || (ev && ev.active);
  if (!relevant) { box.hidden = true; return; }
  box.hidden = false;
  const key = `${sel.ward}|${sel.syndrome}|${S.day}`;
  const target = $('advisory');
  const src = $('advSource');
  const show = a => {
    target.textContent = a.text;
    src.className = 'badge' + (a.source === 'ai' ? ' ai' : '');
    src.textContent = a.source === 'ai' ? 'Claude on Amazon Bedrock' : 'Standard protocol';
    src.hidden = false;
  };
  if (adviceCache.has(key)) { show(adviceCache.get(key)); return; }
  if (!target.querySelector('.sk')) target.replaceChildren(...['92%', '78%', '85%', '60%'].map(w => el('span', { class: 'sk sk-line', style: `width:${w}` })));
  src.hidden = true;
  try {
    const a = await api('GET', '/api/advice', { query: { ward: sel.ward, syndrome: sel.syndrome, day: S.day } });
    adviceCache.set(key, a);
    if (key === `${sel.ward}|${sel.syndrome}|${S.day}`) show(a);
  } catch (err) {
    target.textContent = 'Advisory unavailable: ' + err.message;
  }
}

// Normal range for day t from the 14 days ending 3 days earlier. Hidden small counts are treated as
// half the privacy threshold here, only to draw the band; exact values never leave the server.
function baselineBand(xs, t, hiddenAs) {
  const b0 = t - WINDOW - BASELINE + 1, b1 = t - WINDOW;
  if (b0 < 0) return null;
  const v = d => (xs[d] === null ? hiddenAs : xs[d]);
  let s = 0; for (let d = b0; d <= b1; d++) s += v(d);
  const mu = s / BASELINE;
  let q = 0; for (let d = b0; d <= b1; d++) q += (v(d) - mu) ** 2;
  const sd = Math.max(Math.sqrt(q / (BASELINE - 1)), Math.sqrt(Math.max(mu, 1)));
  return [Math.max(0, mu - 2 * sd), mu + 2 * sd];
}

const probe = document.createElement('span');
probe.style.display = 'none';
document.body.append(probe);
function resolveColor(name) { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; }

// Monotone cubic segments (Fritsch–Carlson): smooth, never overshoots the data.
function monotoneSegments(pts) {
  const n = pts.length;
  if (n < 2) return [];
  const dx = [], sl = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; sl[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); }
  const t = new Array(n);
  t[0] = sl[0]; t[n - 1] = sl[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (sl[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / sl[i], b = t[i + 1] / sl[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * sl[i]; t[i + 1] = k * b * sl[i]; }
  }
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
    out.push({ i, d: `M${x0.toFixed(1)},${y0.toFixed(1)} C${(x0 + h).toFixed(1)},${(y0 + t[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - t[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`, c: `C${(x0 + h).toFixed(1)},${(y0 + t[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - t[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}` });
  }
  return out;
}
const smoothPath = pts => (pts.length ? `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}` + monotoneSegments(pts).map(g => g.c).join('') : '');

function niceStep(max, target = 4) {
  const raw = max / target, p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

// Small label with a rounded background, kept inside the plot.
function pill(x, y, text, fg, bg, W, align = 'start') {
  const w = text.length * 6.4 + 14, h = 19;
  let x0 = align === 'middle' ? x - w / 2 : align === 'end' ? x - w : x;
  x0 = Math.max(2, Math.min(W - w - 2, x0));
  return `<g class="pill-label"><rect x="${x0.toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="9.5" fill="${bg}"/><text x="${(x0 + w / 2).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" style="fill:${fg};font-weight:700;stroke:none">${text}</text></g>`;
}

let chartGeom = null;
function drawChart(ev, hoverX) {
  const svg = $('chart');
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  $('figSk')?.remove();
  const xs = S.counts[sel.ward][sel.syndrome], hs = S.hospital[sel.ward][sel.syndrome];
  const n = xs.length;
  const minCell = (S.privacy && S.privacy.minCell) || 5;
  const hiddenY = minCell / 2;
  const anyHidden = xs.some(v => v === null);
  const m = { l: 38, r: 18, t: ev ? 40 : 14, b: 28 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;

  const bands = [];
  const freezeAt = ev ? ev.onset : Infinity;
  for (let d = 0; d < n; d++) bands.push(d > freezeAt && bands[freezeAt] ? bands[freezeAt] : baselineBand(xs, d, hiddenY));
  let max = anyHidden ? minCell : 4;
  for (let d = 0; d < n; d++) { max = Math.max(max, xs[d] ?? 0, hs[d] || 0); if (bands[d]) max = Math.max(max, bands[d][1]); }
  const step = niceStep(max * 1.08);
  const yMax = Math.ceil((max * 1.08) / step) * step;
  const span = Math.max(n - 1, 7);
  const X = d => m.l + (d / span) * pw;
  const Y = v => m.t + ph - (v / yMax) * ph;
  const c = resolveColor;
  const brand = c('--brand'), chart = c('--chart'), hosp = c('--hosp'), high = c('--high'), line = c('--line'), panel = c('--panel'), muted = c('--muted');
  let s = `<defs><linearGradient id="gArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${chart}" stop-opacity=".22"/><stop offset="1" stop-color="${chart}" stop-opacity="0"/></linearGradient>
    <pattern id="gHide" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="${muted}" stroke-opacity=".18" stroke-width="2"/></pattern>
    <clipPath id="gClip"><rect x="${m.l}" y="${m.t - 2}" width="${pw}" height="${ph + 4}"/></clipPath></defs>`;

  // grid and axes
  for (let v = 0; v <= yMax + 1e-9; v += step) {
    s += `<line x1="${m.l}" x2="${m.l + pw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="${line}" ${v ? 'stroke-dasharray="3 4"' : ''}/>`;
    s += `<text x="${m.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${+v.toFixed(1)}</text>`;
  }
  const pxPerDay = pw / span;
  const every = [1, 2, 7, 14, 28].find(k => k * pxPerDay >= 64) || 28;
  for (let d = 0; d <= span; d += every) {
    const x = X(d);
    if (x > m.l + pw - 24 && d !== span) continue;
    s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${m.t + ph}" y2="${m.t + ph + 4}" stroke="${line}"/>`;
    s += `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="${d === 0 ? 'start' : x > m.l + pw - 30 ? 'end' : 'middle'}">${fmtDate(d)}</text>`;
  }

  // privacy band: days with fewer than minCell bills are shown inside it, not as exact counts
  if (anyHidden) {
    s += `<rect x="${m.l}" y="${Y(minCell).toFixed(1)}" width="${pw}" height="${(Y(0) - Y(minCell)).toFixed(1)}" fill="url(#gHide)"/>`;
    s += `<text x="${m.l + 6}" y="${(Y(minCell) + 12).toFixed(1)}" style="font-size:10.5px">under ${minCell} · hidden</text>`;
  }

  // normal range band
  const top = [], bot = [];
  for (let d = 0; d < n; d++) if (bands[d]) { top.push([X(d), Y(bands[d][1])]); bot.push([X(d), Y(bands[d][0])]); }
  if (top.length > 1) {
    const upper = smoothPath(top), lower = smoothPath(bot.reverse());
    s += `<path d="${upper} L${lower.slice(1)} Z" fill="${brand}" fill-opacity=".1" stroke="none" clip-path="url(#gClip)"/>`;
  }

  // annotations
  if (ev) {
    const xa = X(ev.onset), row1 = m.t - 26, row2 = m.t - 8;
    s += `<line x1="${xa.toFixed(1)}" x2="${xa.toFixed(1)}" y1="${m.t - 2}" y2="${m.t + ph}" stroke="${high}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    s += pill(xa, row2, `Radar alert · ${fmtDate(ev.onset)}`, '#fff', high, W, xa > m.l + pw * 0.65 ? 'end' : 'start');
    if (ev.official != null && ev.official <= S.day) {
      const xh = X(ev.official);
      s += `<line x1="${xh.toFixed(1)}" x2="${xh.toFixed(1)}" y1="${m.t + 12}" y2="${m.t + ph}" stroke="${hosp}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      s += pill(xh, m.t + 12, isLive() ? 'Hospitals flag it' : 'Simulated hospitals', '#fff', hosp, W, xh > m.l + pw * 0.65 ? 'end' : 'start');
      s += `<path d="M${xa.toFixed(1)},${row1} H${xh.toFixed(1)}" stroke="${brand}" stroke-width="2"/><path d="M${xa.toFixed(1)},${row1 - 4} v8 M${xh.toFixed(1)},${row1 - 4} v8" stroke="${brand}" stroke-width="2"/>`;
      s += pill((xa + xh) / 2, row1, `${ev.lead} day${ev.lead === 1 ? '' : 's'} earlier`, '#fff', brand, W, 'middle');
    }
  }

  // hospital series: smooth dashed line
  s += `<path d="${smoothPath(hs.slice(0, n).map((v, d) => [X(d), Y(v || 0)]))}" fill="none" stroke="${hosp}" stroke-width="1.8" stroke-dasharray="5 4" stroke-linecap="round" clip-path="url(#gClip)"/>`;

  // chemist series: hidden days sit in the privacy band; segments touching them are dotted
  const pts = xs.map((v, d) => [X(d), Y(v === null ? hiddenY : v)]);
  const segs = monotoneSegments(pts);
  if (pts.length > 1) s += `<path d="${smoothPath(pts)} L${X(n - 1).toFixed(1)},${Y(0).toFixed(1)} L${X(0).toFixed(1)},${Y(0).toFixed(1)} Z" fill="url(#gArea)" stroke="none" clip-path="url(#gClip)"/>`;
  let solid = '', dotted = '';
  for (const g of segs) (xs[g.i] === null || xs[g.i + 1] === null ? (dotted += g.d) : (solid += g.d));
  if (dotted) s += `<path d="${dotted}" fill="none" stroke="${chart}" stroke-opacity=".45" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round" clip-path="url(#gClip)"/>`;
  s += `<path d="${solid}" fill="none" stroke="${chart}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#gClip)"/>`;
  if (n === 1) s += `<circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="3" fill="${chart}"/>`;
  for (let d = 0; d < n; d++) if (xs[d] === null) s += `<circle cx="${pts[d][0].toFixed(1)}" cy="${pts[d][1].toFixed(1)}" r="2.2" fill="${panel}" stroke="${chart}" stroke-opacity=".55" stroke-width="1.2"/>`;

  // today
  const last = n - 1, ly = pts[last][1];
  s += `<circle cx="${X(last).toFixed(1)}" cy="${ly.toFixed(1)}" r="9" fill="${chart}" fill-opacity=".14"/><circle cx="${X(last).toFixed(1)}" cy="${ly.toFixed(1)}" r="4.5" fill="${chart}" stroke="${panel}" stroke-width="2"/>`;

  chartGeom = { X, Y, m, pw, n, xs, hs, bands, span };
  const tip = $('tip');
  if (hoverX != null) {
    const d = Math.max(0, Math.min(n - 1, Math.round((hoverX - m.l) / pxPerDay)));
    s += `<line x1="${X(d).toFixed(1)}" x2="${X(d).toFixed(1)}" y1="${m.t}" y2="${m.t + ph}" stroke="${muted}" stroke-opacity=".6"/>`;
    s += `<circle cx="${X(d).toFixed(1)}" cy="${Y(hs[d] || 0).toFixed(1)}" r="3.5" fill="${panel}" stroke="${hosp}" stroke-width="2"/>`;
    s += `<circle cx="${pts[d][0].toFixed(1)}" cy="${pts[d][1].toFixed(1)}" r="4.5" fill="${xs[d] === null ? panel : chart}" stroke="${chart}" stroke-width="2"/>`;
    tip.hidden = false;
    tip.replaceChildren(
      el('b', { text: fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }) }), el('br'),
      `Chemist bills: ${xs[d] === null ? `under ${minCell} (hidden)` : xs[d]}`, el('br'),
      `Hospital cases: ${hs[d] ?? 0}`,
      ...(bands[d] ? [el('br'), `Normal range: ${Math.round(bands[d][0])}–${Math.round(bands[d][1])}`] : [])
    );
    const tw = tip.offsetWidth;
    const right = X(d) + 14, left = X(d) - tw - 14;
    tip.style.left = (right + tw < W ? right : Math.max(0, left)) + 'px';
    tip.style.top = Math.max(0, Math.min(H - tip.offsetHeight - m.b, pts[d][1] - tip.offsetHeight / 2)) + 'px';
  } else tip.hidden = true;
  svg.innerHTML = s;
}

const chartEl = $('chart');
chartEl.addEventListener('pointermove', e => {
  if (!S) return;
  const ev = S.events.find(x => x.ward === sel.ward && x.syndrome === sel.syndrome && x.active) || S.events.find(x => x.ward === sel.ward && x.syndrome === sel.syndrome);
  drawChart(ev, e.clientX - chartEl.getBoundingClientRect().left);
});
chartEl.addEventListener('pointerleave', () => { $('tip').hidden = true; if (S) renderDetailChartOnly(); });
function renderFeedback(ev) {
  const bar = $('feedbackBar');
  if (!ev || !canDo('label')) { bar.hidden = true; return; }
  const key = `${ev.ward}|${ev.syndrome}|${ev.onset}`;
  const given = S.feedback && S.feedback.labels ? S.feedback.labels[key] : null;
  const scale = S.feedback && S.feedback.thresholdScale ? S.feedback.thresholdScale[ev.ward] : null;
  const send = verdict => async () => {
    try {
      applyState(await api('POST', '/api/labels', { body: { ward: ev.ward, syndrome: ev.syndrome, onset: ev.onset, verdict } }));
      toast(verdict === 'false' ? 'Marked as a false alarm. This ward will need a little more evidence before alerting.' : 'Marked as a real outbreak. Thank you.');
    } catch (err) { toast(err.message, 'error'); }
  };
  bar.hidden = false;
  bar.replaceChildren(...[
    el('span', { class: 'muted', text: 'Ward officer feedback:' }),
    el('button', { type: 'button', class: 'btn', 'aria-pressed': String(given === 'real'), onclick: send('real'), text: 'Real outbreak' }),
    el('button', { type: 'button', class: 'btn', 'aria-pressed': String(given === 'false'), onclick: send('false'), text: 'False alarm' }),
    scale ? el('span', { class: 'note', text: `Threshold for ward ${ev.ward} is now ×${scale} of the standard setting, learned from officer feedback.` }) : null
  ].filter(Boolean));
}

function renderDetailChartOnly() {
  const ev = S.events.find(x => x.ward === sel.ward && x.syndrome === sel.syndrome && x.active) || S.events.find(x => x.ward === sel.ward && x.syndrome === sel.syndrome);
  drawChart(ev);
}
new ResizeObserver(() => { if (S && !S.slim) renderDetailChartOnly(); }).observe($('fig'));

function renderFeed() {
  if (!ME || !canDo('bills')) return;
  const box = $('feed');
  const admin = ME.role === 'admin';
  const list = admin ? (S.recentBills || []) : myBills;
  $('feedTitle').textContent = admin ? 'Latest reports, all chemists' : 'Your recent reports';
  box.replaceChildren();
  if (!list.length) {
    box.append(el('div', { class: 'feed-empty' }, ico('bill'), el('span', { text: 'No bills reported yet. Submit one with the form, or use a sample bill.' })));
    return;
  }
  for (const b of list) {
    const groups = b.syndromes.length ? b.syndromes.map(synShort).join(', ') : 'Not tracked';
    box.append(el('div', { class: 'feed-row' },
      el('span', {}, el('b', { text: `Ward ${b.ward}` }), el('small', { text: `${b.held ? 'Held for verification · ' : ''}${b.medicines.length} medicine${b.medicines.length === 1 ? '' : 's'} · ${b.source === 'photo' ? 'photo' : 'typed'}` })),
      el('span', { class: 'gtag' + (b.syndromes.length ? '' : ' none'), text: groups })));
  }
}

function applyState(next, notified = []) {
  S = next;
  lastSync = new Date();
  if (S.slim) { render(); return; }
  if (follow) {
    const newest = notified.length ? notified[notified.length - 1] : null;
    if (newest) sel = { ward: newest.ward, syndrome: newest.syndrome };
    else {
      const act = S.events.find(e => e.active);
      if (act) sel = { ward: act.ward, syndrome: act.syndrome };
    }
  }
  for (const n of notified) toast(`Alert sent to ward team: ${synLabel(n.syndrome)} in ${n.ward} ${ward(n.ward).name}`, 'alert');
  render();
}

async function step() {
  const r = await api('POST', '/api/sim/advance');
  applyState(r.state, r.notified);
}

async function play() {
  if (playing) { playing = false; render(); return; }
  playing = true; follow = true; render();
  try {
    while (playing && S.day < S.maxDay) {
      await step();
      await sleep(1100);
    }
  } catch (err) { toast(err.message, 'error'); }
  playing = false; render();
}

async function guarded(fn) {
  if (busy) return;
  busy = true; render();
  try { await fn(); } catch (err) { toast(err.message, 'error'); }
  busy = false; render();
}

$('play').addEventListener('click', play);
$('next').addEventListener('click', () => { playing = false; guarded(step); });
$('reset').addEventListener('click', () => { playing = false; follow = true; adviceCache.clear(); guarded(async () => { applyState(await api('POST', '/api/sim/reset')); toast('Season restarted. Press Play season.'); }); });
$('dayRange').addEventListener('input', e => { $('rangeLabel').textContent = fmtDate(Number(e.target.value)); });
$('dayRange').addEventListener('change', e => { playing = false; guarded(async () => { const r = await api('POST', '/api/sim/day', { body: { day: Number(e.target.value) } }); applyState(r.state, r.notified); }); });

function fillWardSelect() {
  const s = $('ward');
  s.replaceChildren();
  const own = ME.role === 'chemist' ? ME.ward : null;
  for (const w of S.wards.slice().sort((a, b) => a.id.localeCompare(b.id))) if (!own || w.id === own) s.append(el('option', { value: w.id, text: `${w.id} · ${w.name}` }));
  s.value = own || sel.ward;
  s.disabled = !!own;
  $('wardNote').hidden = !own;
  $('asAvatar').textContent = initials(ME.name);
  $('asName').textContent = ME.name;
  $('asUser').textContent = `@${ME.username} · ${ME.roleLabel}`;
}

async function loadMyBills() {
  if (!ME || ME.role === 'admin' || !canDo('bills')) return;
  try { myBills = (await api('GET', '/api/bills/mine')).bills; } catch { myBills = []; }
  renderFeed();
}

async function downscale(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('That file could not be opened as an image.')); img.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

function setPhoto(dataUrl) {
  photoData = dataUrl;
  const p = $('preview');
  p.hidden = !dataUrl;
  if (dataUrl) p.src = dataUrl; else p.removeAttribute('src');
}

$('photo').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  if (!f) { setPhoto(null); return; }
  sampleFor = null;
  try { setPhoto(await downscale(f)); $('text').value = ''; } catch (err) { setPhoto(null); toast(err.message, 'error'); }
});

const WARD_SAMPLE = { 'M/E': 'gastro', 'K/E': 'dengue', 'P/N': 'lepto', PV: 'dengue', NR: 'gastro', CD: 'respiratory' };
$('sample').addEventListener('click', () => {
  const w = $('ward').value, syn = WARD_SAMPLE[w] || 'fever';
  if (apiModule.mode === 'online' && health.ocr) {
    sampleFor = syn;
    setPhoto(drawSampleBill(syn, w).toDataURL('image/jpeg', 0.9));
    $('photo').value = ''; $('text').value = '';
    toast('Sample bill photo added. Press Analyse and report.');
  } else {
    setPhoto(null);
    $('text').value = sampleText(syn);
  }
});


$('billForm').addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('billResult');
  const text = $('text').value.trim();
  if (!photoData && !text) { out.replaceChildren(el('p', { class: 'err' }, ico('warn'), 'Add a bill photo or type at least one medicine.')); return; }
  const btn = $('submit');
  btn.disabled = true;
  btn.replaceChildren(el('span', { class: 'spin', 'aria-hidden': 'true' }), el('span', { text: photoData ? 'Reading the bill' : 'Analysing' }));
  out.replaceChildren(el('div', { class: 'result', style: 'background:var(--panel);border-color:var(--line)' },
    el('span', { class: 'sk sk-line', style: 'width:55%;height:16px' }),
    ...['80%', '70%', '75%'].map(w => el('span', { class: 'sk sk-line', style: `width:${w};margin-top:12px` }))));
  try {
    const body = { ward: $('ward').value, ...(photoData ? { image: photoData } : { text }) };
    let r, fellBack = false;
    try {
      r = await api('POST', '/api/bills', { body });
    } catch (err) {
      if (!(sampleFor && photoData && /unavailable right now/.test(err.message))) throw err;
      r = await api('POST', '/api/bills', { body: { ward: $('ward').value, text: sampleText(sampleFor) } });
      fellBack = true;
    }
    const list = el('ul', {}, r.items.length
      ? r.items.map(i => el('li', {}, el('span', { text: `${i.line} → ${i.generic}` }), el('span', { class: 'gtag' + (i.syndrome ? '' : ' none'), text: i.syndrome ? synShort(i.syndrome) : 'Not tracked' })))
      : [el('li', {}, el('span', { text: 'No known medicines found on this bill.' }))]);
    out.replaceChildren(el('div', { class: 'result' + (r.held ? ' held' : '') },
      el('div', { class: 'result-head' }, ico(r.held ? 'clock' : 'check'), el('span', { text: r.held ? `Received for ward ${r.ward}. Held until the chemist code is verified.` : r.syndromes.length ? `Counted for ward ${r.ward}: ${r.syndromes.map(synLabel).join(', ')}` : `Counted for ward ${r.ward} (no tracked symptom group)` })),
      list,
      el('p', { class: 'note', text: `${r.linesRead} lines read from the ${r.source === 'photo' ? 'photo with Amazon Textract' : 'typed list'}${r.aiUsed ? ', unknown names checked by Claude on Amazon Bedrock' : ''}. ${r.ignoredLines} non-medicine lines ignored. Day: ${fmtIso(r.date)}.` })
    ));
    if (fellBack) toast('Photo reading is unavailable right now, so the sample bill\u2019s typed list was used.');
    sampleFor = null;
    setPhoto(null); $('photo').value = ''; $('text').value = '';
    applyState(await api('GET', '/api/state'));
    await loadMyBills();
  } catch (err) {
    out.replaceChildren(el('p', { class: 'err' }, ico('warn'), err.message));
  } finally {
    btn.disabled = false; btn.replaceChildren(el('span', { text: 'Analyse and report' }));
  }
});

$('revealBox').addEventListener('toggle', async e => {
  if (!e.target.open || $('reveal').childElementCount) return;
  try {
    const sc = await api('GET', '/api/scenario');
    const ul = $('reveal');
    ul.append(el('li', { class: 'muted', text: sc.note }));
    for (const o of sc.outbreaks) ul.append(el('li', { text: `${fmtIso(o.startDate)}: ${o.story} (ward ${o.ward}, ${synLabel(o.syndrome)})` }));
    for (const v of sc.reportingChanges) ul.append(el('li', { text: `${fmtIso(v.fromDate)}: ${v.story}. Not an outbreak; the radar should stay quiet.` }));
  } catch (err) { toast(err.message, 'error'); }
});

for (let i = 0; i < 24; i++) $('map').append(el('div', { class: 'sk sk-tile', 'aria-hidden': 'true' }));

function finishBoot() {
  const b = $('boot');
  if (!b || b.classList.contains('done')) return;
  b.classList.add('done');
  setTimeout(() => b.remove(), 400);
}
setTimeout(finishBoot, 9000);

/* ---------- sign-in flow ---------- */
function showLogin(message) {
  stopPolling();
  ME = null;
  $('app').hidden = true; $('picker').hidden = true;
  $('login').hidden = false;
  const err = $('lgErr');
  err.hidden = !message;
  if (message) err.replaceChildren(ico('warn'), message);
  finishBoot();
  setTimeout(() => $('lgUser').focus(), 50);
}

function applyPerms() {
  document.querySelectorAll('[data-perm]').forEach(n => { n.hidden = !n.dataset.perm.split(' ').some(p => canDo(p)); });
  $('userAvatar').textContent = initials(ME.name);
  $('userName').textContent = ME.name;
  $('userRole').textContent = ME.roleLabel + (ME.ward ? ` · ${ME.ward}` : '');
  $('menuName').textContent = ME.name;
  $('menuUser').textContent = `@${ME.username}`;
  document.body.dataset.role = ME.role;
}

let pages = null;

// After sign-in: pick a workspace (live data or a simulation) unless only one fits this account.
function enter(user, workspaces, fresh) {
  ME = user;
  WS = workspaces || [];
  const saved = getWorkspace();
  if (WS.length === 1) { setWorkspace(WS[0].id); return loadWorkspace(); }
  if (!fresh && WS.some(w => w.id === saved)) return loadWorkspace();
  showPicker();
}

const WS_ICON = { live: 'pulse', sim: 'layers' };
function wsTitle(w) { return `${w.kind === 'live' ? 'Live data' : 'Simulation'} · ${w.cityLabel}`; }
function wsBlurb(w) {
  const r = ME.role;
  if (w.kind === 'live') {
    if (r === 'chemist') return `Report real bills from your pharmacy. They count towards ${w.cityLabel}'s live surveillance.`;
    if (r === 'hospital') return 'Submit real daily case counts from Peth Road, Panchavati. They confirm or rule out chemist alerts.';
    return `Partner-hospital and chemist reports across ${w.cityLabel}'s ${w.wards} ${w.units}. Alerts here go to ward teams.`;
  }
  if (r === 'chemist' || r === 'hospital') return 'Practice reporting in a simulated season. Nothing you submit here touches live data.';
  return `A replayed monsoon season across ${w.wards} ${w.units} with hidden outbreaks. Safe for training and demos.`;
}
function showPicker() {
  stopPolling();
  $('login').hidden = true; $('app').hidden = true; $('picker').hidden = false;
  $('pkName').textContent = ME.name;
  $('pickerGrid').replaceChildren(...WS.map(w => el('button', { type: 'button', class: `pick ${w.kind}`, onclick: () => { setWorkspace(w.id); $('picker').hidden = true; loadWorkspace(); } },
    el('span', { class: 'pick-top' }, el('span', { class: 'pick-ico' }, ico(WS_ICON[w.kind])), el('span', { class: `ws-kind ${w.kind}`, text: w.kind === 'live' ? 'Live' : 'Simulation' })),
    el('b', { text: wsTitle(w) }),
    el('p', { text: wsBlurb(w) }),
    el('span', { class: 'pick-meta' },
      el('span', { text: `${w.wards} ${w.body} ${w.units}` }),
      w.kind === 'live' ? el('span', { text: 'Partner hospital · Peth Road' }) : el('span', { text: 'Jun to Aug 2026 replay' })),
    el('span', { class: 'pick-go' }, 'Open', ico('chev')))));
  finishBoot();
}
$('pickerOut').addEventListener('click', () => signOut());

function renderWsMenu() {
  const cur = WS.find(w => w.id === getWorkspace()) || WS[0];
  $('wsKind').textContent = cur.kind === 'live' ? 'Live' : 'Sim';
  $('wsKind').className = `ws-kind ${cur.kind}`;
  $('wsLabel').textContent = cur.cityLabel;
  $('wsBtn').disabled = WS.length < 2;
  $('wsMenu').replaceChildren(el('div', { class: 'menu-head' }, el('b', { text: 'Workspace' }), el('small', { text: 'Live data and simulations are kept apart' })),
    ...WS.map(w => el('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(w.id === cur.id), onclick: () => { toggleWs(false); if (w.id !== cur.id) switchWorkspace(w.id); } },
      ico(w.id === cur.id ? 'check' : WS_ICON[w.kind]), el('span', { class: 'ws-opt' }, el('b', { text: wsTitle(w) }), el('small', { text: `${w.wards} ${w.units}` })))));
}
const wsMenu = $('wsMenu'), wsBtn = $('wsBtn');
function toggleWs(open = wsMenu.hidden) { wsMenu.hidden = !open; wsBtn.setAttribute('aria-expanded', String(open)); }
wsBtn.addEventListener('click', e => { e.stopPropagation(); toggleWs(); });
document.addEventListener('click', e => { if (!wsMenu.hidden && !wsMenu.contains(e.target)) toggleWs(false); });

function resetWorkspaceUi() {
  S = null; playing = false; busy = false; follow = true; filter = 'top';
  adviceCache.clear(); myBills = [];
  $('chips').replaceChildren();
  $('reveal').replaceChildren(); $('revealBox').open = false;
  $('map').querySelectorAll('.tile, .sk-tile').forEach(t => t.remove());
  for (let i = 0; i < 12; i++) $('map').append(el('div', { class: 'sk sk-tile', 'aria-hidden': 'true' }));
  ['kLead', 'kActive', 'kBills', 'kWards'].forEach(id => $(id).replaceChildren(el('span', { class: 'sk sk-num' })));
  $('alerts').replaceChildren(...[0, 1].map(() => el('div', { class: 'sk-row' }, el('span', { class: 'sk', style: 'width:64px;height:24px' }), el('span', { class: 'sk-col' }, el('span', { class: 'sk sk-line', style: 'width:70%' }), el('span', { class: 'sk sk-line', style: 'width:45%' })))));
  $('billResult').replaceChildren(); $('hospResult').replaceChildren();
  if (pages) pages.reset();
}

async function switchWorkspace(id) {
  setWorkspace(id);
  resetWorkspaceUi();
  await loadWorkspace();
  const w = WS.find(x => x.id === id);
  if (w) toast(`Switched to ${wsTitle(w)}`);
}

async function loadWorkspace() {
  $('login').hidden = true; $('picker').hidden = true;
  $('app').hidden = false;
  applyPerms();
  renderWsMenu();
  try {
    const next = await api('GET', '/api/state');
    sel = { ...(DEFAULT_SEL[next.workspace.city] || DEFAULT_SEL.mumbai) };
    applyState(next);
    fillWardSelect();
    if (apiModule.mode !== 'online' || !health.ocr) $('photoNote').textContent = apiModule.mode !== 'online' ? 'Photo scanning needs the AWS backend. Offline, type the medicines or use a sample bill.' : 'Photo scanning is off on this server. Type the medicines or use a sample bill.';
  } catch (err) {
    if (!ME) return;
    $('dateText').textContent = 'Could not load';
    toast(err.message, 'error');
  }
  pages ||= initPages({
    api, getState: () => S, getUser: () => ME, canDo, synLabel, synShort, fmtIso, fmtDate,
    wardName: id => (ward(id) || { name: id }).name,
    refresh: async () => applyState(await api('GET', '/api/state')),
    openAlert: (w, s) => { follow = false; sel = { ward: w, syndrome: s }; location.hash = '#/overview'; render(); }
  });
  showView();
  loadMyBills();
  startPolling();
  finishBoot();
}

/* Keep dashboards current while someone else runs the replay or reports data. */
let pollTimer = null;
function startPolling() {
  stopPolling();
  pollTimer = setInterval(async () => {
    if (!ME || playing || busy || document.visibilityState !== 'visible') return;
    if (!canDo('dashboard') || !['overview', 'history'].includes(currentView)) return;
    try {
      const next = await api('GET', '/api/state');
      const sig = st => `${st.day}|${st.stats.billsAnalysed}|${st.events.length}|${st.stats.activeAlerts}|${JSON.stringify(st.feedback.labels)}|${JSON.stringify(st.hospitalReported || {}).length}`;
      if (!S || S.slim || sig(next) !== sig(S)) applyState(next);
    } catch {}
  }, 5000);
}
function stopPolling() { clearInterval(pollTimer); pollTimer = null; }

addEventListener('auth:expired', () => { if (ME) showLogin('Your session has ended. Please sign in again.'); });

function signOut() {
  setToken('');
  location.hash = '';
  location.reload();
}

/* login form */
const demoBox = $('demoAccounts');
const DEMO_ICON = { admin: 'shield', gov: 'dash', chemist: 'bill', hospital: 'hospital' };
const DEMO_LABEL = { admin: 'Super admin', gov: 'Government', chemist: 'Chemist', hospital: 'Hospital' };
for (const u of DEMO_USERS) {
  demoBox.append(el('button', {
    type: 'button', class: `demo-acc ${u.role}`, onclick: () => {
      $('lgUser').value = u.username; $('lgPass').value = u.password;
      $('lgErr').hidden = true;
      $('lgSubmit').focus();
    }
  }, el('span', { class: 'demo-ico' }, ico(DEMO_ICON[u.role])), el('span', {}, el('b', { text: DEMO_LABEL[u.role] }), el('small', { text: u.username }))));
}
$('lgPeek').addEventListener('click', () => {
  const p = $('lgPass');
  p.type = p.type === 'password' ? 'text' : 'password';
  $('lgPeek').setAttribute('aria-label', p.type === 'password' ? 'Show password' : 'Hide password');
  $('lgPeek').classList.toggle('on', p.type === 'text');
});
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('lgUser').value.trim(), password = $('lgPass').value;
  const err = $('lgErr');
  if (!username || !password) { err.hidden = false; err.replaceChildren(ico('warn'), 'Enter your username and password.'); return; }
  err.hidden = true;
  await withBusy($('lgSubmit'), 'Signing in', async () => {
    try {
      const r = await api('POST', '/api/auth/login', { body: { username, password } });
      setToken(r.token, $('lgRemember').checked);
      $('lgPass').value = '';
      enter(r.user, r.workspaces, true);
      toast(`Signed in as ${r.user.name}`);
    } catch (ex) {
      err.hidden = false; err.replaceChildren(ico('warn'), ex.message);
      $('loginForm').classList.remove('shake'); void $('loginForm').offsetWidth; $('loginForm').classList.add('shake');
    }
  });
});

/* user menu */
const menu = $('userMenu'), userBtn = $('userBtn');
function toggleMenu(open = menu.hidden) { menu.hidden = !open; userBtn.setAttribute('aria-expanded', String(open)); }
userBtn.addEventListener('click', e => { e.stopPropagation(); toggleMenu(); });
document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) toggleMenu(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) toggleMenu(false); });
$('menuLogout').addEventListener('click', signOut);
$('menuPassword').addEventListener('click', async () => {
  toggleMenu(false);
  const done = await modal({
    title: 'Change password', confirm: 'Update password',
    fields: [
      { name: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters, with a letter and a number.' },
      { name: 'confirm', label: 'Confirm new password', type: 'password', autocomplete: 'new-password' }
    ],
    onSubmit: async v => {
      if (v.password !== v.confirm) throw new Error('The two passwords do not match.');
      await api('POST', '/api/users/password', { body: { username: ME.username, password: v.password } });
      return true;
    }
  });
  if (done) toast('Password updated.');
});

(async () => {
  health = await init();
  $('bootMsg').textContent = 'Checking your session';
  if (hasToken()) {
    try {
      const { user, workspaces } = await api('GET', '/api/auth/me');
      enter(user, workspaces, false);
      return;
    } catch {}
  }
  showLogin();
})();

/* drag and drop a bill photo */
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', async e => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f || !f.type.startsWith('image/')) return;
  sampleFor = null;
  try { setPhoto(await downscale(f)); $('text').value = ''; } catch (err) { setPhoto(null); toast(err.message, 'error'); }
});

/* space bar plays / pauses on the overview */
addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.repeat || !S || !canDo('sim')) return;
  if (e.target.closest('input, textarea, select, button, a, summary, [contenteditable]')) return;
  if (document.querySelector('[data-view="overview"]').hidden) return;
  e.preventDefault();
  play();
});

let impactEffect = IMPACT_DEFAULTS.effectiveness;

function svgEl(tag, attrs = {}) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function renderImpact(sc, ev) {
  const box = $('impactBox');
  if (!ev) { box.hidden = true; return; }
  box.hidden = false;
  const assumedDelay = (S.method && S.method.hospitalDelayDays) || 7;
  const days = ev.official != null && ev.lead != null ? ev.lead : assumedDelay;
  const laterSource = ev.official != null && ev.lead != null ? 'hospital reports flagged it' : `hospital reports are assumed to flag it ${assumedDelay} days later`;
  const r = compareResponse({ ratio: sc.ratio != null ? sc.ratio : ev.peakRatio, flagDay: ev.onset, laterDay: ev.onset + days, effectiveness: impactEffect });
  // Relative daily cases from the outbreak start, with the two possible response days marked.
  const W = 640, H = 190, m = { l: 40, r: 14, t: 16, b: 30 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b, N = r.late.series.length - 1;
  const topV = Math.max(...r.late.series, ...r.early.series);
  const st = niceStep(topV * 1.05, 4), yTop = Math.ceil((topV * 1.05) / st) * st;
  const X = i => m.l + (i / N) * pw, Y = v => m.t + ph - (v / yTop) * ph;
  const c = resolveColor, brand = c('--brand'), high = c('--high'), line = c('--line'), muted = c('--muted');
  const pts = ser => ser.map((v, i) => [X(i), Y(v)]);
  const earlyPts = pts(r.early.series), latePts = pts(r.late.series);
  const actE = r.assumptions.startOffset + r.assumptions.actionLag, actL = actE + r.daysEarlier;
  let g = '';
  for (let v = 0; v <= yTop + 1e-9; v += st) g += `<line x1="${m.l}" x2="${m.l + pw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="${line}" ${v ? 'stroke-dasharray="3 4"' : ''}/><text x="${m.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">×${+v.toFixed(1)}</text>`;
  for (let i = 0; i <= N; i += 7) g += `<text x="${X(i).toFixed(1)}" y="${H - 10}" text-anchor="${i === 0 ? 'start' : i > N - 3 ? 'end' : 'middle'}">day ${i}</text>`;
  g += `<path d="${smoothPath(latePts)} L${smoothPath([...earlyPts].reverse()).slice(1)} Z" fill="${high}" fill-opacity=".08"/>`;
  for (const [day, col, label] of [[actE, brand, 'Act on radar'], [actL, high, 'Act on hospitals']]) {
    if (day > N) continue;
    g += `<line x1="${X(day).toFixed(1)}" x2="${X(day).toFixed(1)}" y1="${m.t}" y2="${m.t + ph}" stroke="${col}" stroke-dasharray="3 3" stroke-opacity=".7"/>`;
  }
  g += `<path d="${smoothPath(latePts)}" fill="none" stroke="${high}" stroke-width="2.5" stroke-linecap="round"/>`;
  g += `<path d="${smoothPath(earlyPts)}" fill="none" stroke="${brand}" stroke-width="2.5" stroke-linecap="round"/>`;
  if (actL !== actE && actL <= N) g += pill(X(actL) + 6, m.t + 10, `${r.daysEarlier} days later`, '#fff', high, W, X(actL) > m.l + pw * 0.7 ? 'end' : 'start');
  g += `<text x="${m.l + pw}" y="${m.t + ph - 6}" text-anchor="end" style="fill:${muted}">daily cases, relative to day 0</text>`;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'impact-chart', 'aria-label': 'Projected outbreak size if action starts on the radar day or when hospital reports flag it' });
  svg.innerHTML = g;
  const slider = el('input', { type: 'range', min: 20, max: 70, step: 5, value: Math.round(impactEffect * 100), 'aria-label': 'How much the response slows spread' });
  slider.addEventListener('input', () => { impactEffect = Number(slider.value) / 100; renderImpact(sc, ev); });
  const growthNote = r.growthFromData ? `Growth of ${Math.round((Math.exp(r.growth) - 1) * 100)}% a day is estimated from this alert's ratio.` : 'The ratio is hidden for privacy here, so a default growth of 13% a day is used.';
  box.replaceChildren(
    el('h3', { text: 'What acting earlier is worth' }),
    el('p', { class: 'big', text: days > 0 ? `If the ward team acts ${days} day${days === 1 ? '' : 's'} earlier, projected cases over the next ${r.assumptions.horizon} days fall by about ${r.reductionPct}%.` : 'The hospital series flagged this on the same day, so earlier action gains nothing here.' }),
    svg,
    el('div', { class: 'key' }, el('span', {}, el('i', { class: 'k-early' }), 'Act on the radar alert'), el('span', {}, el('i', { class: 'k-late' }), `Act when ${laterSource}`)),
    el('label', {}, `Response slows spread by ${Math.round(impactEffect * 100)}%`, slider),
    el('p', { class: 'muted', text: `Illustrative model, not a forecast. ${growthNote} It assumes the response takes ${r.assumptions.actionLag} days to organise and ${r.assumptions.rampDays} more to take full effect, and that spread would fall ${Math.round(r.assumptions.decline * 100)}% a day under full control. Published models of earlier dengue vector control report large reductions, but they come from specific settings.` })
  );
}

function renderExplain(ev) {
  const box = $('explainBox');
  if (!ev || !ev.explain) { box.hidden = true; return; }
  const x = ev.explain;
  box.hidden = false;
  const nums = [
    ['Flagged on', x.triggerDate],
    ['Excess score', `${x.score} (limit ${x.limit})`],
    ['Bills in 3 days', x.recent == null ? `under ${S.privacy.minCell} on a day` : x.recent],
    ['Expected', `about ${x.expected}`],
    ['Ward volume', x.wardDailyBills == null ? '-' : `about ${x.wardDailyBills} bills a day`]
  ];
  box.replaceChildren(
    el('h3', { text: 'Why this alert fired' }),
    el('ol', {}, x.lines.map(l => el('li', { text: l }))),
    el('div', { class: 'nums' }, nums.map(([k, v]) => el('span', {}, `${k}: `, el('b', { text: String(v) }))))
  );
}
