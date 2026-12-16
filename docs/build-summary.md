# Build summary: Aushadh Radar on AWS

A fully serverless application in the **ap-south-1 (Mumbai)** region, deployed with one AWS SAM / CloudFormation template (`infra/template.yaml`) and one script (`scripts/deploy.ps1` or `scripts/deploy.sh`).

## AWS services and what each one does

| Service | How we use it |
|---|---|
| **Amazon S3** | Holds the static dashboard files. The bucket is private, blocks all public access and uses SSE-S3 encryption. Only the site Lambda can read it. |
| **Amazon API Gateway (HTTP API)** | The single HTTPS entry point. `/api/*` goes to the API function and every other path goes to the site function, so the website and API share one domain. |
| **AWS Lambda** (Node.js 22, arm64/Graviton) | `SiteFunction` reads the website files from S3 and returns them with the right content types. `ApiFunction` handles bills, dashboard state, advisories and simulation controls. `DetectorFunction` runs the scheduled outbreak check and sends alerts. |
| **Amazon Textract** (`DetectDocumentText`) | Reads text lines from bill photos. Photos are processed in memory and never written to storage. |
| **Amazon Bedrock**: Claude (bedrock-mantle Messages API) | (1) Identifies medicines the dictionary does not know and sorts them into symptom groups, returning strict JSON. (2) Writes a short advisory for the ward team when an alert fires. Low effort setting, 12-second timeout. If Bedrock is unavailable, the app falls back to the dictionary and standard protocols. |
| **Amazon DynamoDB** (on-demand) | Single-table design. Daily counts per ward per symptom group are updated with atomic counters. It also holds the simulation clock, a log of scanned bills without patient data (TTL 30 days), the record of alerts already sent (so each outbreak notifies once) and cached advisories. Encrypted at rest. |
| **Amazon EventBridge** | Schedules `DetectorFunction` every 6 hours. |
| **Amazon SNS** | Sends alert emails (or SMS) to ward health teams, with the advisory included. |
| **AWS IAM** | Least-privilege roles: CRUD on the one table, publish to the one topic, `textract:DetectDocumentText` and `bedrock-mantle:CreateInference`. |
| **AWS CloudFormation / SAM** | The whole stack is infrastructure as code and validates with cfn-lint. |

## Request flow: a chemist reports a bill

1. The browser shrinks the photo to at most 1600 px as JPEG and sends `POST /api/bills` through API Gateway → Lambda.
2. Lambda sends the image to **Textract** and gets back text lines.
3. A dictionary of about 100 common Indian brand and generic names maps known medicines to symptom groups. Remaining lines (shop name, totals, unfamiliar brands) go to **Claude on Bedrock**. Claude returns only the medicines with their group, and never repeats personal names.
4. Lambda adds 1 to that ward's daily counters in **DynamoDB**: the total, plus each symptom group on the bill.
5. The detector re-scores the ward. If a new alert episode starts, **SNS** notifies the ward team.

## Detection method

Detection uses explainable statistics in the family of the CDC's EARS methods and Page's CUSUM:
- Each day, a ward and symptom group is scored against its own previous 14 days (ending 3 days back), with a Poisson noise floor.
- Small excesses accumulate (CUSUM, k = 0.5, capped), so a steady rise is caught without needing one huge day.
- An alert also needs the 3-day count to be at least 2.2 times normal and the group's share of all bills at least 1.7 times normal, so a rise in reporting is not mistaken for disease.
- An alert needs a watch the day before. Alert days are excluded from later baselines.
- The CUSUM threshold can be calibrated on outbreak-free history, with no outbreak labels (`calibrateThreshold`), and it rises automatically when counts are noisier than Poisson.

Evaluated on 45 held-out simulated seasons (`node scripts/validate.mjs`, full tables in `docs/evaluation.md`): 135/135 outbreaks flagged, 5.8 days on average after the true start, 7.3 days before the simulated hospital series (which assumes a 7-day lag), 0.6 false alarms per season. These are simulator results only.

## Staged alerts and privacy

- Every event has a stage. **Early signal** means the chemist data flags it and nothing else does yet. **Confirmed** means prescription-only medicines for the same symptom group are also rising, or the hospital series now flags it. Ward officers get one SNS message per stage per event, and a jump straight to a confirmed event sends only the confirmed message.
- Prescription-only medicines (antimalarials, doxycycline, antibiotics) carry an `rx` flag in the dictionary. Bills store a separate prescription count per symptom group, and the same CUSUM detector runs on it. In the simulator that channel is derived by thinning each group's count by its dictionary share of prescription-only items, which is our assumption. Dengue and general fever have none, so only hospital reports confirm them. On 45 held-out seasons it confirmed 59% of true alerts and 22% of false alarms (`docs/evaluation.md`).
- Chemist codes: set `CHEMIST_CODES` (comma-separated) at deploy time. Bills without a valid `x-chemist-code` header are stored as held and are never counted by the detector. With no codes set, every bill is trusted.
- The API hides any daily ward and symptom count between 1 and 4 (`privacy.minCell`). Every figure derived from a hidden count is hidden too: today's count, the 3-day sum (hidden if any of its three days is hidden), and the ratios built from it. Expected counts are rounded to whole numbers, per-ward daily totals are rounded to the nearest 5, and the live bill feed is shown to the demo operator only. The dashboard draws gaps for hidden days and hides the normal-range band where its inputs are hidden. The detector itself uses the true counts. This is suppression and rounding, not differential privacy, so a determined attacker with outside knowledge could still learn something about a very small ward. Setting a demo key also locks officer labelling.
- Identical bills from one ward within 10 seconds are rejected, and API Gateway throttles to 15 requests per second (burst 30).

## What earlier action is worth

Each alert card shows an illustrative growth model comparing action on the radar's alert day with action when hospital reports would flag the same outbreak (observed if available, otherwise the assumed 7-day lag). It reports projected cases over 42 days and lists every assumption; the response strength is a slider. It is not a forecast. Behaviour and a sanity check against a published simulation are in `docs/impact-model.md`.

## Privacy

The system keeps only ward, day and medicine-group counts, and never names, phone numbers, addresses or bill photos. India's Digital Personal Data Protection Rules were notified in November 2025 and phase in over roughly 12 to 18 months. Our reading is that aggregate counts with no personal data fall outside what they regulate, but this is the team's reading and not legal advice, and it should be checked before any real pilot.

## Reliability and quality

- **Same code everywhere.** The core logic (`backend/src/core`) runs in Lambda, in a local Node server and in the browser. The website can never show a blank screen: if the API is unreachable, it switches to an in-browser offline demo.
- **Graceful degradation.** A Bedrock or Textract failure never breaks a request. The app falls back to the dictionary and standard advisories, or asks for typed input.
- **Tests.** 41 automated tests cover the dictionary, detector accuracy and evaluation harness, no false alarms in the demo season, map and alert agreement on every day, one notification per outbreak, staged alerts, privacy of stored bills and of every published figure, the demo-key and chemist-code locks, the impact model, API errors, AI fallback, and DynamoDB paging and retries.

## Cost

Everything is pay-per-use and fits within the AWS Free Tier and new-account credits for a hackathon-scale demo. At city scale, the main cost is Textract and Bedrock per bill, roughly a few paise per bill. Typed or software-integrated bills skip Textract entirely.

## Why this alert fired

Each alert in the dashboard carries a plain-language explanation built from the detector's own numbers at the day it first fired: the 3-day bill count against the expected level, the excess score against its limit, whether prescriptions or hospital reports confirm it, the ward's daily bill volume (rounded to 5) and any officer false-label history. It goes through the same privacy view as the rest of the public feed, so a count that is hidden is never printed. The raw trigger snapshot stays server-side and is stripped before the response is sent.

## Injected outbreaks on real pharmacy data

`node scripts/injection-check.mjs <path to salesdaily.csv>` adds synthetic rises to the real Kaggle pharmacy series and measures detection (full tables in `docs/injection-eval.md`). The shipped detector caught 82% of 5x rises (median 4 days) and 48% of 3x rises (median 6 days), but only 10% of 2x rises, because an alert needs the 3-day count at 2.2 times normal and a 1.7 times rise in share of bills. The strict gates keep false alarms low and cost sensitivity to moderate outbreaks. The simulator's near-100% detection reflects large simulated outbreaks and should not be quoted as general sensitivity.
