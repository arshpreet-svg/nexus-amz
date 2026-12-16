# Aushadh Radar

**Outbreak early warning for Mumbai, built from chemist bills.**

When dengue, cholera or leptospirosis starts spreading in a neighbourhood, people go to the local chemist first. They buy ORS, paracetamol, papaya-leaf tablets or doxycycline days before anyone reaches a hospital. Official surveillance only notices after hospital visits, lab tests and weekly reports.

Aushadh Radar reads that early signal. Chemists upload a bill (photo or typed). AWS turns each medicine into a symptom group, and a statistical detector watches every BMC ward for unusual jumps. The ward health team gets an alert with recommended first actions, **in simulation, about a week before simulated hospital reports (which assume a one-week lag)**.

| Simulation results (45 held-out seasons, 135 hidden outbreaks, `node scripts/validate.mjs`) | Result |
|---|---|
| Hidden outbreaks flagged | **135 / 135** (95% interval 97% to 100%) |
| Average time from true outbreak start to alert | **5.8 days** |
| Average lead over the *simulated* hospital series (assumed 7-day lag, tested 3 to 10) | **7.3 days** |
| False alarms per season, across 24 wards × 6 symptom groups | **0.6** |
| Heavy simulated noise (overdispersion, demand swings, reporting gaps), threshold calibrated from outbreak-free history | **133 / 135** at 0.84 false alarms per season; the earlier z-score detector found 100 / 135 at the same budget |

**These numbers come from our own simulator, not from real chemist or hospital data.** The only real data so far is an exploratory June to July comparison (search interest, rainfall, BMC counts) in the Evidence section. The lead over hospitals mostly reflects the hospital delay we assumed. Full tables, seeds and limitations: [docs/evaluation.md](docs/evaluation.md) and the Evidence section of the dashboard.

> The dashboard replays one **simulated** season (the detector is never told where the outbreaks are). Bills reported through the chemist portal are real inputs and are counted live.

## Architecture

```mermaid
flowchart LR
  Chemist([Chemist phone]) -->|bill photo or typed list| APIGW[API Gateway HTTP API]
  Officer([BMC ward officer]) -->|dashboard| APIGW
  APIGW -->|site files| SF[AWS Lambda: site]
  SF --> S3[(Amazon S3, private)]
  APIGW -->|/api/*| L[AWS Lambda: API]
  L -->|read bill text| TX[Amazon Textract]
  L -->|unknown medicines, advisories| BR[Claude on Amazon Bedrock]
  L <-->|daily counts per ward| DDB[(Amazon DynamoDB)]
  EB[Amazon EventBridge schedule] --> D[AWS Lambda: detector]
  D <--> DDB
  L -->|new alert| SNS[Amazon SNS]
  D -->|new alert| SNS
  SNS -->|email / SMS| Team([Ward health team])
```

| AWS service | Job in Aushadh Radar |
|---|---|
| Amazon S3 | Private bucket that holds the website files. A small Lambda serves them through API Gateway, so the site and API share one HTTPS domain |
| Amazon API Gateway (HTTP API) + AWS Lambda (Node.js 22, arm64) | HTTPS entry point for the website and the serverless API: bills, dashboard state, advisories, simulation controls |
| Amazon Textract | Reads printed or handwritten bill photos. Photos are processed in memory and never stored |
| Amazon Bedrock (Claude) | Recognises medicines the built-in dictionary does not know, and writes the ward advisory. Falls back to dictionary and standard protocols if unavailable |
| Amazon DynamoDB | Daily counts per ward and symptom group; scanned-bill log without patient data (auto-deleted after 30 days by TTL) |
| Amazon EventBridge | Runs the outbreak check on a schedule |
| Amazon SNS | Sends alerts to ward teams by email or SMS |

## How detection works

For every ward and symptom group (gastro, dengue, leptospirosis, malaria, fever, respiratory):

1. Compare the last **3 days** of bills with the **14 days** before them (in the style of the CDC's EARS methods).
2. Raise an alert only if the count is far above normal (**z ≥ 5**, at least **2.2×** normal) **and** the group's *share of all bills* also rose (**≥ 1.7×**). The share check stops more chemists joining from looking like an outbreak.
3. Require a "watch" the day before, so one noisy day never pages anyone.
4. Keep alert days out of later baselines, so a long outbreak cannot become the new normal.

The detector is plain, explainable statistics: a health officer can see exactly why a ward turned red. AI is used where it helps most: reading messy bills and writing clear advisories.

## Privacy by design

- No patient names, phone numbers or addresses are stored. Bill photos are never saved.
- Only *ward, day and medicine groups* are kept. Claude is instructed to ignore and never repeat personal names.
- Everything runs inside one AWS account; DynamoDB and S3 are encrypted at rest.

## Run it

**Locally, no AWS needed** (simulation, typed bills, dictionary matching):

```bash
cd backend
npm install
npm test             # 41 tests: dictionary, detector, evaluation harness, alerts, privacy, storage, fallbacks
node ../scripts/evidence.mjs   # regenerate frontend/evidence.json and docs/evaluation.md (about 90 s)
npm run local        # http://localhost:8080
```

The website also works with no server at all. If the API can't be reached, it runs the same code inside the browser in **offline demo mode**.

**On AWS** (needs AWS CLI v2 signed in, Node.js 20+):

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1 -Region ap-south-1 -AlertEmail you@example.com
```
```bash
# macOS / Linux / Git Bash
./scripts/deploy.sh ap-south-1 you@example.com
```

To keep strangers from restarting a shared demo, set a key: `DEMO_KEY=choose-a-long-random-value ./scripts/deploy.sh ap-south-1 you@example.com` (PowerShell: `-DemoKey`). Open the site once as `https://<your-url>/#key=choose-a-long-random-value`. Only that browser can drive the simulation on AWS. Everyone else gets a private in-browser replay, so nobody can disturb your demo. Without a key the controls stay open. Registered-chemist codes work the same way: `CHEMIST_CODES=code1,code2` at deploy time, and bills without a valid code are held aside and never trigger alerts. A staging copy: `./scripts/deploy.sh ap-south-1 "" aushadh-radar-staging`.

The script runs the tests, deploys the CloudFormation stack and uploads the website. Then it prints the live HTTPS link. To use Claude, turn on access to the Claude model in the Amazon Bedrock console (Model access). Without it, the app still works with the dictionary and standard advisories. Everything fits the AWS Free Tier and new-account credits.

## Project layout

```
backend/src/core/      shared logic: wards, medicine dictionary, simulation, detector, service, API routes
backend/src/aws/       DynamoDB store, Textract OCR, Bedrock AI, SNS notifications
backend/src/handlers/  Lambda entry points (API and scheduled detector)
backend/test/          unit and integration tests
frontend/              dashboard and chemist portal (plain HTML/CSS/JS, no build step)
infra/template.yaml    AWS SAM / CloudFormation template
scripts/               deploy, validate, sync shared core into the website
docs/                  idea brief, build summary, evaluation tables, experiments (phase4.md), demo runbook
```
