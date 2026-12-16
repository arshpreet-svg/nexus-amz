# Detector on real pharmacy sales with injected outbreaks

The false-alarm check in `docs/real-sales-check.md` shows how often the detector fires on real noise. This check asks the other half: if an outbreak-like rise is added on top of the same real series, how often and how fast does the detector catch it.

Data: the same public Kaggle "Pharma sales data" set (daily sales of one pharmacy, 8 drug categories, outside India as far as the page says; country not confirmed). Categories are drug classes, not symptom groups.

Method: for each category, an outbreak starts every 7 days from 2016 to 2018. The extra sales ramp linearly over 7 days to a peak multiple of the category's own average of the previous 28 days, then hold to day 21. The extra bills are added to both the category and the day's total. The shipped detector (CUSUM, h = 8, minimum 10 bills in 3 days) runs on the result. A start is excluded if the untouched series already alerts within 7 days before to 21 days after it. A hit is the first alert-level day within 21 days of the start; delay is counted from the start day. The injection is deterministic (no random numbers), so the result is reproducible. 1160 injection windows were used and 72 excluded.

This is not a real outbreak: the shape and size of the rise are my assumption, and the series has no real outbreak in it. It measures the detector's sensitivity against real day-to-day noise, nothing more.

## Detection by size of rise

| Peak level | Injections | Detected | 95% interval | Median delay (days) | 90th percentile delay |
|---|---|---|---|---|---|
| 1.5x normal | 1160 | 3% | 2 to 4% | 9 | 13 |
| 2x normal | 1160 | 10% | 9 to 12% | 7 | 11 |
| 3x normal | 1160 | 48% | 45 to 51% | 6 | 8 |
| 5x normal | 1160 | 82% | 80 to 84% | 4 | 6 |

## By category (peak of 3x normal)

The detector needs at least 10 bills in 3 days, so a category that averages under about one bill a day is almost invisible. A category that is most of all bills is also hard to catch, because its share of bills can hardly rise. The average daily count shows both cases.

| Category | Average bills per day, 2016 to 2018 | Injections | Detected | Median delay (days) |
|---|---|---|---|---|
| M01AB anti-inflammatory (acetic acid) | 5.2 | 153 | 62% | 5 |
| M01AE anti-inflammatory (propionic acid) | 4.0 | 154 | 64% | 6 |
| N02BA aspirin-type analgesic | 3.7 | 154 | 68% | 6 |
| N02BE paracetamol-type analgesic | 30.9 | 154 | 3% | 5 |
| N05B anxiolytic | 8.2 | 130 | 72% | 6 |
| N05C hypnotic | 0.6 | 141 | 9% | 7 |
| R03 obstructive airway drugs | 6.1 | 129 | 58% | 7 |
| R06 antihistamine | 3.0 | 145 | 54% | 6 |

## Reading

The alert gates are strict by design: an alert needs the 3-day count to reach 2.2 times normal and the group's share of all bills to reach 1.7 times normal, as well as the CUSUM score and at least 10 bills in 3 days. So a 1.5x or 2x rise rarely alerts, however long it lasts; the CUSUM score alone passes its limit within days, and the gates are what hold the alert back. The gates are what keep false alarms low (see `docs/real-sales-check.md`), and the price is that moderate outbreaks are missed. The simulator's outbreaks are larger than the moderate rises tested here, which is why its detection rate is near 100%; that number should not be read as general sensitivity.

Two further limits show in the tables. A category that averages under about one bill a day (the hypnotic class here) rarely reaches the 10-bill minimum. And a category that is most of all bills (paracetamol here, about half) can hardly raise its share, so it is almost undetectable. In Mumbai a ward's symptom group will be a small share of that ward's bills, so the share gate matters less, but ward groups are also small, so the minimum count matters more.

This check does not show lead over hospitals, accuracy on real outbreaks or performance in India.
