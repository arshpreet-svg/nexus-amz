const sim = await import('../backend/src/core/simulate.mjs');
const { analyze } = await import('../backend/src/core/detect.mjs');
const N = Number(process.argv[2] || 30);
const demoSeed = sim.SEASON.seed;
let found = 0, falseAlarms = 0, volumeAlarms = 0;
const leads = [];
for (let seed = 1; seed <= N; seed++) {
  sim.SEASON.seed = seed;
  const R = analyze(sim.generateSeason(), sim.SEASON.days - 1, sim.hospitalCases);
  for (const o of sim.OUTBREAKS) {
    const e = R.events.find(e => e.ward === o.ward && e.syndrome === o.syndrome && e.onset >= o.start);
    if (e) { found++; if (e.lead != null) leads.push(e.lead); }
  }
  for (const e of R.events) {
    const real = sim.OUTBREAKS.some(o => o.ward === e.ward && (o.syndrome === e.syndrome || o.also[e.syndrome]));
    if (!real) falseAlarms++;
    if (sim.VOLUME_JUMPS.some(v => v.ward === e.ward)) volumeAlarms++;
  }
}
sim.SEASON.seed = demoSeed;
const mean = leads.reduce((a, b) => a + b, 0) / leads.length;
console.log(JSON.stringify({
  seasons: N,
  outbreaksCaught: `${found}/${N * sim.OUTBREAKS.length}`,
  avgWarningDays: +mean.toFixed(1),
  minWarningDays: Math.min(...leads),
  falseAlarmsPerSeason: +(falseAlarms / N).toFixed(2),
  alarmsFromReportingJump: volumeAlarms
}, null, 2));
