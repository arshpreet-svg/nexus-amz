# Detector on real daily pharmacy sales (false-alarm check)

Data: daily sales of one pharmacy, 8 drug categories, 1/2/2014 to 10/8/2019 (2106 days), the public "Pharma sales data" set on Kaggle (CC BY-NC 4.0; copy read from a public GitHub mirror). The pharmacy is, as far as the dataset page says, outside India; I did not confirm the country. Categories are drug classes, not symptom groups, and there are no outbreak labels, so this is a noise check, not a detection test.

Method: each category is a series, the day's total across the 8 categories is the denominator, the threshold is calibrated on 2014 to 2015 so that the average over categories is at most 1 alert episode per category-year, and alerts are counted on 2016 to 2018 (1096 days). Counts are rounded to whole units; minimum count 10.

| Setting | Threshold h | Alert episodes per category-year, 2016 to 2018 |
|---|---|---|
| Shipped default | 8 | 0.87 |
| Calibrated on 2014 to 2015 | 8 | 0.87 |

Per category at the shipped default (episodes per year): M01AB 0.33, M01AE 0, N02BA 0, N02BE 0, N05B 2.33, N05C 1.33, R03 2.33, R06 0.67.

Per category at the calibrated threshold: M01AB 0.33, M01AE 0, N02BA 0, N02BE 0, N05B 2.33, N05C 1.33, R03 2.33, R06 0.67.

Dates of R03 (obstructive airway drugs) episodes at the shipped default: 5/20/2016, 8/5/2016, 10/4/2016, 9/17/2017, 9/26/2017, 10/1/2017, 8/21/2018.

## Reading

Alert episodes here are not necessarily false: real sales rise with seasons, and nothing labels them. The check shows how often the detector fires on real, noisy, single-pharmacy data and whether threshold calibration carries over from one period to the next. It says nothing about detection of outbreaks or about Mumbai.
