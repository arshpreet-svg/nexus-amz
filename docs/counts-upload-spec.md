# Zero-effort count upload (nightly export from billing software)

Photographing every bill is extra work. Chemists who use billing software could send a nightly aggregate instead. The endpoint exists (`POST /api/counts`); no billing vendor has been contacted and nothing has been tested against a real billing export.

## Format

One CSV file. One row per ward per day per chemist account. No bill text, no names.

```
date,ward,total_bills,gastro,dengue,lepto,malaria,fever,respiratory
2026-07-21,M/E,118,9,0,0,0,14,15
```

- `date`: `YYYY-MM-DD`, from the start of the run up to the current reporting day.
- `ward`: a ward code of the workspace's city. A chemist account may only send its own ward.
- `total_bills`: whole number, 1 to 100000: every bill of the day, not only bills with tracked medicines.
- Group columns: whole numbers from 0 to `total_bills`. A bill with two tracked groups counts once in each. Blank means 0. At least one group column must be present.
- Up to 1,000 rows and 200 KB per request.

## Request

`POST /api/counts` with a signed-in chemist (or administrator) session, body `{"csv": "<file contents>"}`. The response gives `applied`, `held`, `skipped`, `bills`, the date range, and up to 15 problems.

## Rules

- **Same counters as bill photos.** Totals and group counts are added to the same ward-day record that bills update.
- **Chemist code.** If the server requires chemist codes and the request has no valid one, the rows are held, not added, and the response says so (`held`).
- **Once only.** A chemist account can send a ward and day once. A repeat is skipped with a message, so a retried upload cannot double count. Corrections go through the administrator's data-edit tool, which asks for a reason and writes an audit entry.
- **Validation.** Bad rows are skipped and listed; good rows in the same file are still applied.
- **Coverage.** Each upload also counts the chemist account as reporting in that ward that day, which feeds the "reporting chemists changed" flag.

## Dictionary mapping for a vendor

The groups are symptom groups, not product codes. A vendor maps its own products with the medicine dictionary (`backend/src/core/medicines.mjs`, version in `DICT_VERSION`). Products the vendor cannot map should be left out of the group columns but still counted in `total_bills`.

## Not built

Prescription-only counts (the confirmation channel) are not accepted by this endpoint yet, so uploaded counts feed early signals but not prescription confirmation. A WhatsApp or QR shortcut is not built; build it only if a pilot chemist asks for it.
