# Bill reading accuracy

**Status: not measured.** No real bills have been run through the reader yet, so there is no accuracy figure. Do not quote one. What exists is the scoring tool and the protocol below; the number appears here once the steps are done.

## Protocol (2 to 3 hours)

1. Collect 30 to 50 real printed pharmacy bills (friends, family or a local chemist), with permission. Cover or remove names and phone numbers before photographing. Photograph them as a chemist would, in normal light.
2. For each bill, type the true list of medicine names into `truth.csv`, with a `group` column where the symptom group is obvious:

   ```
   bill_id,medicine,group
   b01,Electral,gastro
   b01,Dolo 650,fever
   ```

3. Run each photo through the portal (photo path) and copy the extracted medicines and the groups the system assigned into `extracted.csv`, same columns, one row per extracted medicine.
4. Run `node scripts/ocr-score.mjs truth.csv extracted.csv`. It rewrites this file with recall, precision and symptom-group accuracy, each with a 95% Wilson interval, the ten commonest misses and the ten commonest extras.
5. Add the fixable misses (abbreviations, brand variants) to the medicine dictionary in `backend/src/core/medicines.mjs`, bump `DICT_VERSION`, and re-run to see the change.

Names are compared after the dictionary maps them to a generic name, so "Electral" and "ORS powder" count as the same medicine. A name the dictionary does not know is compared as plain lower-case text.

With 30 bills the intervals are wide. Report it as a pilot-scale measurement. Handwritten bills, Marathi or Hindi bills and low-light photos are separate cases to test.
