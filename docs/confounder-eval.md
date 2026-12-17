# Confounder flags: what they catch in simulation

Each alert carries flags for festival or holiday days, several symptom groups rising together, and a change in the number of reporting chemists. A flag never suppresses an alert; it tells the officer to check the data first. This table measures, on 45 fresh simulated seasons (seeds 401 to 445, not used to tune anything), how often each flag is raised on alerts that match a simulated outbreak and on alerts that do not.

The unreliable-lines flag (medicine names the dictionary could not match) is not simulated, because the simulator produces no bill text; it is covered by a unit test instead.

Simulator only. The simulated season runs 2026-06-10 to 2026-08-08, so only one calendar entry (Moharum, 26 Jun 2026) can fall inside it.

| Noise scenario | Alerts matching an outbreak | Flagged | Alerts not matching an outbreak (false alarms) | Flagged | False alarms per season, all | False alarms per season, unflagged only |
|---|---|---|---|---|---|---|
| Poisson noise (as shipped) | 146 | 1% | 23 | 35% | 0.51 | 0.33 |
| Only per-group demand swings, e.g. promotions (20%) | 145 | 2% | 54 | 13% | 1.20 | 1.04 |
| Only shared daily volume swings (20%) | 145 | 1% | 35 | 6% | 0.78 | 0.73 |
| Heavy: strong overdispersion, 20% day effects, 15% reporting gaps | 157 | 9% | 214 | 12% | 4.76 | 4.18 |

By flag:

- Poisson noise (as shipped): festival on 0 true and 0 false alerts; broad_rise on 2 true and 1 false alerts; chemist_change on 0 true and 8 false alerts
- Only per-group demand swings, e.g. promotions (20%): festival on 0 true and 0 false alerts; broad_rise on 3 true and 4 false alerts; chemist_change on 0 true and 7 false alerts
- Only shared daily volume swings (20%): festival on 0 true and 0 false alerts; broad_rise on 2 true and 1 false alerts; chemist_change on 0 true and 2 false alerts
- Heavy: strong overdispersion, 20% day effects, 15% reporting gaps: festival on 0 true and 0 false alerts; broad_rise on 14 true and 17 false alerts; chemist_change on 0 true and 17 false alerts

## Reading

The chemist-change flag separates cleanly here only because the one coverage change in the simulator is the Kurla reporting jump, which the simulator treats as a non-outbreak by construction; that is a built-in match, not evidence about real chemists. The festival flag never fires because the simulated season holds no listed date in an alert window. The several-groups flag is weak: in the heavy-noise scenario it is raised about as often on true outbreaks as on false alarms. A flag is useful only if it is raised on false alarms more often than on true outbreaks. Where the two flagged shares are similar, the flag is not discriminating and officers should not read it as a verdict. Flags never remove an alert, so every number above is about how an officer might prioritise, not about what the detector reports.

Not covered: lagged official counts as a covariate, which needs real BMC counts (see `docs/confounders.md`).
