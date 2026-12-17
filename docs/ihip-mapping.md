# Mapping alerts to IDSP reporting forms

Source read: the legacy IDSP weekly reporting formats at `idsp.mohfw.gov.in/WriteReadData/OldSite/PL_Forms.pdf`. That file holds **Form P** (weekly presumptive reporting, one row per disease or syndrome, number of cases) and **Form L** (weekly laboratory reporting: samples tested and found positive, plus a line list). **Form S was not in that file and has not been read.** The current IHIP screens and import formats have not been read either; whether IHIP accepts an external early-warning feed is a question for NCDC (see `docs/outreach-drafts.md`). This mapping is a design aid, not a statement of what IHIP accepts.

## Form P (presumptive, weekly)

| Form P field | Closest Aushadh Radar field | Gap |
|---|---|---|
| Name of reporting institution | "Pharmacy bills read by Aushadh Radar" (`source` column) | Not an institution that sees patients |
| State, District, Block/Town/City | `city`, `ward_name` and `ward_code` | Ward is finer than a block; mapping to IDSP units must be agreed |
| IDSP reporting week (start date, end date, date of reporting) | `signal_start_date`, `as_of_date` | The export is per signal, not per week |
| Disease or syndrome rows | `symptom_group` (see below) | Our groups are medicine-purchase groups, not clinical diagnoses |
| **No. of cases** | none | **Cannot be filled.** The radar counts bills, not patients. `observed_bills_3d` must not be entered in this column |
| Total new OPD attendance | none | Not available |
| Action taken in brief if unusual increase noticed | `officer_review` (real signal, false alarm, not reviewed) and `data_flags` | Closest match; the officer's action text is not recorded |
| Officer in charge, name, signature | none | No named reporting officer in the export |

Symptom group to Form P row:

| Aushadh Radar group | Form P row |
|---|---|
| Diarrhoea / gastro | 1. Acute diarrhoeal disease (including acute gastroenteritis) |
| Dengue-like fever | 6. Dengue / DHF / DSS (the signal is papaya-leaf tablet purchases, not a diagnosis) |
| Leptospirosis risk | 17. Leptospirosis (the signal is doxycycline purchases after flooding, not a diagnosis) |
| Malaria | 5. Malaria |
| General fever | 14. Fever of unknown origin (PUO) |
| Cough / respiratory | 15. Acute respiratory infection / influenza-like illness |

## Form L (laboratory, weekly)

Form L records samples tested and samples found positive per disease, with a line list. The radar has no laboratory data, so nothing in the export maps to Form L. A hospital that sends laboratory results to the platform (see the hospital CSV import) would be the source, not the radar.

## What the export is

`GET /api/events/export` returns one row per alert, as JSON with a ready-made CSV. Columns: `signal_id`, `as_of_date`, `city`, `ward_code`, `ward_name`, `symptom_group`, `signal_start_date`, `status`, `alert_active`, `peak_level`, `hospital_flag_date`, `observed_bills_3d`, `expected_bills_3d`, `ratio_to_normal`, `officer_review`, `data_flags`, `source`, `note`.

Rules enforced in code and tested:
- It goes through the same privacy view as the dashboard, so a 3-day count made of cells below 5 is blank, and expected counts are whole numbers.
- It never uses the words "cases" or "outbreak confirmed". Status values are "early signal", "supported by prescription sales" and "supported by hospital reports".
- Every row carries the note "Unverified signal from pharmacy sales. It is not a count of patients."
- Cells that start with `=`, `+`, `-` or `@` are prefixed so a spreadsheet will not run them as formulas.
- Only roles that may see the dashboard can export, and each export is written to the audit log.

## Gaps to settle with NCDC and BMC

1. Whether an unverified signal can be submitted through IHIP at all, and in what format.
2. Which administrative unit an IDSP reporter would assign a BMC ward to.
3. Whether "number of cases" can be left blank for a signal-only report.
