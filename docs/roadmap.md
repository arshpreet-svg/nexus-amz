# Roadmap and status

Status words: **done** means built and tested in this repository. **partly** means built with a stated gap. **not started** means nothing exists. Nothing here has been run on real chemist data.

| Item | Status | What is missing |
| --- | --- | --- |
| Alert explanation card | done, seen in a browser on the local demo | not seen on the deployed site |
| Confounder flags (festival, chemist coverage, unmatched lines, broad rise, stockout, month start) | partly | price changes and lagged official counts are not built; the stockout and month-start flags were tested only on effects the simulator plants (`docs/stockout-eval.md`) and the month-start pattern is an assumption; festival dates not checked against the official notice; the broad-rise flag did not separate real from false outbreaks in simulation |
| Signal export (CSV) and IHIP mapping | partly | Form S and current IHIP formats not read; emails to BMC and NCDC are unsent drafts |
| Daily counts upload | partly | needs a real chemist to try it; prescription counts not accepted |
| Bill-reading accuracy | partly | on real bills: not measured (needs real bills; scorer and protocol exist). On simulated bills: the dictionary step with exact matching finds 91% of medicines at light character errors, 77% at moderate and 60% at heavy; with the fuzzy matching added on 17 Dec it finds 98%, 94% and 86%, with precision above 99% in both (`docs/ocr-sim-eval.md`). Real brand lookalikes are guarded only by a short list and a 40-line check, not measured on real bills Textract and the Bedrock fallback are not measured |
| Officer-approved resident advisories | partly | Marathi and Hindi text needs a native-speaker review; bulk SMS rules in India (sender registration, template approval) not checked; live delivery never run |
| Chemist stock reminders | partly | email and SMS delivery never run against real SNS; SMS in India needs sender registration |
| News stream | not started | see below |
| Real ward boundaries | not started | needs BMC shapefiles |
| Farrington-style baseline | partly | a simplified quasi-Poisson version already runs in the benchmark (`backend/src/eval/methods.mjs`); the official method and package are not used |
| Devanagari bill reading | not started | needs real Marathi and Hindi bills |
| Equity analysis (which wards are under-covered) | partly | simulated check by ward bill volume in `docs/equity-eval.md`; real coverage data and ward populations are missing |

## Antibiotic-resistance roadmap (idea only, not built)

The same pipeline could count antibiotic purchases without a prescription pattern, by drug class and ward, to show where antibiotic sales are unusually high. This needs: a drug-class dictionary reviewed by a pharmacist, months of real baseline, and a clear rule that a high count is a reason to ask questions and not evidence of misuse. Nothing for this is implemented, and no claim about resistance should be made from sales counts.

## News stream (idea only, not built)

A scheduled job could read local news feeds, tag headlines that mention a ward and an illness, and show "corroborated by news" beside an existing alert. It must never raise an alert by itself. Open points: the terms of use of each feed, headline precision (to be measured on about 100 hand-labelled headlines, which only a person can label), and a daily cap on model calls.

## Production settings

- Set `ChemistCodes` in the stack parameters before real chemists are onboarded. With it empty, every bill is trusted. Deploy with `REQUIRE_CHEMIST_CODES=yes CHEMIST_CODES=code1,code2 ./scripts/deploy.sh ...` to make the stack refuse an empty list.
- `ResidentDelivery`, `StockReminders` and `Helpline` default to off or empty.
- Three CloudWatch alarms (API errors, detector errors, API 5xx) publish to the alert topic. They have not been triggered in a real deployment.

## Spatial scan on fresh seeds (simulated)

`docs/spatial-eval-fresh.md` repeats the neighbouring-ward scan on seeds 401 to 445. The scan caught more weak outbreaks than the single-ward detector (43 against 30 of 45 in the weak case), but raised about four times as many false alerts elsewhere (1.09 against 0.27 per season). It is not shipped.
