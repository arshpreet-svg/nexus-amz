# Demo script: Aushadh Radar (3 minutes, 4 speakers, then Q&A)

| Part | Speaker | Time | Words |
|---|---|---|---|
| 1. Introduction | Arshpreet | 0:00 to 0:38 | 90 |
| 2. Why this project and what is unique | Adit | 0:38 to 1:20 | 111 |
| 3. Live demo | Tejas | 1:20 to 2:10 | 115 |
| 4. COVID, results and close | Payal | 2:10 to 3:00 | 116 |

About 432 spoken words, which is 2 minutes 53 seconds at 150 words a minute, so there is almost no spare time. Read it aloud once with a timer.

**Setup before you start (Tejas):** signed in as **admin**, in the **Simulation · Mumbai** workspace, season on Restart, on the Overview page. The admin can open the chemist, officer and hospital pages, so Tejas never logs out. Square brackets are clicks, not spoken.

**Hand-overs:** each speaker ends with the next name, so nobody waits.

---

## 1. Introduction: Arshpreet

Good morning. We are Arshpreet, Tejas, Adit and Payal.

Every monsoon, our cities get dengue, diarrhoea and other diseases.
The government only finds out when sick people reach the hospital.
By then, the disease has already spread for a week.

But in India, when we fall sick, we don't go to the hospital first.
We go to the chemist.
We buy ORS for loose motions, medicine for fever, and papaya-leaf tablets for dengue.

And every chemist already gives a bill.

So we made Aushadh Radar. Adit will tell you why.

---

## 2. Why we chose this, and what is unique: Adit

Why this problem? The brief asked for an everyday problem, and this one returns every monsoon. The official system counts hospital and lab cases, so it is always days behind. The data we need already exists in every ward, and we could test the idea properly.

Anyone can predict an outbreak from the weather. We don't predict, we detect: from chemist sales that nobody reads. This is used abroad, and we found no open Indian system, so we adapted it with bill photos, Textract, Bedrock and ward mapping. Alerts come from statistics an officer can explain. AI helps read messy bills; it doesn't decide the alert.

Tejas will show it live.

---

## 3. Live demo: Tejas

[On screen: the Mumbai ward map, all grey.]

This is a simulated monsoon. The system is never told where the outbreaks are.

[Click Chemist portal, Use a sample bill, Analyse and report.]
A chemist sends a bill. Textract reads it, each medicine goes to a disease group, and only the ward, the day and the group are kept. No names, no photo.

[Click Overview, Play season. Stop at the Andheri East dengue alert. Click it.]
Now the officer's view. Each box is a ward, and red means sales far above normal. Andheri East, dengue.

[Click Why it fired.]
The officer sees why it fired, and what to check first.

[Click Residents.]
The message for residents is ready in English, Marathi and Hindi. Nothing is sent until an officer approves it.

[Click Hospital reports.]
Hospital numbers later turn the alert from early signal to confirmed. And every action is in the audit log.

Payal will close.

---

## 4. COVID, results and close: Payal

What if this were the start of COVID? At first there were no tests. Aushadh Radar needs no test and no disease name. It watches fever and cough medicine sales, ward by ward, and the map shows where to act first.

Honestly, we have not tested it on COVID data. Panic buying can confuse it, and it is an alarm, not a diagnosis.

We tested it on 45 simulated monsoon seasons. It found all 135 hidden outbreaks, with fewer than one false alarm per season, about a week before the simulated hospital reports.

Our next step is real chemists in one area.

Aushadh Radar: the bills already exist. We just read them in time.

Thank you.

---

## Q&A (2 minutes): who answers what

| Topic | Answers |
|---|---|
| Why this project, uniqueness, prior art, false alarms | Adit |
| The demo, AWS services, privacy, cost | Tejas |
| COVID, "how big is an outbreak", limits, the hospital letter | Payal |
| Real data, pilot, team, anything else | Arshpreet |

If a question is for another person, say "Adit, would you take that?" and pass it on. The answer must be in the same plain words.

### Why did we choose this? What is the USP? (Adit)
We don't predict outbreaks. We detect them early from something India already produces and nobody reads.
- **Detection, not prediction.** A weather model says dengue is likely this month. We say that diarrhoea medicine sales in one ward are several times normal, starting now. In the demo that was Andheri East.
- **India-specific.** People go to the chemist before the doctor. Lakhs of chemists already print a bill for every sale.
- **An unused source.** The official system counts hospital and lab cases, which come later. Pharmacy-sales surveillance exists abroad. We found no open Indian system, though we did not search exhaustively.
- **No new devices.** A chemist photographs a bill, Textract reads it.
- **AI only where it is needed.** Claude reads messy brand names. The alerts come from explainable statistics that an officer can check.
- **Fewer false alarms.** A group must also rise as a share of all bills, so new chemists joining don't look like an outbreak.
- **Actionable.** Each alert shows why it fired, what to check first and what the ward team can do.
- **Privacy.** No names, no phone numbers, no photos kept.

One line: *When people fall sick, they go to the chemist first. We read chemist bills to spot outbreaks ward by ward, before hospital reports. The bills already exist. We just read them in time.*

### If it were the start of COVID, how would it help? (Payal)
- **It needs no test and no disease name.** It watches groups of medicines, so it can show a new fever or cough illness before anyone has a test.
- **It shows where.** Wards where fever and cough medicine sales jump appear on the map first, which tells officers where to look.
- **Several groups rising together is a clue.** The app flags it with "Several groups rose together" so an officer checks before acting.
- **Honest limits.** We have not tested it on COVID data. Panic buying, lockdowns and shop closures change sales and can confuse it. Fever medicine (mostly paracetamol) is about half of all bills, and on real pharmacy data a modest rise in it is hard to see: detection was low at two times normal. It is an alarm, not a diagnosis.

One line: *In a new outbreak, hospitals wait for tests. Aushadh Radar doesn't. It sees fever and cough medicine sales rise ward by ward and tells officials where to look first.*

### Can it tell if an outbreak is massive? (Payal)
One ward alert can't. The pattern across wards can.
- **How many wards are red, and how fast.** A local cluster turns one or two wards red. If more and more wards turn red within days, that is a wider spread. The map shows it.
- **Size and persistence.** A bigger jump that keeps climbing is more serious than one that eases in a week or two.
- **Honest limit.** We have not calibrated what counts as "massive", and we cannot count exact infections. A single city-wide indicator is a next step, not something we have built.

One line: *One red ward is a local cluster. Many wards turning red quickly and staying red is something much bigger. The map shows that pattern before hospital numbers do.*

### Other questions

**Is this real data? (Arshpreet)** No. The season, the outbreaks and the hospital reports in the demo are simulated, and the screen says so. Our checks on real data are false alarms on a public pharmacy sales dataset, and artificial outbreaks added to it. A real pilot is the next step.

**What did the hospital do? (Payal)** A partner hospital tested early versions on its case data and gave us a letter of appreciation. We have not published a measured result from that data yet.

**How do you protect privacy? (Tejas)** No names, phone numbers or photos are kept. Small daily counts are hidden and totals are rounded.

**What stops a wrong message reaching residents? (Tejas)** An officer reads the English, Marathi and Hindi text and approves it. The message can never state a number of cases. Sending is off in this demo.

**What does it cost? (Tejas)** Pay per request on API Gateway, Lambda and DynamoDB, so near zero when idle.

**How well does it detect weak outbreaks? (Adit)** On real pharmacy data with artificial outbreaks, detection was about 82% at five times normal, about 48% at three times, and low at two times. We say this openly.

**Does it learn from officer feedback? (Adit)** Officers can mark an alert real or false. In simulation it reduced false alarms in some wards, but a fixed adjustment did about as well, so we call it work in progress.

**What is missing? (Arshpreet)** Real bills have not been read, so bill-scan accuracy is not measured. Real ward boundaries, Devanagari bills and live resident messages are not done.

---

## If something goes wrong

- **No network or an AWS problem:** switch to the second tab with the offline version. It plays the same season.
- **Bedrock is off:** the advisory shows "Standard protocol". Say: "If the AI is down, the app still works using our medicine list."
- **Play is locked:** open the site once with `/#key=` and the demo key. Never read the key out.
- **Running over time:** Tejas drops the hospital step and the audit log. Keep the alert, Why it fired and Residents.

## Do not say

- "Days earlier" without "in our simulation".
- That the hospital data proves anything, or that a rise in cases was "due to" medicine purchases.
- "Nobody does this", "first in India", or any patent or paper claim that has not been opened.
- That Nashik live data is real partner-hospital data. It is generated sample data unless a real feed is connected.
- That residents are being messaged live, or that stock reminders are running. Both are off.
- That the system "learns" from officers, that it works on COVID, or any number for what counts as a massive outbreak.
- That states asked chemists to report fever-medicine buyers during COVID, unless you have opened a source that says so.
