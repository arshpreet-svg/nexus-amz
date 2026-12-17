# Open evaluation kit

Anyone can rerun the detector evaluation, or score a different detector on the same simulated seasons, without AWS and without any real data.

## Rerun our numbers

```
cd backend && npm install && cd ..
node scripts/validate.mjs 45 301
```

This runs seasons with seeds 301 to 345 and prints how many hidden outbreaks the detector flagged, the average delay, the lead over a simulated hospital series, and false alarms per season. The same command runs in `.github/workflows/ci.yml` on every push.

## Held-out seeds

Thresholds were chosen on other seeds. The seed ranges already used by each script are listed below. Use a range not in this list if you want a fresh test.

| Seeds | Used for |
| --- | --- |
| 301 to 345 | headline validation (`scripts/validate.mjs`) |
| 401 to 445 | confounder scenarios (`scripts/confounder-eval.mjs`) |

Other scripts in `scripts/` state their own seed ranges in their output files in `docs/`.

## Score your own detector

The harness in `backend/src/eval/harness.mjs` builds seasons with `prepareSeasons(seeds)` and scores a detector with `runConfig(seasons, method, theta, gates)`. A method is an object from `backend/src/eval/methods.mjs`; copy one, change how it turns a daily count series into a level (`normal`, `watch`, `alert`, `high`), and register it. The scored outputs are outbreaks caught, delay in days, lead over the simulated hospital series, and false alarms per season.

## What this kit does not show

- The seasons are simulated. The outbreak shapes, the 7-day hospital lag and the noise are our assumptions, written in `backend/src/core/simulate.mjs`.
- Passing here says nothing about real chemist bills. The only checks on real data are `docs/real-sales-check.md` (false alarms on a public pharmacy sales set) and `docs/injection-eval.md` (artificial outbreaks added to that set).
- No real bill has been read by the OCR step. See `docs/ocr-eval.md`.
