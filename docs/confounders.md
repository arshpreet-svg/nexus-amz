# Confounders: what can move bills without illness, and what the radar does about it

Drug sales rise with promotions, stockouts, price changes, festivals and brand marketing, and the data source itself can change. The radar never silently drops an alert for these reasons. It attaches a flag to the alert, so the officer sees why it may be an artefact. Flags are in `backend/src/core/confounders.mjs`; each alert in the dashboard shows them and the email to officers starts with "Check first" when there are any.

| Confounder | What the radar does | Status |
|---|---|---|
| Promotion or discount days | The share-of-bills gate already stops one group's demand swing from looking like an outbreak when it does not rise against total bills. No separate flag. Tested in the "only promotions" simulation scenario (`docs/evaluation.md`). | Covered by the existing gate, not by a flag |
| Festivals and school holidays | `calendar.mjs` lists Maharashtra holidays for Jun to Dec 2026. An alert whose first three days overlap a listed date gets a "Festival or holiday" flag. | Built. The dates come from one third-party list (officeholidays.com) and one search result disagrees on Maulud Nabi (25 or 26 Aug). Confirm against the official General Administration Department notification before relying on them. School holidays are not listed. |
| Stockouts | Not detected directly. A stockout lowers counts, and CUSUM only reacts to rises. | Not built |
| New chemist joining or leaving | Coverage is counted as distinct chemist accounts billing per ward per day (a rolling 7-day maximum). A change of more than one in the 14 days before an alert gives "Reporting chemists changed". In the simulator the Kurla reporting jump supplies the case. | Built |
| Dictionary update | Every bill stores the dictionary version. If the version stored for the run differs from the running one, the Evidence panel shows a banner and the service writes a warning. | Built |
| OCR failure spike or many unknown medicines | Each bill records how many lines the dictionary could not match. If a ward's share over 7 days is at least 25% and at least double its previous 28 days (with at least 20 lines), alerts there get a "Data quality" flag. | Built, tested with unit tests only; the simulator has no bill text |
| Price changes | Not detected. | Not built |
| Chronic-disease refills at month start | Not detected. The baseline is 14 days ending 3 days back, which a month-start bump can exceed. | Not built |
| Broad rise across groups | If three or more other symptom groups in the ward rose with the alert (ratio 1.5 or more, at least 6 bills in the window), alerts get "Several groups rose together". | Built, but weak: in simulation it does not separate real outbreaks from false alarms (`docs/confounder-eval.md`) |
| Lagged official counts as a covariate | Needs real BMC counts for the same wards. | Not built. Blocked until BMC data exists (see `docs/outreach-drafts.md`) |

## Evidence

`node scripts/confounder-eval.mjs` runs 45 fresh simulated seasons (seeds 401 to 445) in four noise scenarios and reports how often each flag appears on alerts that match an outbreak and on alerts that do not. Result and caveats: `docs/confounder-eval.md`. The honest summary: the chemist-change flag only separates cleanly because the simulator has one built-in reporting jump; the several-groups flag does not discriminate under heavy noise; the festival flag never fires inside the simulated June to August window.

Use flags as prompts to check, not as verdicts.


## Stockout and month-start flags (added 17 Dec)

- **Possible stockout:** the count for a symptom group in a ward is at or below 20% of its normal level for two or more days in the ten days before the alert, while the ward's total bills stay at 60% or more of normal. It needs a normal level of at least 3 a day and at least 10 days of history. The text warns that a rise after restocking can be catching up.
- **Start of the month:** the alert began in days 1 to 5 of a month, for respiratory or fever bills only. This is an assumption that refill buying lifts these bills. It has not been checked for Mumbai.

Both flags only add a "Check first" line. They never hide or lower an alert. Results on simulated seasons are in `docs/stockout-eval.md`.
