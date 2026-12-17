# Roadmap and status

Status words: **done** means built and tested in this repository. **partly** means built with a stated gap. **not started** means nothing exists. Nothing here has been run on real chemist data.

| Item | Status | What is missing |
| --- | --- | --- |
| Alert explanation card | done, seen in a browser on the local demo | not seen on the deployed site |
| Confounder flags (festival, chemist coverage, unmatched lines, broad rise) | partly | stockouts, price changes, month-start refills, lagged official counts; festival dates not checked against the official notice; the broad-rise flag did not separate real from false outbreaks in simulation |
| Signal export (CSV) and IHIP mapping | partly | Form S and current IHIP formats not read; emails to BMC and NCDC are unsent drafts |
| Daily counts upload | partly | needs a real chemist to try it; prescription counts not accepted |
| Bill-reading accuracy | not measured | needs real bills; scorer and protocol exist |
| Officer-approved resident advisories | partly | Marathi and Hindi text needs a native-speaker review; bulk SMS rules in India (sender registration, template approval) not checked; live delivery never run |
| Chemist stock reminders | partly | email and SMS delivery never run against real SNS; SMS in India needs sender registration |
| News stream | not started | see below |
| Real ward boundaries | not started | needs BMC shapefiles |
| Farrington-style baseline | not started | the current baseline is a 14-day window |
| Devanagari bill reading | not started | needs real Marathi and Hindi bills |
| Equity analysis (which wards are under-covered) | not started | needs real coverage data |

## Antibiotic-resistance roadmap (idea only, not built)

The same pipeline could count antibiotic purchases without a prescription pattern, by drug class and ward, to show where antibiotic sales are unusually high. This needs: a drug-class dictionary reviewed by a pharmacist, months of real baseline, and a clear rule that a high count is a reason to ask questions and not evidence of misuse. Nothing for this is implemented, and no claim about resistance should be made from sales counts.

## News stream (idea only, not built)

A scheduled job could read local news feeds, tag headlines that mention a ward and an illness, and show "corroborated by news" beside an existing alert. It must never raise an alert by itself. Open points: the terms of use of each feed, headline precision (to be measured on about 100 hand-labelled headlines, which only a person can label), and a daily cap on model calls.

## Production settings

- Set `ChemistCodes` in the stack parameters before real chemists are onboarded. With it empty, every bill is trusted.
- `ResidentDelivery`, `StockReminders` and `Helpline` default to off or empty.
- Three CloudWatch alarms (API errors, detector errors, API 5xx) publish to the alert topic. They have not been triggered in a real deployment.
