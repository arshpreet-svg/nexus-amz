# Demo video script (under 3 minutes)

Record the screen at 1080p with your voice over it (Windows: Win + Alt + R with Xbox Game Bar, or OBS). Before recording, press **Restart** on the dashboard. Keep the browser zoom at 100%.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | The dashboard header and the empty map | "Every monsoon, Mumbai fights dengue, cholera and leptospirosis. Official surveillance only sees an outbreak after patients reach hospitals, get lab tests and appear in weekly reports. That can cost days." |
| 0:20–0:35 | Scroll to "People visit the chemist days before the hospital" | "But in India, people go to the chemist first. ORS for diarrhoea, papaya-leaf tablets for dengue, doxycycline after floods. Aushadh Radar turns chemist bills into an early-warning system." |
| 0:35–0:55 | Chemist portal: pick ward K/E, click **Use a sample bill**, then **Analyse and report** | "A chemist just photographs a bill. Amazon Textract reads it, and a medicine dictionary plus Claude on Amazon Bedrock sorts each medicine into a symptom group. No patient details are stored, only ward, day and group." |
| 0:55–1:45 | Scroll up and press **Play season**. Let it run until the Govandi alert appears (around 6 Jul). Pause on the alert and the chart. | "Here's a simulated monsoon across all 24 BMC wards. The detector is never told where the outbreaks are. Watch Govandi... it turns orange: diarrhoea medicines are over twice the normal level. The ward team gets an SNS alert with first actions: test the water, chlorinate, stock ORS." Point at the chart: "The black line is chemist bills. The dashed line is hospital reports. Those only start rising later." |
| 1:45–2:15 | Keep playing to around 20 Jul (the dengue alert in Andheri East appears; Govandi shows "Simulated hospitals flag it ... 6 days earlier (simulated)"). | "In the simulation, hospital reports confirmed Govandi six days after our alert. Now a dengue cluster in Andheri East, caught the same way. And notice Kurla: fifteen new chemists joined, bills jumped, but there's no false alarm. We check each group's share of all bills, not just the count." |
| 2:15–2:40 | Scroll to the four proof numbers, then show the architecture diagram in the README | "Across 45 simulated seasons we never tuned on, we flagged 135 out of 135 outbreaks, on average seven days before a simulated hospital series that assumes a one-week lag, with 0.6 false alarms per season. All simulated. It's fully serverless on AWS: S3, API Gateway, Lambda, Textract, Bedrock, DynamoDB, EventBridge and SNS." |
| 2:40–2:55 | Back to the map with red and orange wards | "Aushadh Radar: the bills already exist. We just read them in time. Thank you." |

Tips:
- If you're short on time, use the day slider to jump to 6 Jul and then to 20 Jul instead of playing the whole season.
- Say clearly that the season is simulated. Judges trust honest demos more.
