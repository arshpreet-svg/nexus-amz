const H = await import('../backend/src/eval/harness.mjs');
const { methodById } = await import('../backend/src/eval/methods.mjs');
const { CUSUM_H } = await import('../backend/src/core/detect.mjs');
const N = Number(process.argv[2] || 45);
const FIRST = Number(process.argv[3] || 301);
const r = H.runConfig(H.prepareSeasons(H.range(FIRST, FIRST + N - 1)), methodById('cusum'), CUSUM_H, true);
console.log(JSON.stringify({
  seasons: N,
  firstSeed: FIRST,
  outbreaksCaught: `${r.found}/${r.trials}`,
  avgDetectionDelayDays: r.meanDelay,
  avgLeadOverSimulatedHospitalsDays: r.meanLead,
  minLeadDays: r.minLead,
  falseAlarmsPerSeason: r.faPerSeason,
  alarmsFromReportingJumpPerSeason: r.jumpPerSeason
}, null, 2));
