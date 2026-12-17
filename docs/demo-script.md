# Demo script: Aushadh Radar (3 minutes, with Q&A)

One sign-in for the whole demo: **admin**. The admin can open the chemist, officer and hospital pages, so you never log out. Say the role names out loud when you change page.

Spoken words are in plain text. What to click is in square brackets. The spoken part is about 400 words, which is about 2 minutes 50 seconds at a calm pace.

Before you start: be signed in as admin, in the **Simulation · Mumbai** workspace, season on Restart, on the Overview page.

---

## 1. Introduction (0:00 to 0:35)

Good morning. We are Arshpreet, Tejas, Adit and Payal.

Every monsoon, our cities get dengue, diarrhoea and other diseases.
The government only finds out when sick people reach the hospital.
By then, the disease has already spread for a week.

But in India, when we fall sick, we don't go to the hospital first.
We go to the chemist.
We buy ORS for loose motions, medicine for fever, and papaya-leaf tablets for dengue.

And every chemist already gives a bill.

So we made Aushadh Radar.
It reads chemist bills and finds where a disease is spreading, area by area, before hospital reports show it.

We don't guess the future. We catch what is already happening.

[On screen: the Mumbai ward map, all grey.]

---

## 2. Features and live demo (0:35 to 2:20)

**Chemist (0:35 to 0:55)**
[Click Chemist portal, then Use a sample bill, then Analyse and report.]
Here a chemist sends a bill. Amazon Textract reads the photo, and each medicine is sorted into a disease group. ORS counts towards diarrhoea, papaya-leaf tablets towards dengue. Unknown brand names go to Claude on Amazon Bedrock. Only the ward, the day and the disease group are kept. No patient name, no phone number, no photo.

**Officer (0:55 to 1:40)**
[Click Overview, then Play season. Stop when the Andheri East dengue alert appears. Click the alert.]
Now the health officer's view. Each box is a ward. Red means medicine sales in this ward are far above normal. We have a dengue alert in Andheri East.
[Click Why it fired.]
The officer sees why it fired, and what to double-check first: a festival, fewer shops reporting, or a rise across many medicines. No black box.
[Click Residents.]
The warning for residents is ready in English, Marathi and Hindi. Nothing is sent until an officer reads it and approves it.

**Hospital (1:40 to 1:55)**
[Click Hospital reports.]
Hospitals send only numbers. Their counts confirm the alert, so it changes from early signal to confirmed. Chemists warn early. Hospitals prove it.

**Admin and evidence (1:55 to 2:20)**
[Click Audit log, then Evaluation.]
Every action is recorded: who did it, and when. And here is our test: 45 simulated monsoon seasons, where the system is never told where the outbreaks are.

---

## 3. Conclusion (2:20 to 3:00)

We tested it on many pretend monsoon seasons.
It found all 135 hidden outbreaks, with fewer than one false alarm per season.
In those tests it warned about a week before the simulated hospital reports.
That is a simulation. A real pilot is our next step.

It runs fully on AWS.
No new machines and no extra work for anyone.
The bills already exist.

Our next step is to try it with real chemists in one area.

If we know one week earlier, we can clean the water, stop the mosquitoes and get hospitals ready before many people fall sick.

Aushadh Radar: the bills already exist.
We just read them in time.

Thank you.

---

## 4. Q&A (2 minutes): short, true answers

**Is this real data?**
No. The season, the outbreaks and the hospital reports in the demo are simulated, and the screen says so. Our checks on real data are two: false alarms on a public pharmacy sales dataset, and artificial outbreaks added to that data. A real pilot is the next step.

**What did the hospital do?**
A partner hospital tested early versions on its case data and gave us a letter of appreciation. We have not published a measured result from that data yet.

**Isn't this already done abroad?**
Yes, in the US and Europe. We adapt it to India: bill photos read by Textract and Bedrock, mapped to wards, with prescription confirmation and officer feedback. We found no open or published Indian system, but we did not search exhaustively.

**How do you avoid false alarms?**
Two gates: a rise has to be large, and the group has to rise as a share of all bills, so a new chemist joining doesn't look like an outbreak. Every alert also shows what to check first.

**What about weak outbreaks?**
On real pharmacy data with artificial outbreaks, detection was about 82% at five times normal, about 48% at three times, and low at two times. Paracetamol is about half of all bills, so a fever rise is hard to see. We say this openly.

**How do you protect privacy?**
No names, phone numbers or photos are kept. Small daily counts are hidden and totals are rounded.

**What stops someone sending a false message to residents?**
An officer has to read the English, Marathi and Hindi text and approve it. The message can never state a number of cases. Sending is off in this demo.

**Does it learn from officers' feedback?**
Officers can mark an alert real or false. In simulation this reduced false alarms in some wards, but a fixed adjustment did about as well, so we call it work in progress.

**What does it cost?**
Pay per request on API Gateway, Lambda and DynamoDB. Near zero when idle.

**What's missing?**
Real bills have not been read, so bill-scan accuracy is not measured. Real ward boundaries, Devanagari bills and live resident messages are not done.

---

## 5. If something goes wrong

- **No network or AWS problem:** switch to the second tab on the offline version. It plays the same season.
- **Bedrock is off:** the advisory shows "Standard protocol". Say: "If the AI is down, the app still works using our medicine list."
- **Play is locked:** open the site once with `/#key=` and the demo key. Never read the key out.
- **Running over time:** drop the Hospital step and the Audit log, and keep the alert, Why it fired and Residents.

## 6. Do not say

- "Days earlier" without "in our simulation".
- That the hospital data proves anything, or that the rise was "due to" the medicine purchases.
- "Nobody does this", "first in India", or any patent or paper claim that has not been opened.
- That Nashik live data is real partner-hospital data. It is generated sample data unless a real partnership feed is connected.
- That residents are being messaged live, or that stock reminders are running. Both are off.
