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

Detection uses explainable statistics in the style of the CDC's EARS methods:
- 3-day window vs 14-day baseline
- Poisson noise floor
- Alert when z ≥ 5, count ≥ 2.2× normal and share of all bills ≥ 1.7× normal
- Two-day confirmation
- Alert days excluded from later baselines

Validated on 30 simulated seasons (`node scripts/validate.mjs`): 90/90 outbreaks caught, on average 7.5 days before hospital-report surveillance, with 0.6 false alarms per season.

## Reliability and quality

- **Same code everywhere.** The core logic (`backend/src/core`) runs in Lambda, in a local Node server and in the browser. The website can never show a blank screen: if the API is unreachable, it switches to an in-browser offline demo.
- **Graceful degradation.** A Bedrock or Textract failure never breaks a request. The app falls back to the dictionary and standard advisories, or asks for typed input.
- **Tests.** 12 automated tests cover the dictionary, detector accuracy, no false alarms in the demo season, map and alert agreement on every day, one notification per outbreak, privacy of stored bills, API errors, AI fallback, and DynamoDB paging and retries.

## Cost

Everything is pay-per-use and fits within the AWS Free Tier and new-account credits for a hackathon-scale demo. At city scale, the main cost is Textract and Bedrock per bill, roughly a few paise per bill. Typed or software-integrated bills skip Textract entirely.
