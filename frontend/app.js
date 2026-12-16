import { init, api, setToken, hasToken } from './api.js';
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
  users: ['Users & access', 'users'], audit: ['Audit log', 'audit'],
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

let lastSync = null;
function render() {
  if (!S) return;
  const online = apiModule.mode === 'online';
  const onAws = online && health.mode === 'aws';
  const mode = $('mode');
  mode.dataset.state = onAws ? 'aws' : online ? 'local' : 'offline';
  mode.querySelector('span').textContent = onAws ? 'Live on AWS' : online ? 'Local server' : 'Offline demo';
  renderStatus(online, onAws);
  renderFeed();
  if (S.slim) return;
  $('simControls').hidden = !canDo('sim');
  $('simNote').hidden = canDo('sim');
  $('dayRange').disabled = !canDo('sim');
  $('dateText').textContent = fmtDate(S.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('dayLabel').textContent = `Day ${S.day + 1} of ${S.maxDay + 1} · Monsoon 2026 replay`;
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
  $('privacyNote').textContent = pv && pv.hiddenCells ? `Daily counts below ${pv.minCell} are hidden to protect privacy and left as gaps in the line. The detector still uses the true counts.` : '';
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

function baselineBand(xs, t) {
  const b0 = t - WINDOW - BASELINE + 1, b1 = t - WINDOW;
  if (b0 < 0) return null;
  for (let d = b0; d <= b1; d++) if (xs[d] === null) return null;
  let s = 0; for (let d = b0; d <= b1; d++) s += xs[d];
  const mu = s / BASELINE;
  let v = 0; for (let d = b0; d <= b1; d++) v += (xs[d] - mu) ** 2;
  const sd = Math.max(Math.sqrt(v / (BASELINE - 1)), Math.sqrt(Math.max(mu, 1)));
  return [Math.max(0, mu - 2 * sd), mu + 2 * sd];
}

const probe = document.createElement('span');
probe.style.display = 'none';
document.body.append(probe);
function resolveColor(name) { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; }

let chartGeom = null;
function drawChart(ev, hoverX) {
  const svg = $('chart');
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  $('figSk')?.remove();
  const xs = S.counts[sel.ward][sel.syndrome], hs = S.hospital[sel.ward][sel.syndrome];
  const n = xs.length;
  const m = { l: 34, r: 12, t: 26, b: 28 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  let max = 4;
  for (let d = 0; d < n; d++) max = Math.max(max, xs[d] ?? 0, hs[d]);
  const bands = [];
  const freezeAt = ev ? ev.onset : Infinity;
  for (let d = 0; d < n; d++) {
    const b = d > freezeAt ? bands[freezeAt] || baselineBand(xs, d) : baselineBand(xs, d);
    bands.push(b); if (b) max = Math.max(max, b[1]);
  }
  const step = max > 40 ? 10 : max > 16 ? 5 : 2;
  const yMax = Math.ceil(max * 1.1 / step) * step;
  const span = Math.max(S.maxDay, 1);
  const X = d => m.l + (d / span) * pw;
  const Y = v => m.t + ph - (v / yMax) * ph;
  const c = resolveColor;
  let s = '';
  for (let v = 0; v <= yMax; v += step) {
    s += `<line x1="${m.l}" x2="${m.l + pw}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c('--line')}" />`;
    s += `<text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  const tickEvery = pw < 420 ? 14 : 7;
  for (let d = 0; d <= S.maxDay; d += tickEvery) s += `<text x="${X(d)}" y="${H - 8}" text-anchor="middle">${fmtDate(d)}</text>`;
  let top = '', bottom = '';
  for (let d = 0; d < n; d++) if (bands[d]) { top += `${top ? 'L' : 'M'}${X(d)},${Y(bands[d][1])}`; }
  for (let d = n - 1; d >= 0; d--) if (bands[d]) bottom += `L${X(d)},${Y(bands[d][0])}`;
  if (top) s += `<path d="${top}${bottom}Z" fill="${c('--brand')}" fill-opacity="0.18" />`;
  if (ev) {
    s += `<line x1="${X(ev.onset)}" x2="${X(ev.onset)}" y1="${m.t}" y2="${m.t + ph}" stroke="${c('--high')}" stroke-width="2" />`;
    s += `<text x="${X(ev.onset) + 5}" y="${m.t - 8}" style="fill:${c('--high')};font-weight:700">Radar alert</text>`;
    if (ev.official != null && ev.official <= S.day) {
      s += `<line x1="${X(ev.official)}" x2="${X(ev.official)}" y1="${m.t + 18}" y2="${m.t + ph}" stroke="${c('--hosp')}" stroke-width="2" stroke-dasharray="4 4" />`;
      s += `<text x="${X(ev.official) + 5}" y="${m.t + 30}" style="font-weight:700">Simulated hospitals flag it</text>`;
      const y = m.t + 6;
      s += `<path d="M${X(ev.onset)},${y} H${X(ev.official)}" stroke="${c('--brand')}" stroke-width="3" />`;
      s += `<text x="${(X(ev.onset) + X(ev.official)) / 2}" y="${y - 4}" text-anchor="middle" style="fill:${c('--brand')};font-weight:800">${ev.lead} days earlier (simulated)</text>`;
    }
  }
  const line = (arr, stroke, dash, width) => {
    let p = '';
    let pen = false;
    for (let d = 0; d < n; d++) {
      if (arr[d] === null) { pen = false; continue; }
      p += `${pen ? 'L' : 'M'}${X(d)},${Y(arr[d])}`;
      pen = true;
    }
    return `<path d="${p}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  };
  s += line(hs, c('--hosp'), '5 4', 2);
  s += line(xs, c('--chart'), '', 2.5);
  if (xs[n - 1] !== null) s += `<circle cx="${X(n - 1)}" cy="${Y(xs[n - 1])}" r="4.5" fill="${c('--chart')}" stroke="${c('--panel')}" stroke-width="2"/>`;
  chartGeom = { X, Y, m, pw, n, xs, hs, bands, span };
  if (hoverX != null) {
    const d = Math.max(0, Math.min(n - 1, Math.round((hoverX - m.l) / pw * span)));
    s += `<line x1="${X(d)}" x2="${X(d)}" y1="${m.t}" y2="${m.t + ph}" stroke="${c('--muted')}" stroke-dasharray="2 3"/>`;
    if (xs[d] !== null) s += `<circle cx="${X(d)}" cy="${Y(xs[d])}" r="4" fill="${c('--chart')}"/>`;
    const tip = $('tip');
    tip.hidden = false;
    tip.replaceChildren(
      el('b', { text: fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }) }), el('br'),
      `Chemist bills: ${xs[d] === null ? `under ${S.privacy ? S.privacy.minCell : 5} (hidden)` : xs[d]}`, el('br'),
      `Hospital cases: ${hs[d]}`,
      ...(bands[d] ? [el('br'), `Normal range: ${Math.round(bands[d][0])}–${Math.round(bands[d][1])}`] : [])
    );
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(W - tw, X(d) - tw / 2)) + 'px';
    tip.style.top = (m.t + 36) + 'px';
  }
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

const WARD_SAMPLE = { 'M/E': 'gastro', 'K/E': 'dengue', 'P/N': 'lepto' };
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
  $('app').hidden = true;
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
async function start(user) {
  ME = user;
  $('login').hidden = true;
  $('app').hidden = false;
  applyPerms();
  try {
    applyState(await api('GET', '/api/state'));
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
      await start(r.user);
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
      const { user } = await api('GET', '/api/auth/me');
      await start(user);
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
  const W = 600, H = 150, pad = 6;
  const top = Math.max(...r.late.series);
  const path = ser => ser.map((v, i) => `${i ? 'L' : 'M'}${(pad + (i / (ser.length - 1)) * (W - 2 * pad)).toFixed(1)},${(H - pad - (v / top) * (H - 2 * pad)).toFixed(1)}`).join(' ');
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Projected outbreak size if action starts on the radar day or when hospital reports flag it' });
  const lateLine = svgEl('path', { d: path(r.late.series), fill: 'none', 'stroke-width': 2.5 });
  lateLine.style.stroke = 'var(--high)';
  const earlyLine = svgEl('path', { d: path(r.early.series), fill: 'none', 'stroke-width': 2.5 });
  earlyLine.style.stroke = 'var(--brand)';
  svg.append(lateLine, earlyLine);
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
