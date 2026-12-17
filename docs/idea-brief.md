# Idea brief: Aushadh Radar

**Outbreak early warning for Indian cities, from chemist bills.**

## The problem

Every monsoon, Mumbai faces outbreaks of dengue, malaria, leptospirosis and water-borne diarrhoea. They spread fastest in the first week, before anyone officially knows about them.

India's disease surveillance runs through IDSP and municipal health departments. It counts cases only after a patient reaches a hospital, gets a lab test, and the result is entered into a weekly report. By then a cluster has often grown for 1 to 2 weeks. Fogging, water-pipe repairs, doxycycline for flood-exposed residents and hospital preparation all come late.

## The insight

In India, people go to the **chemist first**. A family with diarrhoea buys ORS and zinc. Someone with dengue-like fever buys paracetamol and papaya-leaf tablets for platelets. After wading through flood water, people ask for doxycycline. Mumbai has thousands of chemists, and almost all of them print a bill for every sale.

**Chemist sales are an early, free and city-wide signal of what is making people sick.** Health systems abroad already use this approach, called syndromic surveillance, with pharmacy sales data. We found no open or published Indian chemist-sales surveillance system.

## The solution

1. **Chemist portal.** A chemist photographs a bill or types the medicines. Amazon Textract reads the photo, which is never stored. A dictionary of common Indian brands, plus Claude on Amazon Bedrock for unfamiliar names, maps each medicine to a symptom group: gastro, dengue-like fever, leptospirosis risk, malaria, general fever or respiratory.
2. **Ward-level detection.** For each of the 24 BMC wards and each symptom group, the system compares the last 3 days with the previous 14. It flags only big rises in both the count and the share of all bills. This means a rise in reporting chemists does not trigger false alarms.
3. **Alerts with actions.** When a ward crosses the threshold, Amazon SNS alerts the ward health team. The alert includes an advisory of first actions, such as water testing and chlorination for gastro, breeding checks and fogging for dengue, or doxycycline prophylaxis for leptospirosis.
4. **Dashboard.** A live map of Mumbai's wards shows where signals are rising. Each ward's trend is compared with hospital reports, so officers can see how much earlier the radar warned them.

## Evidence it works

We built a realistic simulator of a monsoon season. It covers 24 wards with population-based bill volumes, seasonal rises and weekday effects. It hides three outbreaks in it (water contamination in Govandi, a dengue cluster in Andheri East, leptospirosis after flooding in Malad), plus a ward where many new chemists join (Kurla). Hospital reports lag the chemist signal by the usual hospital visit, lab test and weekly-report delay.

Across 45 held-out simulated seasons (135 hidden outbreaks):
- **135 of 135** outbreaks were flagged, on average 5.8 days after they truly began.
- That was an average of **7.3 days before** the simulated hospital series flagged them. The hospital delay is our assumption (7 days); at 3, 5 and 10 days the lead is 3.4, 5.3 and 10.5 days.
- There were **0.6 false alarms per season** across all wards and groups.
- With heavy simulated noise, a threshold calibrated from outbreak-free history still flagged 133 of 135, where the earlier z-score detector flagged 100 at the same false-alarm budget.
- All of this is simulated. The next step is a pilot with real chemist data.

## Why it matters

- **Earlier action saves lives.** A week's head start on a dengue or cholera cluster means fogging, clean water and hospital beds arrive before the peak, not after.
- **It costs almost nothing.** The bills already exist, and the whole system runs serverless on AWS for a few paise per bill.
- **Privacy by design.** No patient names, phone numbers or bill photos are stored. Only ward, day and medicine group are kept, and small daily counts are hidden in what the API publishes.
- **It scales.** Any Indian city with municipal wards and chemists can use it. The same pipeline can watch for antibiotic misuse, heat illness or new disease patterns.

## Who uses it

- **Chemists** report bills in seconds. Health departments can encourage this through chemist associations, or link it to e-pharmacy and GST billing software.
- **Ward medical officers and BMC epidemiologists** get alerts and plan responses.
- **City health leadership** sees the city-wide picture on the dashboard.


## Related work and novelty

Pharmacy-sales surveillance is not new. It exists in the US and Europe: the US National Retail Data Monitor collected over-the-counter sales for outbreak detection, and Sabhnani, Neill and colleagues published methods for finding anomalous patterns in pharmacy retail data. A published patent application, WO2001073616, also concerns using retail sales data for health monitoring. Aushadh Radar does not claim to have invented the idea. Pharmacy-sales surveillance exists in the US and Europe. Aushadh Radar adapts it to India: bill photos read by Textract and Bedrock, mapped to BMC wards, with prescription-sales confirmation and officer feedback, and an evaluation that discloses its assumptions. We found no open or published Indian chemist-sales surveillance system, but we did not run a formal search of Indian sources, so we do not say that none exists.

**Open check before any novelty or patent claim.** The legal status and family of WO2001073616 were not verified: the Google Patents page could not be fetched in the build session and a web search returned nothing about it. Someone must open it on Google Patents, Espacenet or WIPO Patentscope and record here whether it is granted, lapsed or withdrawn, and in which countries. The three prior-art references above were named from memory of the literature and have not been opened in this repository's session; open each one before quoting it.
