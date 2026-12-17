# Demo Day runbook (17 Dec, 3 minutes + 2 minutes Q&A)

## Before the day

1. Deploy to staging first: `DEMO_KEY=<long random value> ./scripts/deploy.sh ap-south-1 "" aushadh-radar-staging`. Check it, then deploy the real stack the same way with the alert email.
2. Confirm the SNS subscription email from AWS (the alert email stays pending until you click it).
3. In the Bedrock console, make sure model access for the configured model is on. Open `/api/advice?ward=M/E&syndrome=gastro` on the live URL: `"source"` should say `ai`, not `template`. Template is a safe fallback, not a failure.
4. Open `https://<url>/#key=<value>` once in the demo browser. The mode badge is hidden on AWS; the Simulation line shows the key worked. Open the plain URL in a private window: it should read "Offline demo (in browser)" (the lock working).
5. Press Restart, then Play season once to the end. Press Restart again.
6. Warm the Lambdas by loading the page and pressing Next day twice, five minutes before going on.
7. Keep a second tab on the plain URL. It always works, even with no network, and is the fallback.
8. `node scripts/evidence.mjs` has been run on the final commit and `frontend/evidence.json` is deployed.

## Timed script

| Time | Say | Show |
|---|---|---|
| 0:00 | "Before a dengue or cholera patient reaches a hospital, someone in that ward has already bought ORS, papaya tablets or doxycycline." | Map of Mumbai wards, all calm |
| 0:20 | "Chemists photograph a bill. Textract reads it, Claude classifies unknown brands, DynamoDB counts by ward and day. No patient data, no bill images kept." | Chemist portal: sample bill, then submit. Point to the symptom groups found |
| 0:55 | "Every ward and symptom group is checked daily. Small excesses add up, and the group must also rise as a share of all bills, so a new chemist joining does not look like an outbreak." | Press Play season. Stop when the Govandi gastro alert appears |
| 1:30 | "This is an early signal. SNS sends the ward team an advisory now. Prescription-only medicines or, a week later, hospital reports show the same rise, and the alert becomes confirmed." | Chart: red line, hospital line, "days earlier" bar. The alert row changes to Confirmed |
| 2:10 | "We tested this on 45 simulated seasons we never tuned on. It flagged 135 of 135 outbreaks with 0.6 false alarms per season. With heavy noise, the old detector found 100 and this one 133. All simulated. A real pilot is the next step." | Scroll to the Evidence section: benchmark table and the heavy-noise curve |
| 2:40 | "Ward officers could get this on their phone, in their language. In our simulation that is about a week before the simulated hospital series, assuming a one-week hospital lag." | Back to the map |

Do not say "7.5 days" or "90 of 90". Those were the old numbers. Say "about a week, assuming hospitals lag by a week; the lead moves with that assumption".

## Likely questions

**"Isn't this already done abroad?"** Yes, and we say so. Pharmacy-sales surveillance exists in the US and Europe (for example the US National Retail Data Monitor, and published work by Sabhnani and Neill). We adapt it to India: bill photos read by Textract and Bedrock, mapped to BMC wards, with prescription-sales confirmation and officer feedback, and an evaluation that discloses its assumptions. We found no open or published Indian system, though we have not searched exhaustively. Do not claim the patent position is clear: that check is still open.

- **Is this real data?** No. Simulated outbreaks, noise and hospital reports. We say so on screen. The detector never sees where the outbreaks are, and the test seasons were never used to tune it.
- **Why not just use Google Trends or hospital data?** Hospital data lags by design. Chemist sales are the earliest signal we can get from a city-wide, already-digitised source.
- **What stops a new chemist joining from causing a false alarm?** The share-of-bills gate. Without it, false alarms from the reporting jump rise sharply (see the evidence tables).
- **Noise on real data?** The threshold calibrates from outbreak-free history without labels. Under heavy noise it keeps false alarms near one per season. Under severe noise it still finds about 89%.
- **Privacy?** No names or phone numbers. Photos are not stored. The API hides daily counts of 1 to 4 and every figure derived from them; totals are rounded to 5. It is suppression, not differential privacy.
- **Cost?** Pay-per-request DynamoDB, Lambda and API Gateway. Idle cost is close to zero.
- **How would the lead time hold up?** It is mostly the hospital delay we assume. Published reviews find drug sales rising before clinical data (Pivette et al., 2014) but we have not matched their lead times to Mumbai, so we show the sensitivity from 3 to 10 days.

## If something fails

| Problem | Do this |
|---|---|
| Badge says Offline demo | Say so honestly, continue, and show the AWS console stack afterwards |
| Play does nothing on AWS | Reload with the key URL, or switch to the fallback tab |
| No email arrives | Check the subscription was confirmed. The in-page toast still shows the alert |
| Photo scan fails | Use the typed bill. The portal has a "type instead" path |
