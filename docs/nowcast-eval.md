# Hospital-load nowcast (experiment)

For each planted outbreak series in 45 held-out seasons, and for forecast origins on days 26 to 50, the nowcast learns the lag between chemist counts and hospital cases from data up to the origin (it is not told the lag), fits a line, and forecasts hospital cases for the next 1 to 3 days with an 80% interval. Baseline: the mean of the last 7 hospital days.

| Measure | Result |
|---|---|
| Forecasts scored | 7590 |
| Fits where the learned lag equals the simulator's 7 days | 476 of 2530 (19%) |
| Fits where the learned lag is within 2 days of it | 1661 of 2530 (66%) |
| Origins skipped (no clear relationship yet) | 845 |
| Mean absolute error, nowcast | 1.57 cases per day |
| Mean absolute error, 7-day mean | 2.02 cases per day |
| Share of actual values inside the 80% interval | 60% |

## Reading

The nowcast beats the 7-day mean on average error, but not by a wide margin, and its nominal 80% interval covers only about 60% of outcomes, so the intervals are too narrow and should not be shown to officers as they are. The learned lag is often wrong: an outbreak ramps smoothly, so neighbouring lags correlate almost equally well and the best one is unstable. This test is also circular, because the simulator builds hospital cases as a baseline plus 0.45 times the chemist outbreak excess delayed by a fixed 7 days. With that advantage the result is modest, so we expect real data to be harder. The module is a tested experiment, is not wired into the dashboard, and makes no claim about Mumbai.