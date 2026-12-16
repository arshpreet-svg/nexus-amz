# Aushadh Radar: handover checklist

The app is fully built and tested. What's left is putting it online on AWS, uploading the code to GitHub, recording the video and submitting.

**Deadline: 30 Nov 2026, 23:59 (Techfest × AWS Campus to Cloud Hackathon, Round 1)**

Total time: about 1.5 to 2 hours. Steps 1 to 4 take about 40 minutes.

---

## What you need before starting

**Accounts (free):**
- [ ] **AWS account**: you'll create this in Step 1. It needs your email, phone number and a debit or credit card.
- [ ] **GitHub account**: sign up at https://github.com/signup if you don't have one.
- [ ] **YouTube or Google Drive**: to upload the demo video.

**Downloads:**

| What | Why | Where to get it |
|---|---|---|
| **aushadh-radar.zip** | The project code and documents | Sent to you by the team |
| **Node.js (LTS version)** | Runs the tests and prepares the code | Step 2 command, or the installer from https://nodejs.org (choose the **LTS** button) |
| **AWS CLI v2** | Deploys the app to AWS | Step 2 command, or the Windows installer at https://awscli.amazonaws.com/AWSCLIV2.msi |
| **Screen recorder** | Records the demo video | Built into Windows (Win+Alt+R, Xbox Game Bar), or OBS from https://obsproject.com |

You don't need anything else: no Git, no code editor, no Python. Use **Chrome or Edge** as your browser. A laptop with Windows 10 or 11 and a stable internet connection is enough.

When you install Node.js and the AWS CLI with the installers, click Next through every screen and keep the default options.

---

## Step 1. Create an AWS account (about 10 min)

An AWS account is not the same as an Amazon shopping account. You have to sign up separately.

1. Go to https://aws.amazon.com/free and click **Create a free account**.
2. Enter your email and an account name, then type in the verification code from the email.
3. Set a root password.
4. If it asks you to choose a plan, choose **Free plan**.
5. Choose **Personal** as the account type and fill in your address.
6. Add a debit or credit card. AWS charges about ₹2 to verify the card and refunds it.
7. Verify your phone number with the SMS or call code.
8. Choose **Basic support – Free**.
9. Wait until you can sign in to https://console.aws.amazon.com. This can take a few minutes.

## Step 2. Install the tools (about 5 min, Windows)

Open **PowerShell** and run these two commands:

```
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Amazon.AWSCLI -e
```

If `winget` is "not recognized", download and run the two installers from the **What you need before starting** table instead.

Then **close PowerShell and open it again** so it can find the new tools. To check that they installed, run:

```
node --version
aws --version
```

On a Mac, install Node.js from https://nodejs.org and the AWS CLI from https://aws.amazon.com/cli/ instead.

## Step 3. Unzip and sign in (about 3 min)

1. Unzip `aushadh-radar.zip`, for example to `Documents\aushadh-radar`.
2. Open PowerShell in that folder:
   ```
   cd $HOME\Documents\aushadh-radar
   ```
3. Sign in to AWS:
   ```
   aws login --region ap-south-1
   ```
   A browser window opens. Sign in with the AWS account from Step 1 and click **Allow**.
4. Check that it worked:
   ```
   aws sts get-caller-identity
   ```
   This should print your 12-digit account number.

If `aws login` doesn't exist or fails, do this instead:
- In the AWS console, open your name (top right) → **Security credentials** → **Access keys** → **Create access key**.
- Run `aws configure`, paste the two keys, and enter `ap-south-1` as the region and `json` as the output format.
- Keep these keys private. Never put them in GitHub.

## Step 4. Deploy to AWS (about 10 min, one command)

Run this from inside the `aushadh-radar` folder:

```
powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1
```

The script installs packages, runs the tests (12 should pass) and creates everything on AWS: S3, API Gateway, Lambda, DynamoDB, SNS and EventBridge.

At the end it prints:

```
Aushadh Radar is live at: https://xxxxxxxx.execute-api.ap-south-1.amazonaws.com
```

**Save this link. It's the prototype URL for the submission.**

Optional: to receive outbreak alert emails, add `-AlertEmail your@email.com` to the end of the deploy command. Then click **Confirm subscription** in the email AWS sends you.

If the page shows an error right away, wait 2 minutes and refresh.

## Step 5. Check the live site (about 3 min)

Open the link and check these four things:
- [ ] The badge at the top says **Live on AWS**.
- [ ] Press **Play season**. Wards turn yellow, orange and red, and alerts appear.
- [ ] In **Chemist portal**, choose a ward, click **Use a sample bill**, then **Analyse and report**. The medicines and symptom groups should appear.
- [ ] Open the link on a phone. It should work there too.

Optional, to turn on Claude AI: in the AWS console, go to **Amazon Bedrock** in region **Asia Pacific (Mumbai)** → **Model catalog** → open the Anthropic Claude model → request access or submit the use-case form if asked. The app works without this, because it falls back to the built-in medicine dictionary and standard advice. Don't let this step hold you up.

## Step 6. Put the code on GitHub (about 10 min)

1. Sign in at https://github.com and click **New repository**.
2. Name it `aushadh-radar`, make it **Public**, and leave every box unticked. Click **Create**.
3. On the new repository page, click **uploading an existing file**.
4. Drag in **everything inside** the unzipped folder: `backend`, `frontend`, `infra`, `scripts`, `docs`, `README.md`, `START-HERE.md` and `.gitignore`.
   - **Don't upload `backend\node_modules`** if it appears after the deploy. It's large and not needed.
   - Don't upload `infra\packaged.yaml` either.
5. Click **Commit changes**.

**Save the repository link. It's the code repo for the submission.**

Git alternative, if you know Git:
```
git init
git add .
git commit -m "Aushadh Radar"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/aushadh-radar.git
git push -u origin main
```

## Step 7. Record the demo video (under 3 minutes, about 30 min)

- Follow `docs\demo-video-script.md`. It has the exact screen actions and what to say for each part, second by second.
- Record on the **live AWS link** at 1080p. On Windows, Win+Alt+R records the screen; OBS also works.
- Press **Restart** on the dashboard before you start recording.
- Say clearly that the monsoon season is **simulated**.
- Keep it **under 3:00**.
- Upload to YouTube as **Unlisted**, or to Google Drive with "Anyone with the link can view". **Save the link.**

## Step 8. Submit (before 23:59)

| Submission field | What to give |
|---|---|
| Prototype URL | The live link from Step 4 |
| Idea brief | `docs\idea-brief.md` (paste the text, or export it as a PDF if a file is required) |
| AWS build summary | `docs\build-summary.md` |
| Code repo | The GitHub link from Step 6 |
| Demo video | The YouTube or Drive link from Step 7 |

---

## If something goes wrong

| Problem | Fix |
|---|---|
| `aws` or `node` is "not recognized" | Close PowerShell and open it again. If that doesn't help, restart the PC. |
| "Unable to locate credentials" | Do Step 3 again (`aws login`). |
| "running scripts is disabled" | Use the exact command from Step 4. It includes `-ExecutionPolicy Bypass`. |
| Deploy fails with "ROLLBACK_COMPLETE" | Run `aws cloudformation delete-stack --stack-name aushadh-radar --region ap-south-1`, wait 5 minutes, then run Step 4 again. |
| An error about a service not being enabled or subscribed | New accounts can take up to an hour to activate fully. Wait, then run Step 4 again. |
| The site loads but the badge says "Offline demo" | The API is unreachable. Wait 5 minutes and refresh. The demo still works fully in offline mode, so you can record the video anyway. |
| Anything else | Copy the red error text and send it to the team. |

## Cost and cleanup

- Everything runs pay-per-use and stays within the AWS free tier and new-account credits at demo scale.
- For safety, set a budget alert: AWS console → **Billing** → **Budgets** → **Create budget** → **Zero spend budget**.
- **Keep the stack running until after the finale (17 Dec 2026).** After that, delete everything with:
  ```
  aws cloudformation delete-stack --stack-name aushadh-radar --region ap-south-1
  ```

## What the project is (for the video and Q&A)

Aushadh Radar spots disease outbreaks in Mumbai's 24 BMC wards about a week before simulated hospital reports. It reads chemist bills: ORS sales rising points to diarrhoea, and papaya-leaf tablets rising points to dengue.

How it works:
1. Amazon Textract reads the bill photo.
2. A medicine dictionary, plus Claude on Amazon Bedrock for medicines the dictionary doesn't know, sorts each medicine into a symptom group.
3. A statistical detector compares each ward's last 3 days with the previous 14 days.
4. Amazon SNS alerts the ward health team.

In tests on 45 held-out simulated seasons, it flagged 135 out of 135 outbreaks, on average 7.3 days before a simulated hospital series (which assumes hospitals lag by 7 days), with 0.6 false alarms per season. All of this is simulated; no real outbreak has been tested yet.

The full explanation is in `README.md` and `docs\idea-brief.md`.
