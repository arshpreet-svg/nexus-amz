# Cases-averted estimator: behaviour and sanity check

The estimator is a stylised growth model, not a forecast. Cases grow at a daily rate estimated from the alert's ratio (ln of the ratio over 9 days, capped between 3% and 30% a day). A response that takes 2 days to organise then slows growth in proportion to its effectiveness over 3 days, and under full control spread would fall 5% a day. Every one of those numbers is an assumption, shown on the dashboard.

Projected fall in cases over 42 days from the start of the outbreak, if action begins N days earlier:

| Alert ratio | Response slows spread by | 3 days earlier | 7 days earlier | 14 days earlier |
|---|---|---|---|---|
| 2.5 | 20% | 8% | 18% | 32% |
| 2.5 | 40% | 15% | 32% | 52% |
| 2.5 | 70% | 23% | 45% | 68% |
| 4 | 20% | 11% | 24% | 42% |
| 4 | 40% | 21% | 42% | 65% |
| 4 | 70% | 31% | 58% | 81% |
| 6 | 20% | 14% | 29% | 50% |
| 6 | 40% | 25% | 49% | 74% |
| 6 | 70% | 38% | 67% | 88% |

## Sanity check, not calibration

A published Cairns simulation reports that starting vector control two weeks sooner cut median dengue cases by about half. For 14 days earlier our table gives 32% to 88%, depending on ratio and effectiveness, which is the same order of magnitude. No parameter was adjusted to match it. Other published models (Chaozhou, Lodi) differ in setting and intervention, and none gives a general rule per day of delay.

## Limits

The model has one population, no mosquito or water-source dynamics, and a response effect we cannot measure. Treat the percentage as showing why timing matters, not as a prediction for a ward. Dashboard wording says projected cases, never lives saved.
