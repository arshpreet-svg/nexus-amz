const $ = id => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, ...children) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const c of children.flat()) if (c) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

const pct = v => `${Math.round(v * 100)}%`;
const frac = r => `${r.found} / ${r.trials}`;

const STYLE = {
  cusum: { color: 'var(--brand)', width: 3.2, dash: '' },
  radar: { color: 'var(--high)', width: 2, dash: '' },
  c2: { color: 'var(--hosp)', width: 2, dash: '6 4' },
  c3: { color: 'var(--alert)', width: 2, dash: '2 4' },
  farrington: { color: 'var(--ink)', width: 1.6, dash: '10 3 2 3' }
};

function table(head, rows, cls = '') {
  return el('div', { class: 'ev-scroll' },
    el('table', { class: `ev-table ${cls}` },
      el('thead', {}, el('tr', {}, head.map(h => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, rows.map(r => el('tr', { class: r.cls || '' }, r.cells.map((c, i) => (i === 0 ? el('th', { scope: 'row', text: c }) : el('td', { text: c }))))))));
}

function curveChart(E, which, host) {
  const data = (E.curves[which] || []).filter(c => c.gates && STYLE[c.method]);
  const W = 640, H = 320, m = { l: 54, r: 18, t: 14, b: 48 }, maxFa = 6;
  const x = v => m.l + Math.min(v, maxFa) / maxFa * (W - m.l - m.r);
  const y = v => m.t + (1 - v) * (H - m.t - m.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'ev-chart', 'aria-label': `Detection rate against false alarms per season for ${data.length} methods. Higher and further left is better.` });
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    root.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: 'var(--line)' }));
    root.append(svg('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 12 }, pct(v)));
  }
  for (let v = 0; v <= maxFa; v++) {
    root.append(svg('line', { x1: x(v), x2: x(v), y1: m.t, y2: H - m.b, stroke: 'var(--line)' }));
    root.append(svg('text', { x: x(v), y: H - m.b + 18, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 12 }, v));
  }
  root.append(svg('text', { x: (m.l + W - m.r) / 2, y: H - 8, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 13 }, 'False alarms per season (24 wards × 6 symptom groups)'));
  root.append(svg('text', { x: 14, y: (m.t + H - m.b) / 2, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 13, transform: `rotate(-90 14 ${(m.t + H - m.b) / 2})` }, 'Hidden outbreaks detected'));
  const order = ['farrington', 'c3', 'c2', 'radar', 'cusum'];
  for (const id of order) {
    const c = data.find(d => d.method === id);
    if (!c) continue;
    const pts = [...c.points].sort((a, b) => a.fa - b.fa || a.det - b.det);
    const keep = pts.filter(p => p.fa <= maxFa);
    const next = pts.find(p => p.fa > maxFa);
    if (next && keep.length) {
      const prev = keep[keep.length - 1], t = (maxFa - prev.fa) / (next.fa - prev.fa);
      keep.push({ fa: maxFa, det: prev.det + t * (next.det - prev.det) });
    }
    if (!keep.length) continue;
    const st = STYLE[id];
    root.append(svg('polyline', { points: keep.map(p => `${x(p.fa).toFixed(1)},${y(p.det).toFixed(1)}`).join(' '), fill: 'none', stroke: st.color, 'stroke-width': st.width, 'stroke-dasharray': st.dash, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }
  host.replaceChildren(root, el('div', { class: 'ev-legend' }, order.map(id => data.find(d => d.method === id)).filter(Boolean).map(c => {
    const st = STYLE[c.method];
    return el('span', {}, svg('svg', { viewBox: '0 0 28 8', width: 28, height: 8, 'aria-hidden': 'true' }, svg('line', { x1: 0, x2: 28, y1: 4, y2: 4, stroke: st.color, 'stroke-width': st.width, 'stroke-dasharray': st.dash })), c.name);
  })));
}

function render(E) {
  const shipped = E.benchmark.find(r => r.shipped), legacy = E.benchmark.find(r => r.legacy);
  const heavyCal = E.calibration.find(c => c.id === 'heavy');
  const heavyV1 = E.stress.find(s => s.id === 'heavy').rows.find(r => r.method === 'radar' && r.retuned);
  const m = E.meta;

  $('proof').replaceChildren(
    el('div', {}, el('b', { text: frac(shipped) }), el('span', { text: `hidden outbreaks flagged in ${shipped.seasons} simulated seasons never used to design the detector (95% interval ${pct(shipped.detLow)} to ${pct(shipped.detHigh)})` })),
    el('div', {}, el('b', { text: `${shipped.meanDelay} days` }), el('span', { text: 'average time from the true start of an outbreak to the alert' })),
    el('div', {}, el('b', { text: `${shipped.meanLead} days` }), el('span', { text: `ahead of simulated hospital reports, assuming hospitals lag ${m.shippedHospitalDelay} days (tested from 3 to 10)` })),
    el('div', {}, el('b', { text: `${shipped.faPerSeason}` }), el('span', { text: 'false alarms per season across 24 wards and 6 symptom groups' })),
    el('div', {}, el('b', { text: `${heavyCal.calibrated.found} / ${heavyCal.calibrated.trials}` }), el('span', { text: `outbreaks flagged under heavy noise after automatic calibration; the previous detector, tuned with labels, found ${heavyV1.retuned.found}` }))
  );

  const body = $('evBody');
  const bench = [shipped, legacy, ...E.benchmark.filter(r => r.gates && ['c2', 'c3', 'farrington'].includes(r.method)), ...E.benchmark.filter(r => r.method === 'cusum' && !r.gates && !r.shipped)];
  const chart = el('div', { class: 'ev-chartbox' });
  const toggles = [['heavy', 'Heavy noise'], ['clean', 'Normal noise']].map(([id, label], i) => el('button', { class: 'chip', type: 'button', 'aria-pressed': String(i === 0), onclick: e => { toggles.forEach(t => t.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); curveChart(E, id, chart); } }, label));
  curveChart(E, 'heavy', chart);

  body.replaceChildren(
    el('div', { class: 'ev-grid' },
      el('div', { class: 'card' },
        el('h3', { text: 'How it compares' }),
        el('p', { class: 'muted ev-sub', text: `Every method gets its own threshold, tuned on seasons ${m.tuneSeeds[0]} to ${m.tuneSeeds[1]} to allow at most ${m.falseAlarmBudget} false alarm per season, then scored on seasons ${m.testSeeds[0]} to ${m.testSeeds[1]}, which were not used for any design decision.` }),
        table(['Method', 'Detected', 'Delay (days)', 'Lead (days)', 'Epidemic days flagged', 'False alarms'], bench.map(r => ({ cls: r.shipped ? 'ev-hl' : '', cells: [r.name, `${frac(r)}`, r.meanDelay, r.meanLead, pct(r.coverage), r.faPerSeason] }))),
        el('p', { class: 'muted ev-sub', text: 'Delay is days from the true outbreak start to the first alert. Lead is days before the simulated hospital series flags the same outbreak. Epidemic days flagged is the share of the outbreak\u2019s peak period during which its alert stays on. Without the ratio and share-of-bills gates, methods either miss outbreaks or alert about a day later at the same false-alarm budget.' })),
      el('div', { class: 'card' },
        el('div', { class: 'card-head' }, el('h3', { text: 'Detection against false alarms' }), el('div', { class: 'chips', role: 'group', 'aria-label': 'Noise level' }, toggles)),
        el('p', { class: 'muted ev-sub', text: 'Each line sweeps one method’s threshold. Higher and further left is better.' }),
        chart)),
    el('div', { class: 'card ev-wide' },
      el('h3', { text: 'Real data is noisier than the simulator, so the threshold calibrates itself' }),
      el('p', { class: 'muted ev-sub', text: 'A fixed threshold tuned on clean data produces many false alarms once counts are overdispersed or chemists report irregularly. The calibrated threshold is chosen from outbreak-free history only, with no outbreak labels.' }),
      table(['Simulated noise', 'Fixed h: detected', 'Fixed h: false alarms', 'Calibrated h', 'Detected', 'False alarms', 'Previous detector, tuned with labels'], E.calibration.map(c => {
        const v1 = c.id === 'clean' ? E.benchmark.find(r => r.method === 'radar' && r.gates && !r.legacy) : E.stress.find(s => s.id === c.id).rows.find(r => r.method === 'radar' && r.retuned)?.retuned;
        return { cells: [c.label.split(':')[0], frac(c.shipped), c.shipped.faPerSeason, c.h, frac(c.calibrated), c.calibrated.faPerSeason, v1 ? frac(v1) : 'n/a'] };
      }))),
    el('div', { class: 'card ev-wide' },
      el('h3', { text: 'Staged alerts: early signal, then confirmation' }),
      el('p', { class: 'muted ev-sub', text: 'An alert starts as an early signal. It becomes confirmed when prescription-only medicines for the same symptom group rise too, or when hospital reports flag it. The prescription channel here is derived by us from each group\u2019s dictionary entries, not measured sales. Dengue and general fever have no prescription-only items.' }),
      table(['', 'True outbreak alerts', 'False alarms'], [
        { cells: [`Alerts in ${E.staging.seasons} held-out seasons`, E.staging.trueEvents, E.staging.falseEvents] },
        { cells: ['Confirmed by prescription sales', `${E.staging.trueRx} (${pct(E.staging.trueRx / E.staging.trueEvents)})`, `${E.staging.falseRx} (${pct(E.staging.falseRx / E.staging.falseEvents)})`] },
        { cells: ['Confirmed by simulated hospital series', E.staging.trueHospital, E.staging.falseHospital] }
      ]),
      el('p', { class: 'muted ev-sub', text: `Prescription confirmation arrives ${E.staging.meanRxLagDays} days after the radar alert on average. The simulated hospital series only reflects planted outbreaks, so it cannot confirm a false alarm by construction. Treat this as a trade-off, not proof.` })),
    el('div', { class: 'card ev-wide' },
      el('h3', { text: 'Why chemist data, and why now' }),
      el('ul', { class: 'ev-limits' },
        el('li', {}, 'A systematic review of drug-sales surveillance found four studies in which over-the-counter sales rose before clinical data (', el('a', { href: 'https://doi.org/10.1186/s12879-014-0604-2', rel: 'noopener', text: 'Pivette et al., BMC Infectious Diseases, 2014' }), ').'),
        el('li', {}, 'In India, dengue case reporting runs from weekly to monthly depending on the programme (', el('a', { href: 'https://doi.org/10.3390/ijerph16040661', rel: 'noopener', text: 'Pilot, Nittas and Murthy, IJERPH, 2019' }), ').'),
        el('li', {}, 'In one western Indian state studied, only 13% of sanctioned district public health laboratories were functional (', el('a', { href: 'https://doi.org/10.3389/fpubh.2026.1809584', rel: 'noopener', text: 'Sanap et al., Frontiers in Public Health, 2026' }), ').'))),
    el('div', { class: 'ev-grid' },
      el('div', { class: 'card' },
        el('h3', { text: 'The lead time depends on an assumption' }),
        el('p', { class: 'muted ev-sub', text: 'The simulator makes hospital reports lag the chemist signal by a fixed number of days. The detection delay does not change, but the lead over hospitals moves with that assumption. Published studies of drug-sales surveillance report sales rising before clinical data, but we have not matched their lead times to Mumbai, so we show the sensitivity instead.' }),
        table(['Assumed hospital lag (days)', 'Mean lead (days)', 'Minimum lead', 'Outbreaks hospitals never flagged'], E.leadSensitivity.map(l => ({ cells: [l.hospitalDelay, l.meanLead, l.minLead, `${l.hospitalMissed} of ${l.trials}`] })))),
      el('div', { class: 'card' },
        el('h3', { text: 'What this evidence does not show' }),
        el('ul', { class: 'ev-limits' },
          el('li', { text: 'All outbreaks, noise and hospital reports are simulated by us. No real chemist or hospital data has been used yet.' }),
          el('li', { text: 'The detector’s statistic is the classic CUSUM. The contribution is the share-of-bills gate and the label-free threshold calibration, not a new statistic.' }),
          el('li', { text: 'The Farrington-style comparator is a simplified implementation, not the reference algorithm.' }),
          el('li', { text: 'The noise levels are our guesses at realistic overdispersion, reporting gaps and demand swings. A pilot with real bills is the next step.' }),
          el('li', { text: `Generated ${m.generatedAt} from commit ${m.commit}. Reproduce with node scripts/evidence.mjs.` }))))
  );
  $('evidence').hidden = false;
}

function renderRealCheck(R) {
  const rows = R.readout.map(r => ({ cells: [r.pair, `\u00d7${r.signalRatio}`, `\u00d7${r.bmc}`, r.note] }));
  $('evBody').append(el('div', { class: 'card ev-wide' },
    el('h3', { text: 'A first look at real data: search interest and rainfall against BMC counts' }),
    el('p', { class: 'muted ev-sub', text: `Exploratory only, retrieved ${R.retrieved}. We tuned nothing to it and it does not validate the detector. It compares the June to July change in Maharashtra search interest and Mumbai rainfall with the BMC monthly counts.` }),
    table(['Pair', 'Signal, July over June', 'BMC, July over June', 'Reading'], rows),
    el('p', { class: 'muted ev-sub' }, `BMC figures: `, el('a', { href: R.bmc.url, rel: 'noopener', text: 'Deccan Herald, 4 Aug 2026' }), `. Searches for "dengue symptoms" and "papaya leaf tablet" were too sparse to use. Rainfall is from a reanalysis archive, not rain gauges. Two monthly points cannot show lead time.`)));
}

fetch('evidence.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : Promise.reject(new Error('missing'))))
  .then(E => { render(E); return fetch('realcheck.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(R => { if (R) renderRealCheck(R); }).catch(() => {}); })
  .catch(() => {
    $('proof')?.remove();
    $('evBody').replaceChildren(el('div', { class: 'card empty' }, el('b', { text: 'Evaluation data not available' }), el('span', { text: 'Run node scripts/evidence.mjs to generate it.' })));
  });
