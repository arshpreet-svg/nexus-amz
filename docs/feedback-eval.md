# Officer feedback loop in simulation

Seasons 301 to 345 are replayed in order. A truthful officer labels every alert real or false. Each season uses per-ward thresholds learned from earlier seasons (Beta prior of 25% false alarms, multiplier clamped to 0.9 to 1.5). Results cover seasons 11 to 45, after ten seasons of labels. The labels are generated from the simulator's own ground truth, so this shows the mechanism, not how officers will really behave. The control column applies the adaptive run's average scale to every ward at once: in the simulator false alarms land on random wards, so any gain beyond the control would be ward-specific learning.

| Noise | Fixed: detected | Fixed: false alarms per season | Adaptive: detected | Adaptive: false alarms per season | Wards adjusted | Mean scale | Control: same scale on every ward, detected | Control: false alarms per season |
|---|---|---|---|---|---|---|---|---|
| Poisson noise (as shipped) | 105/105 | 0.51 | 105/105 | 0.23 | 15 | ×1.26 | 105/105 | 0.09 |
| Moderate | 105/105 | 1.86 | 105/105 | 0.63 | 21 | ×1.31 | 105/105 | 0.4 |
| Heavy | 105/105 | 5.54 | 105/105 | 1.54 | 24 | ×1.42 | 105/105 | 1.17 |
| Severe | 104/105 | 12.49 | 104/105 | 4.4 | 24 | ×1.43 | 100/105 | 4.69 |

## Reading

The feedback loop does reduce false alarms against the fixed threshold with almost no loss of detection. But the control, one scale applied to every ward, does at least as well, so this simulation gives no evidence that learning per ward helps beyond raising thresholds in general. The simulator scatters false alarms randomly across wards; real false alarms may cluster in particular wards (a chemist with irregular reporting, a market area), which is where per-ward learning could matter. That needs real labels from officers. Until then the feature is a tested mechanism and the shipped defaults are unchanged.
