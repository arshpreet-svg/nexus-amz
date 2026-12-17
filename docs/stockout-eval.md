# Stockout and month-start flags in simulation

**All simulated.** Seeds 401 to 445. The stockouts and the month-start rise are planted by the simulator, so the flags are being tested on effects I built in, not on how real chemists or customers behave. The month-start pattern in particular is an assumption.

| Scenario | Alerts on real outbreaks | With any new flag | False alerts | With any new flag | False alerts per season | Left after flag-aware review |
|---|---|---|---|---|---|---|
| Control: no stockouts, no month-start effect | 146 | 0% | 23 | 4% | 0.51 | 0.49 |
| Stockouts: 12 per season (3 days near zero, then 1.5x catch-up for 3 days) | 157 | 4% | 164 | 64% | 3.64 | 1.31 |
| Month start: refill rise of 1.6x on days 1 to 5 in respiratory and fever bills | 146 | 6% | 386 | 96% | 8.58 | 0.38 |

By flag:

- Control: no stockouts, no month-start effect: stockout on 0 true and 0 false alerts; month_start on 0 true and 1 false alerts
- Stockouts: 12 per season (3 days near zero, then 1.5x catch-up for 3 days): stockout on 6 true and 100 false alerts; month_start on 2 true and 10 false alerts
- Month start: refill rise of 1.6x on days 1 to 5 in respiratory and fever bills: stockout on 0 true and 1 false alerts; month_start on 9 true and 369 false alerts

## Reading

The last column removes false alerts that carry a new flag, as if an officer set them aside. That is only safe if the flag rarely appears on real outbreaks, which the "true" columns show (about 4 to 6 percent of alerts on real outbreaks carried a new flag). The high share of false alerts that carry a flag in the second and third rows is largely by construction, because the simulator plants exactly the effect the flag looks for. A flag never suppresses an alert in the product: it only adds a "Check first" line.
