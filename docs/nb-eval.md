# Negative-binomial dispersion in the CUSUM (experiment)

Both detectors are tuned on seeds 1 to 15 to at most 1 false alarm per season and scored on held-out seeds 301 to 345. The experimental detector replaces the 14-day sample standard deviation with sqrt(mean + phi x mean squared), where phi is one value pooled across all wards and symptom groups from 10 outbreak-free history seasons (no outbreak labels). This is partial pooling in its simplest form.

| Noise | Pooled phi | Shipped CUSUM | CUSUM + pooled NB dispersion |
|---|---|---|---|
| Poisson noise (as shipped) | 0.0243 | 135/135 (h 8), delay 5.8, 0.6 FA | 135/135 (h 8), delay 5.8, 0.67 FA |
| Moderate | 0.1193 | 135/135 (h 10), delay 6.2, 0.44 FA | 135/135 (h 10), delay 6.2, 0.53 FA |
| Heavy | 0.3348 | 133/135 (h 12), delay 6.6, 0.84 FA | 133/135 (h 11), delay 6.5, 1 FA |
| Severe | 0.6949 | 120/135 (h 16), delay 7.4, 1 FA | 118/135 (h 15), delay 7.4, 0.49 FA |
| Only overdispersed counts (negative binomial) | 0.1292 | 135/135 (h 10), delay 6.1, 0.53 FA | 135/135 (h 9), delay 6, 0.64 FA |
| Only shared daily volume swings (20%) | 0.0656 | 135/135 (h 8), delay 5.9, 1.02 FA | 135/135 (h 9), delay 6.1, 0.49 FA |
| Only per-group demand swings, e.g. promotions (20%) | 0.0628 | 135/135 (h 9), delay 5.9, 0.6 FA | 135/135 (h 9), delay 6, 0.71 FA |
| Only reporting gaps on 15% of days | 0.1336 | 135/135 (h 8), delay 5.8, 0.98 FA | 135/135 (h 9), delay 6, 0.8 FA |

## Reading

The pooled-dispersion detector matches the shipped CUSUM within the noise of a 135-outbreak test: it is slightly better on some scenarios and slightly worse on others, and under severe noise it flags two fewer outbreaks. It does not justify replacing the shipped detector, so the shipped detector is unchanged. The extra parameter phi is estimated label-free, so it could be kept as an option once real data exist.
