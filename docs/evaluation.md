# Evaluation report

Generated 2026-12-13 at commit 8fd9512 plus uncommitted changes. Tuning seeds 1 to 15, development seeds 16 to 45 (used while designing the detector), selection seeds 101 to 145 (used once to choose the detector family), final test seeds 301 to 345. False-alarm budget 1 per season. All results are from the simulator in backend/src/core/simulate.mjs. Re-run with `node scripts/evidence.mjs`.

## Benchmark on the shipped (Poisson) noise

| Method | Threshold | Detected (95% CI) | Mean delay from start (days) | Mean lead over hospitals (days) | Epidemic days flagged | False alarms per season | False alarms per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 72% | 0.6 | 0.09 | 0.13 |
| Radar v2 (CUSUM) (no gates) | 16 | 134/135 (96% to 100%) | 7.2 | 5.8 | 69% | 0.76 | 0.12 | 0.76 |
| Radar v1 (z-score) | 4.5 | 135/135 (97% to 100%) | 5.6 | 7.4 | 59% | 1.04 | 0.16 | 0.11 |
| Radar v1 (z-score) (no gates) | 6 | 124/135 (86% to 95%) | 6.1 | 7 | 33% | 0.56 | 0.09 | 0.42 |
| Radar v1 + persistence | 3.5 | 134/135 (96% to 100%) | 5.8 | 7.3 | 67% | 0.89 | 0.14 | 0.18 |
| Radar v1 + persistence (no gates) | 4.5 | 134/135 (96% to 100%) | 6 | 7.1 | 56% | 0.98 | 0.15 | 0.67 |
| EARS C2 | 2.5 | 133/135 (95% to 100%) | 5.7 | 7.4 | 25% | 1.2 | 0.19 | 0.09 |
| EARS C2 (no gates) | 4 | 104/135 (69% to 83%) | 6.1 | 6.9 | 12% | 1.02 | 0.16 | 0.58 |
| EARS C3 | 6 | 130/135 (92% to 98%) | 6.1 | 7 | 27% | 0.87 | 0.14 | 0.09 |
| EARS C3 (no gates) | 8 | 104/135 (69% to 83%) | 6.7 | 6.5 | 17% | 0.53 | 0.08 | 0.31 |
| Farrington-style | 2.5 | 94/135 (61% to 77%) | 5.5 | 7.4 | 11% | 0.71 | 0.11 | 0.04 |
| Farrington-style (no gates) | 4 | 45/135 (26% to 42%) | 6 | 6.4 | 4% | 0.42 | 0.07 | 0.38 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 72% | 0.6 | 0.09 | 0.13 |
| Radar v1 as previously shipped (z = 5) | 5 | 134/135 (96% to 100%) | 5.8 | 7.3 | 51% | 0.53 | 0.08 | 0.09 |

## Moderate: overdispersed counts, 10% day effects, 5% reporting gaps

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.8 | 7.2 | 73% | 1.69 | 0.27 | 0.33 |
| Radar v2 (CUSUM) (no gates) | 16 | 134/135 (96% to 100%) | 7.3 | 5.7 | 70% | 0.36 | 0.06 | 0.36 |
| Radar v1 (z-score) | 4.5 | 134/135 (96% to 100%) | 5.7 | 7.3 | 58% | 2.6 | 0.41 | 0.29 |
| Radar v1 + persistence | 3.5 | 135/135 (97% to 100%) | 5.8 | 7.2 | 69% | 1.8 | 0.28 | 0.2 |
| EARS C2 | 2.5 | 132/135 (94% to 99%) | 5.7 | 7.4 | 25% | 2.62 | 0.41 | 0.16 |
| EARS C3 | 6 | 134/135 (96% to 100%) | 6.1 | 6.9 | 27% | 2.29 | 0.36 | 0.13 |
| Farrington-style | 2.5 | 99/135 (65% to 80%) | 5.7 | 7.2 | 11% | 1.93 | 0.31 | 0.09 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.8 | 7.2 | 73% | 1.69 | 0.27 | 0.33 |
| Radar v1 as previously shipped (z = 5) | 5 | 134/135 (96% to 100%) | 5.9 | 7.1 | 50% | 1.64 | 0.26 | 0.18 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 10 | 135/135 (97% to 100%) | 6.2 | 6.9 | 68% | 0.44 | 0.07 | 0.18 |
| Radar v2 (CUSUM) (no gates) | 14 | 135/135 (97% to 100%) | 6.9 | 6.1 | 74% | 0.67 | 0.11 | 0.67 |
| Radar v1 (z-score) | 5.5 | 134/135 (96% to 100%) | 6 | 7 | 42% | 0.82 | 0.13 | 0.16 |
| Radar v1 + persistence | 4 | 134/135 (96% to 100%) | 5.9 | 7.1 | 63% | 1.11 | 0.18 | 0.16 |
| EARS C2 | 3.5 | 122/135 (84% to 94%) | 6.2 | 6.9 | 16% | 1.16 | 0.18 | 0.11 |
| EARS C3 | 8 | 117/135 (80% to 91%) | 6.5 | 6.6 | 18% | 0.8 | 0.13 | 0.11 |
| Farrington-style | 3 | 88/135 (57% to 73%) | 5.8 | 7.2 | 9% | 0.8 | 0.13 | 0.07 |

## Heavy: strong overdispersion, 20% day effects, 15% reporting gaps

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.9 | 7.1 | 73% | 5.64 | 0.89 | 0.58 |
| Radar v2 (CUSUM) (no gates) | 16 | 130/135 (92% to 98%) | 7.4 | 5.6 | 67% | 0.42 | 0.07 | 0.29 |
| Radar v1 (z-score) | 4.5 | 133/135 (95% to 100%) | 5.7 | 7.3 | 54% | 7.47 | 1.18 | 0.6 |
| Radar v1 + persistence | 3.5 | 134/135 (96% to 100%) | 5.8 | 7.1 | 67% | 6.6 | 1.04 | 0.51 |
| EARS C2 | 2.5 | 130/135 (92% to 98%) | 5.8 | 7.2 | 22% | 6.82 | 1.08 | 0.42 |
| EARS C3 | 6 | 126/135 (88% to 96%) | 6.1 | 7 | 25% | 8.76 | 1.38 | 0.53 |
| Farrington-style | 2.5 | 91/135 (59% to 75%) | 5.7 | 7.2 | 11% | 4.8 | 0.76 | 0.38 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.9 | 7.1 | 73% | 5.64 | 0.89 | 0.58 |
| Radar v1 as previously shipped (z = 5) | 5 | 128/135 (90% to 97%) | 5.8 | 7.2 | 45% | 4.78 | 0.75 | 0.47 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 12 | 133/135 (95% to 100%) | 6.6 | 6.4 | 62% | 0.84 | 0.13 | 0.29 |
| Radar v2 (CUSUM) (no gates) | 14 | 133/135 (95% to 100%) | 7.1 | 6 | 71% | 0.84 | 0.13 | 0.58 |
| Radar v1 (z-score) | 7 | 100/135 (66% to 81%) | 6.2 | 6.8 | 17% | 0.89 | 0.14 | 0.22 |
| Radar v1 + persistence | 5 | 121/135 (83% to 94%) | 6.2 | 6.9 | 38% | 1.58 | 0.25 | 0.24 |
| EARS C2 | 4 | 98/135 (65% to 79%) | 5.9 | 7 | 10% | 2.2 | 0.35 | 0.16 |
| EARS C3 | 10 | 85/135 (55% to 71%) | 6.5 | 6.5 | 10% | 1.31 | 0.21 | 0.09 |
| Farrington-style | 3.5 | 62/135 (38% to 54%) | 6.1 | 6.6 | 5% | 1.09 | 0.17 | 0.13 |

## Severe: 30% day effects, 25% reporting gaps

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 133/135 (95% to 100%) | 6 | 7.1 | 68% | 12.62 | 1.99 | 1.13 |
| Radar v2 (CUSUM) (no gates) | 16 | 122/135 (84% to 94%) | 7.4 | 5.7 | 61% | 1.49 | 0.23 | 0.2 |
| Radar v1 (z-score) | 4.5 | 127/135 (89% to 97%) | 5.9 | 7.1 | 49% | 15.09 | 2.38 | 0.96 |
| Radar v1 + persistence | 3.5 | 131/135 (93% to 99%) | 5.8 | 7.2 | 60% | 15.8 | 2.49 | 0.96 |
| EARS C2 | 2.5 | 119/135 (82% to 93%) | 5.7 | 7.3 | 20% | 10.64 | 1.68 | 0.69 |
| EARS C3 | 6 | 116/135 (79% to 91%) | 6.1 | 6.9 | 23% | 19.82 | 3.13 | 1.02 |
| Farrington-style | 2.5 | 83/135 (53% to 69%) | 5.7 | 7.2 | 9% | 7.42 | 1.17 | 0.47 |
| Radar v2 as shipped (h = 8) | 8 | 133/135 (95% to 100%) | 6 | 7.1 | 68% | 12.62 | 1.99 | 1.13 |
| Radar v1 as previously shipped (z = 5) | 5 | 123/135 (85% to 95%) | 6 | 7.1 | 42% | 11.38 | 1.8 | 0.84 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 16 | 120/135 (82% to 93%) | 7.4 | 5.7 | 44% | 1 | 0.16 | 0.09 |
| Radar v2 (CUSUM) (no gates) | 18 | 118/135 (81% to 92%) | 7.9 | 5.2 | 55% | 0.82 | 0.13 | 0.11 |
| Radar v1 (z-score) | 10 | 45/135 (26% to 42%) | 6.3 | 6.9 | 4% | 0.62 | 0.1 | 0.04 |
| Radar v1 + persistence | 8 | 56/135 (34% to 50%) | 6.1 | 7.1 | 7% | 0.69 | 0.11 | 0.04 |
| EARS C2 | 7 | 25/135 (13% to 26%) | 6.2 | 6.7 | 2% | 0.58 | 0.09 | 0 |
| EARS C3 | 20 | 8/135 (3% to 11%) | 5.9 | 7.3 | 1% | 0.36 | 0.06 | 0.02 |
| Farrington-style | 5 | 8/135 (3% to 11%) | 6 | 6.6 | 1% | 0.33 | 0.05 | 0.02 |

## Only overdispersed counts (negative binomial)

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 72% | 1.67 | 0.26 | 0.24 |
| Radar v2 (CUSUM) (no gates) | 16 | 134/135 (96% to 100%) | 7.3 | 5.7 | 69% | 0.38 | 0.06 | 0.38 |
| Radar v1 (z-score) | 4.5 | 135/135 (97% to 100%) | 5.7 | 7.3 | 59% | 2.42 | 0.38 | 0.2 |
| Radar v1 + persistence | 3.5 | 134/135 (96% to 100%) | 5.8 | 7.2 | 67% | 1.84 | 0.29 | 0.2 |
| EARS C2 | 2.5 | 131/135 (93% to 99%) | 5.8 | 7.3 | 24% | 2.53 | 0.4 | 0.27 |
| EARS C3 | 6 | 128/135 (90% to 97%) | 6.2 | 6.8 | 25% | 2.33 | 0.37 | 0.11 |
| Farrington-style | 2.5 | 101/135 (67% to 81%) | 5.6 | 7.4 | 11% | 1.62 | 0.26 | 0.13 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 72% | 1.67 | 0.26 | 0.24 |
| Radar v1 as previously shipped (z = 5) | 5 | 134/135 (96% to 100%) | 5.8 | 7.2 | 49% | 1.51 | 0.24 | 0.13 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 10 | 135/135 (97% to 100%) | 6.1 | 6.9 | 67% | 0.53 | 0.08 | 0.09 |
| Radar v2 (CUSUM) (no gates) | 15 | 134/135 (96% to 100%) | 7.1 | 6 | 71% | 0.73 | 0.12 | 0.67 |
| Radar v1 (z-score) | 6 | 122/135 (84% to 94%) | 6.1 | 7 | 30% | 0.42 | 0.07 | 0.02 |
| Radar v1 + persistence | 4.5 | 131/135 (93% to 99%) | 6.1 | 6.9 | 53% | 0.47 | 0.07 | 0.04 |
| EARS C2 | 4 | 100/135 (66% to 81%) | 6 | 7.1 | 12% | 0.64 | 0.1 | 0.02 |
| EARS C3 | 8 | 109/135 (73% to 87%) | 6.4 | 6.6 | 17% | 0.6 | 0.09 | 0.07 |
| Farrington-style | 3 | 80/135 (51% to 67%) | 5.7 | 7.3 | 8% | 0.71 | 0.11 | 0.04 |

## Only shared daily volume swings (20%)

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.9 | 7.2 | 72% | 1.02 | 0.16 | 0.16 |
| Radar v2 (CUSUM) (no gates) | 16 | 135/135 (97% to 100%) | 7.3 | 5.8 | 70% | 0.56 | 0.09 | 0.53 |
| Radar v1 (z-score) | 4.5 | 135/135 (97% to 100%) | 5.7 | 7.3 | 60% | 1.64 | 0.26 | 0.18 |
| Radar v1 + persistence | 3.5 | 134/135 (96% to 100%) | 6 | 7 | 67% | 1.16 | 0.18 | 0.16 |
| EARS C2 | 2.5 | 135/135 (97% to 100%) | 5.9 | 7.1 | 24% | 1.67 | 0.26 | 0.09 |
| EARS C3 | 6 | 130/135 (92% to 98%) | 6.2 | 6.9 | 26% | 0.89 | 0.14 | 0.02 |
| Farrington-style | 2.5 | 96/135 (63% to 78%) | 5.7 | 7.4 | 11% | 1.11 | 0.18 | 0.07 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.9 | 7.2 | 72% | 1.02 | 0.16 | 0.16 |
| Radar v1 as previously shipped (z = 5) | 5 | 132/135 (94% to 99%) | 5.9 | 7.1 | 50% | 0.78 | 0.12 | 0.09 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.9 | 7.2 | 72% | 1.02 | 0.16 | 0.16 |
| Radar v2 (CUSUM) (no gates) | 16 | 135/135 (97% to 100%) | 7.3 | 5.8 | 70% | 0.56 | 0.09 | 0.53 |
| Radar v1 (z-score) | 5 | 132/135 (94% to 99%) | 5.9 | 7.1 | 50% | 0.78 | 0.12 | 0.09 |
| Radar v1 + persistence | 3.5 | 134/135 (96% to 100%) | 6 | 7 | 67% | 1.16 | 0.18 | 0.16 |
| EARS C2 | 3 | 127/135 (89% to 97%) | 6 | 7.1 | 20% | 1.11 | 0.18 | 0.07 |
| EARS C3 | 8 | 111/135 (75% to 88%) | 6.5 | 6.5 | 18% | 0.27 | 0.04 | 0.02 |
| Farrington-style | 3 | 83/135 (53% to 69%) | 5.8 | 7.2 | 9% | 0.38 | 0.06 | 0 |

## Only per-group demand swings, e.g. promotions (20%)

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 73% | 1.09 | 0.17 | 0.27 |
| Radar v2 (CUSUM) (no gates) | 16 | 135/135 (97% to 100%) | 7.3 | 5.8 | 70% | 0.56 | 0.09 | 0.56 |
| Radar v1 (z-score) | 4.5 | 135/135 (97% to 100%) | 5.5 | 7.5 | 63% | 2.24 | 0.35 | 0.31 |
| Radar v1 + persistence | 3.5 | 135/135 (97% to 100%) | 5.7 | 7.3 | 70% | 1.42 | 0.22 | 0.33 |
| EARS C2 | 2.5 | 133/135 (95% to 100%) | 5.7 | 7.4 | 25% | 2.07 | 0.33 | 0.2 |
| EARS C3 | 6 | 127/135 (89% to 97%) | 6 | 7 | 27% | 1.4 | 0.22 | 0.24 |
| Farrington-style | 2.5 | 103/135 (68% to 83%) | 5.6 | 7.2 | 12% | 1.42 | 0.22 | 0.16 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 73% | 1.09 | 0.17 | 0.27 |
| Radar v1 as previously shipped (z = 5) | 5 | 135/135 (97% to 100%) | 5.8 | 7.2 | 54% | 1.13 | 0.18 | 0.29 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 9 | 135/135 (97% to 100%) | 5.9 | 7.1 | 71% | 0.6 | 0.09 | 0.27 |
| Radar v2 (CUSUM) (no gates) | 18 | 134/135 (96% to 100%) | 7.7 | 5.3 | 66% | 0.29 | 0.05 | 0.29 |
| Radar v1 (z-score) | 5.5 | 130/135 (92% to 98%) | 5.9 | 7.1 | 43% | 0.62 | 0.1 | 0.24 |
| Radar v1 + persistence | 4 | 135/135 (97% to 100%) | 5.9 | 7.1 | 66% | 0.8 | 0.13 | 0.2 |
| EARS C2 | 3 | 125/135 (87% to 96%) | 5.8 | 7.2 | 21% | 1.38 | 0.22 | 0.16 |
| EARS C3 | 8 | 110/135 (74% to 87%) | 6.6 | 6.4 | 17% | 0.4 | 0.06 | 0.07 |
| Farrington-style | 2.5 | 103/135 (68% to 83%) | 5.6 | 7.2 | 12% | 1.42 | 0.22 | 0.16 |

## Only reporting gaps on 15% of days

Thresholds frozen from the clean tuning.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 73% | 0.98 | 0.15 | 0.13 |
| Radar v2 (CUSUM) (no gates) | 16 | 134/135 (96% to 100%) | 7.3 | 5.7 | 68% | 0.07 | 0.01 | 0.07 |
| Radar v1 (z-score) | 4.5 | 134/135 (96% to 100%) | 5.6 | 7.4 | 61% | 1.53 | 0.24 | 0.22 |
| Radar v1 + persistence | 3.5 | 135/135 (97% to 100%) | 5.7 | 7.3 | 71% | 1.62 | 0.26 | 0.29 |
| EARS C2 | 2.5 | 135/135 (97% to 100%) | 5.7 | 7.4 | 25% | 2.38 | 0.38 | 0.13 |
| EARS C3 | 6 | 129/135 (91% to 98%) | 6.2 | 6.9 | 26% | 1.56 | 0.25 | 0.13 |
| Farrington-style | 2.5 | 91/135 (59% to 75%) | 5.4 | 7.4 | 11% | 1.22 | 0.19 | 0.07 |
| Radar v2 as shipped (h = 8) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 73% | 0.98 | 0.15 | 0.13 |
| Radar v1 as previously shipped (z = 5) | 5 | 133/135 (95% to 100%) | 5.8 | 7.2 | 52% | 0.69 | 0.11 | 0.11 |

Retuned to the same budget on this noise.

| Method | Threshold | Detected (95% CI) | Mean delay | Mean lead | Epidemic days flagged | False alarms per season | Per 1000 tests | Alarms in Kurla |
|---|---|---|---|---|---|---|---|---|
| Radar v2 (CUSUM) | 8 | 135/135 (97% to 100%) | 5.8 | 7.3 | 73% | 0.98 | 0.15 | 0.13 |
| Radar v2 (CUSUM) (no gates) | 13 | 135/135 (97% to 100%) | 6.7 | 6.4 | 74% | 0.56 | 0.09 | 0.4 |
| Radar v1 (z-score) | 4.5 | 134/135 (96% to 100%) | 5.6 | 7.4 | 61% | 1.53 | 0.24 | 0.22 |
| Radar v1 + persistence | 4 | 135/135 (97% to 100%) | 5.9 | 7.2 | 64% | 0.84 | 0.13 | 0.18 |
| EARS C2 | 3 | 130/135 (92% to 98%) | 5.9 | 7.1 | 20% | 1.31 | 0.21 | 0.11 |
| EARS C3 | 6 | 129/135 (91% to 98%) | 6.2 | 6.9 | 26% | 1.56 | 0.25 | 0.13 |
| Farrington-style | 2.5 | 91/135 (59% to 75%) | 5.4 | 7.4 | 11% | 1.22 | 0.19 | 0.07 |

## Label-free threshold calibration

The threshold h is calibrated on 10 outbreak-free history seasons of the same noise (seeds 201 to 210) so that history yields at most 1 false alert per season. No outbreak labels are used.

| Noise | Calibrated h | History alerts per season | Detected (calibrated) | False alarms (calibrated) | Detected (h = 8) | False alarms (h = 8) | Oracle h | Detected (oracle) | False alarms (oracle) |
|---|---|---|---|---|---|---|---|---|---|
| Poisson noise (as shipped) | 7 | 0.6 | 135/135 | 1.04 | 135/135 | 0.6 | 8 | 135/135 | 0.6 |
| Moderate: overdispersed counts, 10% day effects, 5% reporting gaps | 9 | 0.4 | 135/135 | 0.82 | 135/135 | 1.69 | 10 | 135/135 | 0.44 |
| Heavy: strong overdispersion, 20% day effects, 15% reporting gaps | 12 | 0.5 | 133/135 | 0.84 | 135/135 | 5.64 | 12 | 133/135 | 0.84 |
| Severe: 30% day effects, 25% reporting gaps | 16 | 0.7 | 120/135 | 1 | 133/135 | 12.62 | 16 | 120/135 | 1 |
| Only overdispersed counts (negative binomial) | 10 | 0.7 | 135/135 | 0.53 | 135/135 | 1.67 | 10 | 135/135 | 0.53 |
| Only shared daily volume swings (20%) | 10 | 0.5 | 135/135 | 0.27 | 135/135 | 1.02 | 8 | 135/135 | 1.02 |
| Only per-group demand swings, e.g. promotions (20%) | 10 | 0.6 | 135/135 | 0.33 | 135/135 | 1.09 | 9 | 135/135 | 0.6 |
| Only reporting gaps on 15% of days | 8 | 0.5 | 135/135 | 0.98 | 135/135 | 0.98 | 8 | 135/135 | 0.98 |

## Sensitivity to the assumed hospital delay

| Hospital delay (days) | Radar mean delay from start | Hospital mean delay from start | Mean lead | Minimum lead | Outbreaks hospitals never flagged |
|---|---|---|---|---|---|
| 3 | 5.8 | 9.1 | 3.4 | -1 | 2 |
| 5 | 5.8 | 11.1 | 5.3 | 1 | 9 |
| 7 | 5.8 | 13.1 | 7.3 | 2 | 7 |
| 10 | 5.8 | 16.3 | 10.5 | 5 | 3 |

## Staged alerts: prescription confirmation

The simulator derives a prescription channel by thinning each symptom group's count by the share of prescription-only items among that group's dictionary entries (gastro 0.444, dengue 0, lepto 1, malaria 1, fever 0, respiratory 0.333). This share is our modelling assumption, not measured sales. Dengue and general fever have no prescription-only items, so they can only be confirmed by hospital reports. An alert counts as prescription-confirmed when the same CUSUM detector alerts on the prescription channel for that ward and group.

| | True outbreak alerts | False alarms |
|---|---|---|
| Alerts in 45 held-out seasons | 151 | 27 |
| Confirmed by prescription sales | 89 (59%) | 6 (22%) |
| Confirmed by simulated hospital series | 140 | 0 |
| Confirmed by either | 145 | 6 |

Mean prescription confirmation lag after the radar alert: 0.5 days. Mean lead over the hospital series: 7.1 days.

Read this as a trade-off only. The simulator's hospital series reflects only the planted outbreaks, so it can never confirm a false alarm by construction; that column is not evidence of hospital accuracy. Whether prescription confirmation filters real false alarms depends on real prescription data, which we do not have.
