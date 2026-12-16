import { generateSeason, hospitalCases, SEASON, dayToDate, prettyDate, OUTBREAKS, VOLUME_JUMPS, HOSPITAL_DELAY } from './simulate.mjs';
import { suppressSmall, MIN_CELL, publicTotals, publicWards, publicScore, TOTAL_STEP } from './privacy.mjs';
import { wardMultipliers } from './feedback.mjs';
import { analyze, cusumSeries, thresholds, defaultDetector, LEVELS, DEFAULT_THRESHOLDS, WINDOW, BASELINE_DAYS, CUSUM_H, CUSUM_K } from './detect.mjs';
import { classifyLines, SYNDROME_IDS, SYNDROMES, syndromeById } from './medicines.mjs';
import { WARDS, WARD_IDS, wardById } from './wards.mjs';
import { templateAdvice } from './advice.mjs';
import { buildExplain } from './explain.mjs';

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
const clampDay = d => Math.max(0, Math.min(SEASON.days - 1, d));

export function createService({ store, ocr = null, ai = null, notify = null, log = console, mode = 'aws' }) {
  async function reset() {
    await store.replaceDays(generateSeason());
    const meta = { currentDay: SEASON.firstPlayableDay, runId: Date.now().toString(36), seededAt: new Date().toISOString() };
    await store.putMeta(meta);
    return meta;
  }

  async function getMeta() {
    return (await store.getMeta()) || reset();
  }

  async function adjustments(runId) {
    return store.getLabels ? wardMultipliers(await store.getLabels(runId)) : {};
  }

  function detectorFor(mult) {
    if (!Object.keys(mult).length) return defaultDetector;
    return (xs, totals, t, w) => (mult[w] ? cusumSeries(xs, totals, t, 10, thresholds(CUSUM_H * mult[w], true)) : defaultDetector(xs, totals, t));
  }

  async function compute(day) {
    const meta = await getMeta();
    const mult = await adjustments(meta.runId);
    const items = await store.getDays();
    const R = analyze(items, day, hospitalCases, detectorFor(mult));
    R.adjust = mult;
    return R;
  }

  function hospitalMatrix(day) {
    const out = {};
    for (const w of WARD_IDS) {
      out[w] = {};
      for (const s of SYNDROME_IDS) {
        const a = [];
        for (let d = 0; d <= day; d++) a.push(hospitalCases(w, s, d));
        out[w][s] = a;
      }
    }
    return out;
  }

  async function state(dayParam, opts = {}) {
    const privileged = opts.privileged ?? mode !== 'aws';
    const meta = await getMeta();
    const asked = Number.isFinite(dayParam) ? dayParam : meta.currentDay;
    const day = clampDay(Math.min(asked, meta.currentDay));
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
      firstDay: SEASON.firstPlayableDay, maxDay: SEASON.days - 1, startDate: SEASON.startDate,
      syndromes: SYNDROMES, levels: LEVELS,
      wards: publicWards(WARDS.map(w => ({ ...w, top: R.wardTop[w.id], scores: R.levels[w.id] })), R.counts, day),
      events: R.events.map(({ trigger, ...e }) => ({
        ...e, peakRatio: e.peakRatio == null ? e.peakRatio : +e.peakRatio.toFixed(1), onsetDate: dayToDate(e.onset), officialDate: e.official == null ? null : dayToDate(e.official),
        explain: buildExplain({ ...e, trigger }, {
          cells: R.counts[e.ward][e.syndrome], wardTotals: R.totals[e.ward], alertZ: CUSUM_H * ((R.adjust || {})[e.ward] || 1),
          labels: labelRows, scale: (R.adjust || {})[e.ward] || null, syndromeLabel: syndromeById(e.syndrome).label, wardName: wardById(e.ward).name, dateOf: prettyDate, day
        })
      })),
      counts: shown.counts, totals: publicTotals(R.totals), hospital: hospitalMatrix(day),
      privacy: { minCell: MIN_CELL, hiddenCells: shown.hidden, totalsRoundedTo: TOTAL_STEP, derivedFieldsMasked: true, liveFeed: privileged },
      feedback: { labels: Object.fromEntries(labelRows.map(l => [`${l.ward}|${l.syndrome}|${l.onset}`, l.verdict])), thresholdScale: R.adjust || {} },
      stats: {
        billsAnalysed: bills, wardsMonitored: WARDS.length, activeAlerts: active.length, signalOnly: active.filter(e => e.stage === 'signal').length, confirmedAlerts: active.filter(e => e.stage === 'confirmed').length,
        avgLeadDays: leads.length ? +(leads.reduce((a, b) => a + b, 0) / leads.length).toFixed(1) : null,
        confirmedByHospitals: leads.length
      },
      method: { detector: 'cusum', window: WINDOW, baselineDays: BASELINE_DAYS, cusumH: CUSUM_H, cusumK: CUSUM_K, thresholds: DEFAULT_THRESHOLDS, hospitalDelayDays: HOSPITAL_DELAY },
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
        const subject = `Aushadh Radar: ${tag}, ${s.short} in ward ${e.ward} (${w.name})`;
        const lead = stage === 'confirmed' && e.confirmedBy === 'hospital' && e.lead != null ? `\nThe chemist signal came ${e.lead} days before hospital reports flagged it.` : '';
        const intro = stage === 'signal'
          ? 'This is an early signal from chemist sales. It is not yet visible in hospital reports. Prepare and verify.\n\n'
          : (e.confirmedBy === 'prescriptions' ? 'Prescription-only medicines for the same symptom group are rising too. Treat this as confirmed.' : 'Hospital reports now show the same rise. Treat this as confirmed.') + lead + '\n\n';
        const message = `${intro}${adv.text}\n\nOpen the dashboard to see the ward's trend.\nSignal date: ${dayToDate(day)}.`;
        if (notify) {
          try { await notify(subject, message); } catch (err) { log.error('notify failed', err); }
        }
        sent.push({ ward: e.ward, syndrome: e.syndrome, onset: e.onset, stage, subject });
      }
    }
    return sent;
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
    const meta = await getMeta();
    if (meta.currentDay >= SEASON.days - 1) throw new HttpError(409, 'The simulated season has ended. Reset to replay it.');
    meta.currentDay += 1;
    await store.putMeta(meta);
    const notified = await notifyNew(meta.currentDay);
    return { notified, state: await state(meta.currentDay) };
  }

  async function setDay(day) {
    if (!Number.isInteger(day)) throw new HttpError(400, 'day must be a whole number');
    const meta = await getMeta();
    meta.currentDay = Math.max(SEASON.firstPlayableDay, clampDay(day));
    await store.putMeta(meta);
    const notified = await notifyNew(meta.currentDay);
    return { notified, state: await state(meta.currentDay) };
  }

  async function addBill({ ward, text, image }, { trusted = true } = {}) {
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
    if (trusted) await store.incrementDay(ward, meta.currentDay, syndromes, items.filter(i => i.rx && i.syndrome).map(i => i.syndrome), pairKeys(syndromes));
    await store.putBill({
      at: new Date().toISOString(), ward, day: meta.currentDay, source,
      medicines: items.map(i => i.generic), syndromes, ...(trusted ? {} : { held: true })
    });
    return {
      ward, day: meta.currentDay, date: dayToDate(meta.currentDay), source, aiUsed,
      linesRead: lines.length, items, syndromes, held: !trusted,
      ignoredLines: lines.length - items.length
    };
  }

  async function advice(ward, syndrome, dayParam, precomputed, { exact = false } = {}) {
    if (!wardById(ward) || !syndromeById(syndrome)) throw new HttpError(400, 'Unknown ward or symptom group');
    const meta = await getMeta();
    const day = clampDay(Math.min(Number.isFinite(dayParam) ? dayParam : meta.currentDay, meta.currentDay));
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
      outbreaks: OUTBREAKS.map(o => ({ ...o, startDate: dayToDate(o.start) })),
      reportingChanges: VOLUME_JUMPS.map(v => ({ ...v, fromDate: dayToDate(v.fromDay) }))
    };
  }

  return { reset, state, advance, setDay, addBill, advice, notifyNew, scenario, getMeta, label };
}
