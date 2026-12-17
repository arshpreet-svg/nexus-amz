import { HOSPITAL_DELAY } from './simulate.mjs';
import { simRegion, ALL_WARDS, cityOfWard, daysBetween } from './regions.mjs';
import { parseCsv } from './dataset.mjs';
import { suppressSmall, MIN_CELL, publicTotals, publicWards, publicScore, TOTAL_STEP } from './privacy.mjs';
import { wardMultipliers } from './feedback.mjs';
import { analyze, cusumSeries, thresholds, defaultDetector, LEVELS, DEFAULT_THRESHOLDS, WINDOW, BASELINE_DAYS, CUSUM_H, CUSUM_K } from './detect.mjs';
import { classifyLines, SYNDROME_IDS, SYNDROMES, syndromeById, DICT_VERSION } from './medicines.mjs';
import { flagsFor, unknownSpike, seriesFrom } from './confounders.mjs';
import { buildExport } from './export.mjs';
import { draftAdvisory, checkAdvisoryTexts, LANGS, MAX_LEN } from './advisories.mjs';
import { stockMessage, parseContact } from './stock.mjs';
import { templateAdvice } from './advice.mjs';
import { buildExplain } from './explain.mjs';
import { createAuth, publicUser, validateNewUser, passwordProblem, hashPassword, ROLES } from './auth.mjs';

const DEDUPE_MS = 10_000;

export function pairKeys(syndromes) {
  const ids = [...new Set(syndromes)].sort();
  const out = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push(`${ids[i]}_${ids[j]}`);
  return out;
}

function fnv(str) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
    b ^= b >>> 13;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const MAX_LINES = 60, MAX_LINE_LEN = 120;

export function createService({ store, ocr = null, ai = null, notify = null, notifyResidents = null, chemistNotify = null, helpline = null, log = console, mode = 'aws', authSecret = null, region = simRegion('mumbai'), workspace = null }) {
  const auth = createAuth({ store, secret: authSecret });
  const R0 = region;
  const live = R0.kind === 'live';
  const WARDS = R0.wards, WARD_IDS = R0.wardIds, wardById = R0.wardById, dayToDate = R0.dayToDate, prettyDate = R0.prettyDate;
  const wsInfo = workspace ? { id: workspace.id, kind: R0.kind, city: R0.city, cityLabel: R0.cityLabel, body: R0.body, unit: R0.unit, units: R0.units, label: workspace.label } : { id: null, kind: R0.kind, city: R0.city, cityLabel: R0.cityLabel, body: R0.body, unit: R0.unit, units: R0.units, label: 'Simulation' };
  const seasonDays = async () => (live ? (await liveDay()).span : R0.days);
  const clampDayTo = (d, span) => Math.max(0, Math.min(span - 1, d));

  // Live data: the reporting day is today (IST), but never past the newest data when nothing has arrived today.
  async function liveDay() {
    const today = R0.todayIndex();
    const stored = await store.getDays();
    const hasToday = stored.some(i => i.day === today);
    const current = Math.max(0, today <= R0.lastDataDay || hasToday ? today : R0.lastDataDay);
    return { today, current, span: Math.max(R0.lastDataDay, today) + 1 };
  }
  async function allDays() {
    const stored = await store.getDays();
    if (!live) return stored;
    const m = new Map();
    const add = it => {
      const k = `${it.day}|${it.ward}`;
      const cur = m.get(k);
      if (!cur) { m.set(k, { ward: it.ward, day: it.day, total: it.total || 0, c: { ...(it.c || {}) }, r: { ...(it.r || {}) }, ...(it.q ? { q: { ...it.q } } : {}) }); return; }
      cur.total += it.total || 0;
      if (it.q) cur.q = { l: ((cur.q && cur.q.l) || 0) + it.q.l, u: ((cur.q && cur.q.u) || 0) + it.q.u };
      for (const [s, v] of Object.entries(it.c || {})) cur.c[s] = (cur.c[s] || 0) + v;
      for (const [s, v] of Object.entries(it.r || {})) cur.r[s] = (cur.r[s] || 0) + v;
    };
    R0.baseDays().forEach(add);
    stored.forEach(add);
    return [...m.values()];
  }

  async function audit(actor, action, detail = '') {
    if (!store.putAudit) return;
    try {
      await store.putAudit({ at: new Date().toISOString(), actor: actor ? actor.username : 'system', role: actor ? actor.role : 'system', action, detail: String(detail).slice(0, 300), ...(workspace ? { ws: workspace.id } : {}) });
    } catch (err) { log.error('audit write failed', err); }
  }

  async function reportedHospital(runId) {
    const out = {};
    if (!store.getHospital) return out;
    for (const r of await store.getHospital(runId)) {
      const w = (out[r.ward] ||= {}), s = (w[r.syndrome] ||= {});
      s[r.day] = (s[r.day] || 0) + r.cases;
    }
    return out;
  }
  const hospitalFnFor = rep => (w, s, d) => R0.hospitalBase(w, s, d) + ((rep[w] && rep[w][s] && rep[w][s][d]) || 0);

  async function reset() {
    if (live) {
      const meta = { currentDay: 0, runId: 'live', seededAt: new Date().toISOString(), dictVersion: DICT_VERSION };
      await store.putMeta(meta);
      return meta;
    }
    await store.replaceDays(R0.seed());
    const meta = { currentDay: R0.firstPlayableDay, runId: Date.now().toString(36), seededAt: new Date().toISOString(), dictVersion: DICT_VERSION };
    await store.putMeta(meta);
    return meta;
  }

  async function getMeta() {
    const meta = (await store.getMeta()) || await reset();
    if (live) meta.currentDay = (await liveDay()).current;
    return meta;
  }

  async function adjustments(runId) {
    return store.getLabels ? wardMultipliers(await store.getLabels(runId)) : {};
  }

  function detectorFor(mult) {
    if (!Object.keys(mult).length) return defaultDetector;
    return (xs, totals, t, w) => (mult[w] ? cusumSeries(xs, totals, t, 10, thresholds(CUSUM_H * mult[w], true)) : defaultDetector(xs, totals, t));
  }

  async function coverageFn() {
    if (R0.coverage) return R0.coverage;
    if (!store.getCoverage) return null;
    const rows = await store.getCoverage();
    if (!rows.length) return null;
    const m = new Map(rows.map(r => [`${r.ward}|${r.day}`, r.n]));
    return (w, d) => { let best = 0; for (let k = d - 6; k <= d; k++) best = Math.max(best, m.get(`${w}|${k}`) || 0); return best; };
  }

  async function compute(day) {
    const meta = await getMeta();
    const mult = await adjustments(meta.runId);
    const items = await allDays();
    const rep = await reportedHospital(meta.runId);
    const R = analyze(items, day, hospitalFnFor(rep), detectorFor(mult), WARD_IDS);
    R.adjust = mult;
    R.reported = rep;
    const quality = {};
    for (const w of WARD_IDS) {
      const sp = unknownSpike(items.filter(i => i.ward === w), day);
      if (sp) quality[w] = sp;
    }
    R.quality = quality;
    const coverage = await coverageFn(items);
    const series = seriesFrom(items);
    for (const e of R.events) e.flags = flagsFor(e, { dateOf: dayToDate, coverage, quality, series });
    return R;
  }

  function hospitalMatrix(day, rep = {}) {
    const fn = hospitalFnFor(rep);
    const out = {};
    for (const w of WARD_IDS) {
      out[w] = {};
      for (const s of SYNDROME_IDS) {
        const a = [];
        for (let d = 0; d <= day; d++) a.push(fn(w, s, d));
        out[w][s] = a;
      }
    }
    return out;
  }

  async function state(dayParam, opts = {}) {
    const privileged = opts.privileged ?? mode !== 'aws';
    const meta = await getMeta();
    const asked = Number.isFinite(dayParam) ? dayParam : meta.currentDay;
    const span = await seasonDays();
    const day = clampDayTo(Math.min(asked, meta.currentDay), span);
    const R = await compute(day);
    let bills = 0;
    for (const w of WARD_IDS) for (const v of R.totals[w]) bills += v;
    const active = R.events.filter(e => e.active);
    const shown = suppressSmall(R.counts);
    const labelRows = store.getLabels ? await store.getLabels(meta.runId) : [];
    const leads = R.events.filter(e => e.lead != null && e.lead > 0).map(e => e.lead);
    return {
      mode,
      day, date: dayToDate(day), currentDay: meta.currentDay, currentDate: dayToDate(meta.currentDay),
      firstDay: live ? 0 : R0.firstPlayableDay, maxDay: live ? meta.currentDay : R0.days - 1, startDate: R0.startDate,
      workspace: wsInfo, ...(live ? { dataset: R0.dataset } : {}),
      syndromes: SYNDROMES, levels: LEVELS,
      wards: publicWards(WARDS.map(w => ({ ...w, top: R.wardTop[w.id], scores: R.levels[w.id] })), R.counts, day),
      events: R.events.map(({ trigger, broad, ...e }) => ({
        ...e, peakRatio: e.peakRatio == null ? e.peakRatio : +e.peakRatio.toFixed(1), onsetDate: dayToDate(e.onset), officialDate: e.official == null ? null : dayToDate(e.official),
        explain: buildExplain({ ...e, trigger }, {
          cells: R.counts[e.ward][e.syndrome], wardTotals: R.totals[e.ward], alertZ: CUSUM_H * ((R.adjust || {})[e.ward] || 1),
          labels: labelRows, scale: (R.adjust || {})[e.ward] || null, syndromeLabel: syndromeById(e.syndrome).label, wardName: wardById(e.ward).name, dateOf: prettyDate, day
        })
      })),
      counts: shown.counts, totals: publicTotals(R.totals), hospital: hospitalMatrix(day, R.reported), hospitalReported: R.reported,
      dataQuality: { dictVersion: DICT_VERSION, dictionaryChanged: !!(meta.dictVersion && meta.dictVersion !== DICT_VERSION), dictionaryWas: meta.dictVersion || null, unknownSpikeWards: Object.keys(R.quality || {}) },
      privacy: { minCell: MIN_CELL, hiddenCells: shown.hidden, totalsRoundedTo: TOTAL_STEP, derivedFieldsMasked: true, liveFeed: privileged },
      feedback: { labels: Object.fromEntries(labelRows.map(l => [`${l.ward}|${l.syndrome}|${l.onset}`, l.verdict])), thresholdScale: R.adjust || {} },
      stats: {
        billsAnalysed: bills, wardsMonitored: WARDS.length, activeAlerts: active.length, signalOnly: active.filter(e => e.stage === 'signal').length, confirmedAlerts: active.filter(e => e.stage === 'confirmed').length,
        avgLeadDays: leads.length ? +(leads.reduce((a, b) => a + b, 0) / leads.length).toFixed(1) : null,
        confirmedByHospitals: leads.length
      },
      method: { detector: 'cusum', window: WINDOW, baselineDays: BASELINE_DAYS, cusumH: CUSUM_H, cusumK: CUSUM_K, thresholds: DEFAULT_THRESHOLDS, hospitalDelayDays: live ? null : HOSPITAL_DELAY },
      recentBills: privileged ? await store.recentBills(8) : [],
      services: { ocr: !!ocr, ai: !!ai, notify: !!notify }
    };
  }

  async function notifyNew(day) {
    const meta = await getMeta();
    const R = await compute(day);
    const sent = [];
    for (const e of R.events) {
      if (!e.active) continue;
      const base = `${meta.runId}|notify|${e.ward}|${e.syndrome}|${e.onset}`;
      const claim = k => (store.claimFlag ? store.claimFlag(k, 90) : store.hasFlag(k).then(seen => (seen ? false : store.setFlag(k).then(() => true))));
      const signalClaimed = await claim(base);
      const confirmedClaimed = e.stage === 'confirmed' ? await claim(`${base}|confirmed`) : false;
      const due = confirmedClaimed ? ['confirmed'] : signalClaimed ? ['signal'] : [];
      for (const stage of due) {
        const adv = await advice(e.ward, e.syndrome, day, R, { exact: true });
        const w = wardById(e.ward), s = syndromeById(e.syndrome);
        const tag = stage === 'signal' ? 'Early signal' : e.confirmedBy === 'prescriptions' ? 'Confirmed by prescription sales' : 'Confirmed by hospital reports';
        const subject = `Aushadh Radar${live ? '' : ' (simulation)'}: ${tag}, ${s.short} in ${R0.cityLabel} ${R0.unit} ${e.ward} (${w.name})`;
        const lead = stage === 'confirmed' && e.confirmedBy === 'hospital' && e.lead != null ? `\nThe chemist signal came ${e.lead} days before hospital reports flagged it.` : '';
        const intro = stage === 'signal'
          ? 'This is an early signal from chemist sales. It is not yet visible in hospital reports. Prepare and verify.\n\n'
          : (e.confirmedBy === 'prescriptions' ? 'Prescription-only medicines for the same symptom group are rising too. Treat this as confirmed.' : 'Hospital reports now show the same rise. Treat this as confirmed.') + lead + '\n\n';
        const caution = e.flags && e.flags.length ? `Check first: ${e.flags.map(f => f.label.toLowerCase()).join('; ')}.\n\n` : '';
        const message = `${intro}${caution}${adv.text}\n\nOpen the dashboard to see the ward's trend.\nSignal date: ${dayToDate(day)}.`;
        if (notify) {
          try { await notify(subject, message); } catch (err) { log.error('notify failed', err); }
        }
        await sendStockReminder(e, meta.runId, day);
        sent.push({ ward: e.ward, syndrome: e.syndrome, onset: e.onset, stage, subject });
        await audit(null, 'alert.sent', `${subject} (${dayToDate(day)})`);
      }
    }
    return sent;
  }

  async function sendStockReminder(e, runId, day) {
    if (!chemistNotify || !store.listStockOptIns) return null;
    const opted = await store.listStockOptIns(e.ward);
    if (!opted.length) return null;
    const text = stockMessage(wardById(e.ward).name, e.syndrome);
    if (!text) return null;
    const claimed = store.claimFlag ? await store.claimFlag(`${runId}|stock|${e.ward}|${e.syndrome}|${e.onset}`, 90) : true;
    if (!claimed) return null;
    try {
      await chemistNotify.publish(e.ward, `Stock reminder, ${R0.cityLabel} ${R0.unit} ${e.ward}`, text);
      await audit(null, 'stock.reminder', `${R0.cityLabel} ${e.ward} ${syndromeById(e.syndrome).short}: reminder sent to the ward's opted-in chemists (${dayToDate(day)})`);
      return text;
    } catch (err) { log.error('stock reminder failed', err); return null; }
  }

  async function stockOptIn(user) {
    if (!store.getStockOptIn) return { optedIn: false, available: false };
    const o = await store.getStockOptIn(user.username);
    return { optedIn: !!o, kind: o ? o.kind : null, ward: user.ward || null, available: !!chemistNotify };
  }

  async function setStockOptIn({ optIn, contact }, user) {
    if (user.role !== 'chemist') throw new HttpError(403, 'Only a chemist account can opt in to stock reminders.');
    if (!store.putStockOptIn) throw new HttpError(501, 'Stock reminders are not available on this store');
    if (!wardById(user.ward)) throw new HttpError(403, `Your account is registered in ward ${user.ward}, which is not part of this workspace.`);
    if (optIn === false) {
      await store.deleteStockOptIn(user.username);
      await audit(user, 'stock.optout', `${R0.cityLabel} ${user.ward}: opted out of stock reminders`);
      return stockOptIn(user);
    }
    const c = parseContact(contact);
    if (!c) throw new HttpError(400, 'Enter an email address or a 10-digit mobile number.');
    if (chemistNotify) {
      try { await chemistNotify.subscribe(user.ward, c.kind, c.value); }
      catch (err) { log.error('stock subscribe failed', err); throw new HttpError(502, 'Could not set up reminders right now. Try again later.'); }
    }
    await store.putStockOptIn({ username: user.username, ward: user.ward, kind: c.kind, contact: c.value, at: new Date().toISOString() });
    await audit(user, 'stock.optin', `${R0.cityLabel} ${user.ward}: opted in to stock reminders by ${c.kind}`);
    return stockOptIn(user);
  }

  async function stockPreview(ward, syndrome) {
    if (!wardById(ward) || !syndromeById(syndrome)) throw new HttpError(400, 'Unknown ward or symptom group');
    const text = stockMessage(wardById(ward).name, syndrome);
    const optedIn = store.listStockOptIns ? (await store.listStockOptIns(ward)).length : 0;
    return { ward, syndrome, text, optedIn, deliveryConfigured: !!chemistNotify };
  }

  async function label({ ward, syndrome, onset, verdict }) {
    if (!wardById(ward) || !syndromeById(syndrome)) throw new HttpError(400, 'Unknown ward or symptom group');
    if (!Number.isInteger(onset)) throw new HttpError(400, 'onset must be a whole number');
    if (verdict !== 'real' && verdict !== 'false') throw new HttpError(400, 'verdict must be real or false');
    if (!store.putLabel) throw new HttpError(501, 'Feedback is not available on this store');
    const meta = await getMeta();
    const R = await compute(meta.currentDay);
    if (!R.events.some(e => e.ward === ward && e.syndrome === syndrome && e.onset === onset)) throw new HttpError(404, 'That alert is not on the dashboard');
    await store.putLabel({ runId: meta.runId, ward, syndrome, onset, verdict, at: new Date().toISOString() });
    return state(meta.currentDay);
  }

  async function advance() {
    if (live) throw new HttpError(409, 'Live data has no replay controls.');
    const meta = await getMeta();
    if (meta.currentDay >= R0.days - 1) throw new HttpError(409, 'The simulated season has ended. Reset to replay it.');
    meta.currentDay += 1;
    await store.putMeta(meta);
    const notified = await notifyNew(meta.currentDay);
    return { notified, state: await state(meta.currentDay) };
  }

  async function setDay(day) {
    if (live) throw new HttpError(409, 'Live data has no replay controls.');
    if (!Number.isInteger(day)) throw new HttpError(400, 'day must be a whole number');
    const meta = await getMeta();
    meta.currentDay = Math.max(R0.firstPlayableDay, clampDayTo(day, R0.days));
    await store.putMeta(meta);
    const notified = await notifyNew(meta.currentDay);
    return { notified, state: await state(meta.currentDay) };
  }

  async function addBill({ ward, text, image }, { trusted = true, by = null } = {}) {
    if (!wardById(ward)) throw new HttpError(400, 'Choose a valid ward');
    let lines = [], source = 'typed';
    if (image) {
      if (!ocr) throw new HttpError(501, 'Photo scanning needs the AWS backend. Type the medicines instead.');
      if (typeof image !== 'string' || image.length > 7_000_000) throw new HttpError(413, 'Photo is too large. Try a smaller photo.');
      try {
        lines = await ocr(image);
      } catch (err) {
        if (err && err.status) throw err;
        log.error('OCR failed', err);
        throw new HttpError(503, 'Photo reading is unavailable right now. Type the medicines instead.');
      }
      source = 'photo';
    } else if (typeof text === 'string' && text.trim()) {
      lines = text.split(/\r?\n|,|;/);
    } else {
      throw new HttpError(400, 'Add a bill photo or type at least one medicine');
    }
    lines = lines.map(l => String(l).trim().slice(0, MAX_LINE_LEN)).filter(Boolean).slice(0, MAX_LINES);
    if (!lines.length) throw new HttpError(422, 'No text could be read from the bill. Try a clearer photo or type the medicines.');

    const { items, unmatched } = classifyLines(lines);
    const quality = { l: lines.length, u: unmatched.length };
    let aiUsed = false;
    if (ai && unmatched.length) {
      try {
        const extra = await ai.classifyUnknown(unmatched);
        for (const x of extra) {
          if (!x || typeof x.generic !== 'string') continue;
          const syndrome = SYNDROME_IDS.includes(x.syndrome) ? x.syndrome : null;
          items.push({ line: String(x.line || '').slice(0, MAX_LINE_LEN), generic: x.generic.slice(0, 60), syndrome, source: 'ai' });
        }
        aiUsed = true;
      } catch (err) { log.error('AI classification failed, dictionary result kept', err); }
    }
    const syndromes = [...new Set(items.map(i => i.syndrome).filter(Boolean))];
    const meta = await getMeta();
    const fingerprint = fnv(`${meta.runId}|${ward}|${Math.floor(Date.now() / DEDUPE_MS)}|${lines.map(l => l.toLowerCase().replace(/\s+/g, ' ')).sort().join('|')}`);
    if (store.claimFlag && !(await store.claimFlag(`bill|${fingerprint}`))) throw new HttpError(409, 'This bill was just submitted. Duplicates within 10 seconds are ignored.');
    const billDay = live ? Math.max(0, R0.todayIndex()) : meta.currentDay;
    if (trusted) {
      await store.incrementDay(ward, billDay, syndromes, items.filter(i => i.rx && i.syndrome).map(i => i.syndrome), pairKeys(syndromes), quality);
      if (by && store.touchChemist) await store.touchChemist(ward, billDay, by);
    }
    await store.putBill({
      at: new Date().toISOString(), ward, day: billDay, source, dictVersion: DICT_VERSION,
      medicines: items.map(i => i.generic), syndromes, ...(trusted ? {} : { held: true }), ...(by ? { by } : {})
    });
    return {
      ward, day: billDay, date: dayToDate(billDay), source, aiUsed,
      linesRead: lines.length, items, syndromes, held: !trusted,
      ignoredLines: lines.length - items.length
    };
  }

  async function advice(ward, syndrome, dayParam, precomputed, { exact = false } = {}) {
    if (!wardById(ward) || !syndromeById(syndrome)) throw new HttpError(400, 'Unknown ward or symptom group');
    const meta = await getMeta();
    const day = clampDayTo(Math.min(Number.isFinite(dayParam) ? dayParam : meta.currentDay, meta.currentDay), await seasonDays());
    const key = `${meta.runId}|advice${exact ? '' : '-public'}|${ward}|${syndrome}|${day}`;
    const cached = await store.getCache(key);
    if (cached) return cached;
    const R = precomputed || await compute(day);
    const view = (w, sy) => (exact ? R.levels[w][sy] : publicScore(R.levels[w][sy], R.counts[w][sy].slice(0, day + 1)));
    const sc = view(ward, syndrome);
    const ep = R.events.find(e => e.ward === ward && e.syndrome === syndrome && e.onset <= day && day - e.last < 3);
    const others = SYNDROME_IDS.filter(s => s !== syndrome && R.levels[ward][s].level !== 'normal')
      .map(s => { const o = view(ward, s); return o.ratio == null ? `${syndromeById(s).label} also elevated` : `${syndromeById(s).label} ${o.ratio}×`; });
    const w = wardById(ward), s = syndromeById(syndrome);
    const ctx = {
      ward, wardName: w.name, syndrome, syndromeLabel: s.label, level: sc.level,
      ratio: sc.ratio, recent: sc.recent, expected: sc.expected,
      onsetDate: prettyDate(ep ? ep.onset : day), daysActive: ep ? day - ep.onset + 1 : 1,
      otherSignals: others, date: prettyDate(day)
    };
    let result = { text: templateAdvice(ctx), source: 'template' };
    if (ai) {
      try {
        const text = await ai.advise(ctx);
        if (text && text.trim()) result = { text: text.trim(), source: 'ai' };
      } catch (err) { log.error('AI advisory failed, template used', err); }
    }
    await store.putCache(key, result);
    return result;
  }

  function scenario() {
    return {
      note: 'Simulated monsoon season used for the demo. The detector is never told about these.',
      outbreaks: R0.outbreaks.map(o => ({ ...o, startDate: dayToDate(o.start) })),
      reportingChanges: R0.volumeJumps.map(v => ({ ...v, fromDate: dayToDate(v.fromDay) }))
    };
  }

  async function myBills(username, n = 20) {
    const all = await store.recentBills(200);
    return all.filter(b => b.by === username).slice(0, n);
  }

  async function addHospitalReport({ ward, day, cases }, user) {
    if (!wardById(ward)) throw new HttpError(400, 'Choose a valid ward');
    if (!cases || typeof cases !== 'object') throw new HttpError(400, 'Enter case counts');
    const meta = await getMeta();
    const ref = live ? Math.max(0, R0.todayIndex()) : meta.currentDay;
    const d = day === undefined || day === null || day === '' ? ref : Number(day);
    if (!Number.isInteger(d) || d > ref || d < Math.max(0, ref - 13)) throw new HttpError(400, 'Report date must be within the last 14 days');
    const rows = [];
    for (const s of SYNDROME_IDS) {
      const v = cases[s];
      if (v === undefined || v === null || v === '') continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 5000) throw new HttpError(400, `${syndromeById(s).label}: enter a whole number from 0 to 5000`);
      rows.push({ syndrome: s, cases: n });
    }
    if (!rows.length) throw new HttpError(400, 'Enter at least one case count');
    const at = new Date().toISOString();
    for (const r of rows) await store.putHospital({ runId: meta.runId, ward, day: d, syndrome: r.syndrome, cases: r.cases, by: user.username, at });
    const total = rows.reduce((a, r) => a + r.cases, 0);
    await audit(user, 'hospital.report', `${R0.cityLabel} ${ward}, ${dayToDate(d)}: ${total} cases across ${rows.length} groups`);
    return { ward, day: d, date: dayToDate(d), rows, total };
  }

  // Bulk upload of daily case counts (same columns as hospital_cases.csv). Each row replaces that
  // hospital's figure for the date, so re-importing a corrected file is safe.
  async function importHospitalCsv(csv, user, forcedWard = null) {
    if (typeof csv !== 'string' || !csv.trim()) throw new HttpError(400, 'The file is empty.');
    if (csv.length > 400_000) throw new HttpError(413, 'The file is too large. Split it into files of up to 2,000 rows.');
    const rows = parseCsv(csv);
    if (!rows.length) throw new HttpError(400, 'No rows found. The first line must be the column headers.');
    if (rows.length > 2000) throw new HttpError(413, 'Up to 2,000 rows per file.');
    const cols = Object.keys(rows[0]);
    if (!cols.includes('date')) throw new HttpError(400, 'Missing the "date" column. Download the template to see the expected columns.');
    if (!SYNDROME_IDS.some(s => cols.includes(s))) throw new HttpError(400, `No case columns found. Expected some of: ${SYNDROME_IDS.join(', ')}.`);
    const meta = await getMeta();
    const last = live ? Math.max(0, R0.todayIndex()) : meta.currentDay;
    const problems = [];
    const at = new Date().toISOString();
    let imported = 0, cases = 0;
    const seenDays = new Set();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], line = i + 2;
      const ward = forcedWard || r.ward;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) { problems.push(`Row ${line}: date must be YYYY-MM-DD`); continue; }
      if (!wardById(ward)) { problems.push(`Row ${line}: unknown ward "${r.ward || ''}"`); continue; }
      if (forcedWard && r.ward && r.ward !== forcedWard) { problems.push(`Row ${line}: ward ${r.ward} is not your ward (${forcedWard})`); continue; }
      const day = daysBetween(R0.startDate, r.date);
      if (day < 0 || day > last) { problems.push(`Row ${line}: ${r.date} is outside ${dayToDate(0)} to ${dayToDate(last)}`); continue; }
      const vals = [];
      let bad = null;
      for (const s of SYNDROME_IDS) {
        if (r[s] === undefined || r[s] === '') continue;
        const n = Number(r[s]);
        if (!Number.isInteger(n) || n < 0 || n > 5000) { bad = `Row ${line}: ${s} "${r[s]}" must be a whole number from 0 to 5000`; break; }
        vals.push([s, n]);
      }
      if (bad) { problems.push(bad); continue; }
      if (!vals.length) { problems.push(`Row ${line}: no case counts`); continue; }
      for (const [s, n] of vals) { await store.putHospital({ runId: meta.runId, ward, day, syndrome: s, cases: n, by: user.username, at }); cases += n; }
      imported++; seenDays.add(r.date);
    }
    const dates = [...seenDays].sort();
    if (imported) await audit(user, 'hospital.import', `${R0.cityLabel}: ${imported} rows, ${cases} cases${dates.length ? `, ${dates[0]} to ${dates[dates.length - 1]}` : ''}${problems.length ? `, ${problems.length} rows skipped` : ''}`);
    return { imported, skipped: problems.length, cases, from: dates[0] || null, to: dates[dates.length - 1] || null, problems: problems.slice(0, 15) };
  }

  async function addCounts(csv, user, { trusted = true, forcedWard = null } = {}) {
    if (typeof csv !== 'string' || !csv.trim()) throw new HttpError(400, 'The file is empty.');
    if (csv.length > 200_000) throw new HttpError(413, 'The file is too large. Send up to 1,000 rows per file.');
    const rows = parseCsv(csv);
    if (!rows.length) throw new HttpError(400, 'No rows found. The first line must be the column headers.');
    if (rows.length > 1000) throw new HttpError(413, 'Up to 1,000 rows per file.');
    const cols = Object.keys(rows[0]);
    for (const need of ['date', 'ward', 'total_bills']) if (!cols.includes(need)) throw new HttpError(400, `Missing the "${need}" column. Expected: date, ward, total_bills and any of ${SYNDROME_IDS.join(', ')}.`);
    if (!SYNDROME_IDS.some(s => cols.includes(s))) throw new HttpError(400, `No symptom group columns found. Expected some of: ${SYNDROME_IDS.join(', ')}.`);
    const meta = await getMeta();
    const last = live ? Math.max(0, R0.todayIndex()) : meta.currentDay;
    const claim = k => (store.claimFlag ? store.claimFlag(k, 90) : store.hasFlag(k).then(seen => (seen ? false : store.setFlag(k).then(() => true))));
    const problems = [];
    const ok = [];
    const seen = new Set();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], line = i + 2;
      const ward = forcedWard || r.ward;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) { problems.push(`Row ${line}: date must be YYYY-MM-DD`); continue; }
      if (!wardById(ward)) { problems.push(`Row ${line}: unknown ward "${r.ward || ''}"`); continue; }
      if (forcedWard && r.ward && r.ward !== forcedWard) { problems.push(`Row ${line}: ward ${r.ward} is not your ward (${forcedWard})`); continue; }
      const day = daysBetween(R0.startDate, r.date);
      if (day < 0 || day > last) { problems.push(`Row ${line}: ${r.date} is outside ${dayToDate(0)} to ${dayToDate(last)}`); continue; }
      const total = Number(r.total_bills);
      if (!Number.isInteger(total) || total < 1 || total > 100000) { problems.push(`Row ${line}: total_bills must be a whole number from 1 to 100000`); continue; }
      const vals = [];
      let bad = null;
      for (const s of SYNDROME_IDS) {
        if (r[s] === undefined || r[s] === '') continue;
        const n = Number(r[s]);
        if (!Number.isInteger(n) || n < 0 || n > total) { bad = `Row ${line}: ${s} "${r[s]}" must be a whole number from 0 to total_bills (${total})`; break; }
        if (n) vals.push([s, n]);
      }
      if (bad) { problems.push(bad); continue; }
      const key = `${ward}|${day}`;
      if (seen.has(key)) { problems.push(`Row ${line}: ${ward} on ${r.date} appears twice in this file`); continue; }
      seen.add(key);
      ok.push({ ward, day, date: r.date, total, vals, line });
    }
    if (!trusted) return { applied: 0, held: ok.length, skipped: problems.length, bills: 0, problems: problems.slice(0, 15), message: 'A valid chemist code is required, so these counts were held and not added.' };
    let applied = 0, bills = 0;
    const dates = [];
    for (const row of ok) {
      if (!(await claim(`counts|${user.username}|${row.ward}|${row.day}`))) { problems.push(`Row ${row.line}: counts for ${row.ward} on ${row.date} were already sent by ${user.username}. Ask the administrator to correct recorded days.`); continue; }
      await store.adjustDay(row.ward, row.day, 'total', row.total);
      for (const [s, n] of row.vals) await store.adjustDay(row.ward, row.day, s, n);
      if (store.touchChemist) await store.touchChemist(row.ward, row.day, user.username);
      applied++; bills += row.total; dates.push(row.date);
    }
    dates.sort();
    if (applied) await audit(user, 'counts.upload', `${R0.cityLabel}: ${applied} ward-days, ${bills} bills${problems.length ? `, ${problems.length} rows skipped` : ''}`);
    return { applied, held: 0, skipped: problems.length, bills, from: dates[0] || null, to: dates[dates.length - 1] || null, problems: problems.slice(0, 15) };
  }

  async function hospitalReports(username = null) {
    const meta = await getMeta();
    const rows = store.getHospital ? await store.getHospital(meta.runId) : [];
    return rows.filter(r => !username || r.by === username)
      .sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0) || b.day - a.day)
      .slice(0, 100)
      .map(r => ({ ward: r.ward, day: r.day, date: dayToDate(r.day), syndrome: r.syndrome, cases: r.cases, by: r.by, at: r.at }));
  }

  async function listUsers() {
    await auth.seed();
    return (await store.listUsers()).map(publicUser).sort((a, b) => a.role.localeCompare(b.role) || a.username.localeCompare(b.username));
  }

  async function createUser(input, actor) {
    await auth.seed();
    const u = { ...input, username: typeof input.username === 'string' ? input.username.trim().toLowerCase() : input.username, name: typeof input.name === 'string' ? input.name.trim() : input.name };
    const problem = validateNewUser(u, w => ALL_WARDS.some(x => x.id === w));
    if (problem) throw new HttpError(400, problem);
    const scoped = u.role === 'chemist' || u.role === 'hospital';
    const city = scoped ? cityOfWard(u.ward) : (u.role === 'gov' && (u.city === 'mumbai' || u.city === 'nashik') ? u.city : null);
    const record = { username: u.username, name: u.name, role: u.role, ...(scoped ? { ward: u.ward } : {}), ...(city ? { city } : {}), hash: await hashPassword(u.password), createdAt: new Date().toISOString() };
    if (!(await store.putUser(record, { onlyIfNew: true }))) throw new HttpError(409, 'That username is already taken');
    await audit(actor, 'user.create', `${record.username} (${ROLES[record.role].label})`);
    return publicUser(record);
  }

  async function deleteUser(username, actor) {
    if (username === actor.username) throw new HttpError(400, 'You cannot delete your own account');
    const u = await store.getUser(username);
    if (!u) throw new HttpError(404, 'No such user');
    if (u.role === 'admin' && (await store.listUsers()).filter(x => x.role === 'admin').length <= 1) throw new HttpError(400, 'At least one super admin must remain');
    await store.deleteUser(username);
    await audit(actor, 'user.delete', username);
    return { ok: true };
  }

  async function setPassword(username, password, actor) {
    const u = await store.getUser(username);
    if (!u) throw new HttpError(404, 'No such user');
    const problem = passwordProblem(password);
    if (problem) throw new HttpError(400, problem);
    await store.putUser({ ...u, hash: await hashPassword(password) });
    await audit(actor, 'user.password', username);
    return { ok: true };
  }

  // ---- Where a ward's figures for one day come from: imported or simulated baseline, each reporting
  // chemist, admin corrections, and each hospital. Lets officials trace any count back to its source.
  async function sources(ward, fromParam, toParam) {
    if (!wardById(ward)) throw new HttpError(400, 'Choose a valid ward');
    const meta = await getMeta();
    const end = live ? Math.max(meta.currentDay, R0.todayIndex()) : meta.currentDay;
    let to = Number.isInteger(toParam) ? toParam : meta.currentDay;
    let from = Number.isInteger(fromParam) ? fromParam : to;
    if (from > to) [from, to] = [to, from];
    const askedFrom = from, askedTo = to;
    from = Math.max(0, from); to = Math.min(end, to);
    if (from > to) {
      return { ward, wardName: wardById(ward).name, from: null, to: null, fromDate: dayToDate(Math.max(0, askedFrom)), toDate: dayToDate(Math.max(0, askedTo)),
        firstDate: dayToDate(0), lastDate: dayToDate(end), days: 0, daysWithData: 0, live, clipped: true, empty: true,
        total: { bills: 0, counts: Object.fromEntries(SYNDROME_IDS.map(s => [s, 0])) }, chemist: [], held: 0, hospital: [], hospitalTotal: Object.fromEntries(SYNDROME_IDS.map(s => [s, 0])) };
    }
    const zero = () => Object.fromEntries(SYNDROME_IDS.map(s => [s, 0]));
    const add = (into, c) => { for (const s of SYNDROME_IDS) into[s] += (c && c[s]) || 0; };
    const inRange = d => d >= from && d <= to;

    const total = { bills: 0, counts: zero() };
    const dataDays = new Set();
    for (const it of await allDays()) if (it.ward === ward && inRange(it.day) && (it.total || 0) > 0) { total.bills += it.total || 0; add(total.counts, it.c); dataDays.add(it.day); }

    const bills = store.billsBetween ? await store.billsBetween(ward, from, to) : [];
    const byChemist = new Map();
    let held = 0;
    for (const b of bills) {
      if (b.held) { held++; continue; }
      const k = b.by || 'unknown';
      const row = byChemist.get(k) || { bills: 0, counts: zero(), days: new Set() };
      row.bills++; row.days.add(b.day);
      for (const s of b.syndromes || []) row.counts[s] = (row.counts[s] || 0) + 1;
      byChemist.set(k, row);
    }
    const nameOf = async u => { const x = store.getUser ? await store.getUser(u) : null; return x ? x.name : u; };
    const chemistRows = [];
    for (const [by, row] of byChemist) chemistRows.push({ kind: 'chemist', label: await nameOf(by), by, bills: row.bills, counts: row.counts, activeDays: row.days.size });

    let baseRow = null;
    if (live) {
      baseRow = { kind: 'dataset', label: 'Imported chemist data (chemist_daily.csv)', bills: 0, counts: zero(), activeDays: 0 };
      for (let d = from; d <= to; d++) { const b = R0.baseDay(ward, d); if (b) { baseRow.bills += b.total; add(baseRow.counts, b.c); baseRow.activeDays++; } }
    }
    const known = { bills: (baseRow ? baseRow.bills : 0) + chemistRows.reduce((a, r) => a + r.bills, 0), counts: zero() };
    if (baseRow) add(known.counts, baseRow.counts);
    for (const r of chemistRows) add(known.counts, r.counts);
    const rest = { bills: total.bills - known.bills, counts: Object.fromEntries(SYNDROME_IDS.map(s => [s, total.counts[s] - known.counts[s]])) };
    const restAny = rest.bills !== 0 || SYNDROME_IDS.some(s => rest.counts[s] !== 0);
    const chemist = [
      ...(baseRow && baseRow.bills ? [baseRow] : []),
      ...(!live && restAny ? [{ kind: 'simulated', label: 'Simulated season baseline', ...rest }] : []),
      ...chemistRows,
      ...(live && restAny ? [{ kind: 'correction', label: 'Admin corrections', ...rest }] : [])
    ];

    const rep = await reportedHospital(meta.runId);
    const fn = hospitalFnFor(rep);
    const hospTotal = zero();
    for (let d = from; d <= to; d++) for (const s of SYNDROME_IDS) hospTotal[s] += fn(ward, s, d);
    const hospital = [];
    if (live) {
      const byName = new Map();
      for (let d = from; d <= to; d++) for (const h of R0.hospitalSources(ward, d)) {
        const row = byName.get(h.hospital) || { counts: zero(), activeDays: 0 };
        add(row.counts, h.counts); row.activeDays++;
        byName.set(h.hospital, row);
      }
      for (const [name, row] of byName) hospital.push({ kind: 'dataset', label: `${name} (imported file)`, counts: row.counts, activeDays: row.activeDays });
    } else {
      const sim = zero();
      for (let d = from; d <= to; d++) for (const s of SYNDROME_IDS) sim[s] += R0.hospitalBase(ward, s, d);
      if (SYNDROME_IDS.some(s => sim[s] > 0)) hospital.push({ kind: 'simulated', label: 'Simulated hospital series', counts: sim });
    }
    const hrows = store.getHospital ? (await store.getHospital(meta.runId)).filter(r => r.ward === ward && inRange(r.day)) : [];
    const byHosp = new Map();
    for (const r of hrows) { const row = byHosp.get(r.by) || { counts: zero(), days: new Set() }; row.counts[r.syndrome] += r.cases; row.days.add(r.day); byHosp.set(r.by, row); }
    for (const [by, row] of byHosp) hospital.push({ kind: 'hospital', label: `${await nameOf(by)} (via the app)`, by, counts: row.counts, activeDays: row.days.size });

    const days = to - from + 1;
    const hospAny = SYNDROME_IDS.some(s => hospTotal[s] > 0);
    return {
      ward, wardName: wardById(ward).name, from, to, fromDate: dayToDate(from), toDate: dayToDate(to),
      firstDate: dayToDate(0), lastDate: dayToDate(end), days, daysWithData: dataDays.size, live,
      clipped: askedFrom < from || askedTo > to, empty: total.bills === 0 && !hospAny && !held,
      total, chemist, held, hospital, hospitalTotal: hospTotal
    };
  }

  // ---- Super admin corrections to recorded data. The router insists on an explicit confirmation and a reason. ----
  async function dayRecords(ward, days = 14) {
    if (!wardById(ward)) throw new HttpError(400, 'Choose a valid ward');
    const meta = await getMeta();
    const end = live ? Math.max(meta.currentDay, R0.todayIndex()) : meta.currentDay;
    const rows = (await allDays()).filter(i => i.ward === ward && i.day <= end && i.day > end - days);
    const byDay = new Map(rows.map(r => [r.day, r]));
    const out = [];
    for (let d = end; d > Math.max(-1, end - days); d--) {
      const r = byDay.get(d) || { total: 0, c: {} };
      out.push({ ward, day: d, date: dayToDate(d), total: r.total || 0, counts: Object.fromEntries(SYNDROME_IDS.map(s => [s, (r.c && r.c[s]) || 0])) });
    }
    return out;
  }

  async function editDay({ ward, day, values }, actor, reason) {
    if (!wardById(ward)) throw new HttpError(400, 'Choose a valid ward');
    if (!Number.isInteger(day) || day < 0) throw new HttpError(400, 'Choose a valid date');
    const meta = await getMeta();
    const end = live ? Math.max(meta.currentDay, R0.todayIndex()) : meta.currentDay;
    if (day > end) throw new HttpError(400, 'You cannot edit a future date');
    if (!values || typeof values !== 'object') throw new HttpError(400, 'Nothing to change');
    const cur = (await dayRecords(ward, end - day + 1)).find(r => r.day === day);
    const next = { total: cur.total, ...cur.counts };
    for (const [k, v] of Object.entries(values)) {
      if (k !== 'total' && !SYNDROME_IDS.includes(k)) throw new HttpError(400, `Unknown field ${k}`);
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 100000) throw new HttpError(400, `${k === 'total' ? 'Total bills' : syndromeById(k).label}: enter a whole number from 0 to 100000`);
      next[k] = n;
    }
    for (const s of SYNDROME_IDS) if (next[s] > next.total) throw new HttpError(400, `${syndromeById(s).label} (${next[s]}) cannot be more than total bills (${next.total})`);
    const changes = [];
    for (const k of ['total', ...SYNDROME_IDS]) {
      const before = k === 'total' ? cur.total : cur.counts[k];
      if (next[k] !== before) { await store.adjustDay(ward, day, k, next[k] - before); changes.push(`${k} ${before}→${next[k]}`); }
    }
    if (!changes.length) throw new HttpError(400, 'No values were changed');
    await audit(actor, 'data.edit', `${R0.cityLabel} ${ward}, ${dayToDate(day)} chemist counts: ${changes.join(', ')}. Reason: ${reason}`);
    return { ok: true, changes };
  }

  async function editHospital({ ward, day, syndrome, by, cases }, actor, reason) {
    if (!wardById(ward) || !syndromeById(syndrome)) throw new HttpError(400, 'Unknown ward or symptom group');
    const n = Number(cases);
    if (!Number.isInteger(n) || n < 0 || n > 5000) throw new HttpError(400, 'Cases must be a whole number from 0 to 5000');
    const meta = await getMeta();
    const rows = store.getHospital ? await store.getHospital(meta.runId) : [];
    const row = rows.find(r => r.ward === ward && r.day === day && r.syndrome === syndrome && r.by === by);
    if (!row) throw new HttpError(404, 'That hospital entry was not found');
    if (row.cases === n) throw new HttpError(400, 'No values were changed');
    await store.putHospital({ ...row, cases: n, editedBy: actor.username, editedAt: new Date().toISOString() });
    await audit(actor, 'data.edit', `${R0.cityLabel} ${ward}, ${dayToDate(day)} hospital ${syndromeById(syndrome).short} from @${by}: ${row.cases}→${n}. Reason: ${reason}`);
    return { ok: true };
  }

  async function advisoryContext(ward, syndrome, onset) {
    if (!wardById(ward) || !syndromeById(syndrome)) throw new HttpError(400, 'Unknown ward or symptom group');
    if (!Number.isInteger(onset)) throw new HttpError(400, 'onset must be a whole number');
    const meta = await getMeta();
    const R = await compute(meta.currentDay);
    const ev = R.events.find(e => e.ward === ward && e.syndrome === syndrome && e.onset === onset);
    if (!ev) throw new HttpError(404, 'That alert is not on the dashboard');
    return { meta, ev };
  }

  function advisoryView({ ward, syndrome, onset }, ev, rec) {
    const draft = draftAdvisory({ wardName: wardById(ward).name, syndrome, helpline });
    return {
      ward, syndrome, onset, stage: ev.stage, status: rec ? rec.status : 'draft', draft, texts: rec ? rec.texts : draft,
      approvedBy: rec ? rec.approvedBy : null, approvedAt: rec ? rec.approvedAt : null, sentAt: rec ? rec.sentAt || null : null,
      languages: LANGS, maxLength: MAX_LEN, helplineConfigured: !!helpline, deliveryConfigured: !!notifyResidents,
      note: 'Marathi and Hindi drafts are machine-written templates. A native speaker must review them before any message is sent.'
    };
  }

  async function getAdvisory(ward, syndrome, onset) {
    const { meta, ev } = await advisoryContext(ward, syndrome, onset);
    const rec = store.getAdvisory ? await store.getAdvisory(meta.runId, ward, syndrome, onset) : null;
    return advisoryView({ ward, syndrome, onset }, ev, rec);
  }

  async function approveAdvisory({ ward, syndrome, onset, texts, confirmLanguages }, user) {
    if (!store.putAdvisory) throw new HttpError(501, 'Advisories are not available on this store');
    const { meta, ev } = await advisoryContext(ward, syndrome, onset);
    if (confirmLanguages !== true) throw new HttpError(428, 'Confirm that you have read the English, Marathi and Hindi text before approving.');
    const problems = checkAdvisoryTexts(texts, helpline);
    if (problems.length) throw new HttpError(400, problems.join(' '));
    const prior = await store.getAdvisory(meta.runId, ward, syndrome, onset);
    if (prior && prior.status === 'sent') throw new HttpError(409, 'This advisory has already been sent and cannot be edited.');
    const rec = { runId: meta.runId, ward, syndrome, onset, status: 'approved', texts: Object.fromEntries(LANGS.map(l => [l.id, texts[l.id].trim()])), approvedBy: user.username, approvedAt: new Date().toISOString(), languagesConfirmed: true };
    await store.putAdvisory(rec);
    await audit(user, 'advisory.approve', `${R0.cityLabel} ${ward} ${syndromeById(syndrome).short}: resident advisory approved`);
    return advisoryView({ ward, syndrome, onset }, ev, rec);
  }

  async function sendAdvisory({ ward, syndrome, onset }, user) {
    const { meta, ev } = await advisoryContext(ward, syndrome, onset);
    const rec = store.getAdvisory ? await store.getAdvisory(meta.runId, ward, syndrome, onset) : null;
    if (!rec || rec.status === 'draft') throw new HttpError(409, 'Nothing is approved yet. An officer must approve the text first.');
    if (rec.status === 'sent') throw new HttpError(409, 'This advisory has already been sent.');
    const message = LANGS.map(l => rec.texts[l.id]).join('\n\n');
    if (!notifyResidents) {
      await audit(user, 'advisory.preview', `${R0.cityLabel} ${ward} ${syndromeById(syndrome).short}: preview only, resident delivery is not configured`);
      return { sent: false, preview: true, message, reason: 'Resident delivery is not configured on this server, so nothing was sent. This is the message residents would receive.', advisory: advisoryView({ ward, syndrome, onset }, ev, rec) };
    }
    const claimed = store.claimFlag ? await store.claimFlag(`advisory-send|${meta.runId}|${ward}|${syndrome}|${onset}|try${rec.failures || 0}`, 90) : true;
    if (!claimed) throw new HttpError(409, 'This advisory is already being sent.');
    try {
      await notifyResidents(ward, `Health notice, ${wardById(ward).name}`, message);
    } catch (err) {
      log.error('resident delivery failed', err);
      await store.putAdvisory({ ...rec, failures: (rec.failures || 0) + 1 });
      throw new HttpError(502, 'Delivery failed. The advisory stays approved; try again later.');
    }
    const sent = { ...rec, status: 'sent', sentAt: new Date().toISOString(), sentBy: user.username };
    await store.putAdvisory(sent);
    await audit(user, 'advisory.send', `${R0.cityLabel} ${ward} ${syndromeById(syndrome).short}: resident advisory sent`);
    return { sent: true, message, advisory: advisoryView({ ward, syndrome, onset }, ev, sent) };
  }

  async function exportEvents(dayParam) {
    const st = await state(dayParam, { privileged: false });
    const out = buildExport(st, { city: R0.cityLabel, wardName: id => wardById(id).name, syndromeLabel: id => syndromeById(id).label });
    return { filename: `aushadh-radar-signals-${R0.city}-${st.date}.csv`, date: st.date, count: out.rows.length, columns: out.columns, rows: out.rows, csv: out.csv };
  }

  async function auditLog(n = 100) {
    return store.listAudit ? store.listAudit(n) : [];
  }

  return { workspace: wsInfo, region: R0, reset, state, advance, setDay, addBill, advice, notifyNew, exportEvents, getAdvisory, approveAdvisory, sendAdvisory, stockOptIn, setStockOptIn, stockPreview, scenario, getMeta, label, auth, audit, myBills, addHospitalReport, importHospitalCsv, sources, addCounts, dayRecords, editDay, editHospital, hospitalReports, listUsers, createUser, deleteUser, setPassword, auditLog };
}
