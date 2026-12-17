# Bill reading on simulated bills

**Everything here is simulated.** 2000 synthetic bills per row (seed 501) are built from medicine names in the project's own dictionary, with random dosage-form and strength words and random character errors. The dictionary matcher then reads each line, once with exact matching only and once with the fuzzy matching added later (one or two wrong characters allowed in names of 6 or more letters), and the scorer in `backend/src/eval/ocr-score.mjs` compares the result with what the bill was built from.

## What this does and does not show

- It tests only the step from text to medicine and symptom group (the dictionary matcher, with and without fuzzy matching). It does not test Textract, handwriting, photo quality, Devanagari text, or brand names that are missing from the dictionary. In the deployed system those go to the Bedrock model, which is not measured here.
- The first row scores 100% because the bills are built from the same dictionary. The useful rows are the ones with errors, and even they rest on my assumed error model (random substitutions and deletions), not on real Textract output.
- It says nothing about real bills. The real measurement still needs scanned bills with a typed answer key: see `docs/ocr-eval.md`.

| Matching | Reading errors | Lines | Lines the dictionary could not match | Medicines found (recall, 95% interval) | Correct among those found (precision) | Right symptom group among found |
|---|---|---|---|---|---|---|
| Exact only | No reading errors (by construction a perfect score) | 4944 | 0.0% | 100.0% (99.9 to 100.0) | 100.0% (99.9 to 100.0) | 100.0% (99.9 to 100.0) |
| Exact only | Light: about 1 in 50 characters wrong | 5017 | 9.5% | 90.5% (89.6 to 91.3) | 100.0% (99.8 to 100.0) | 100.0% (99.9 to 100.0) |
| Exact only | Moderate: about 1 in 20 | 4966 | 22.6% | 77.3% (76.1 to 78.4) | 99.9% (99.7 to 100.0) | 100.0% (99.9 to 100.0) |
| Exact only | Heavy: about 1 in 10 | 5068 | 40.1% | 59.6% (58.3 to 61.0) | 99.6% (99.3 to 99.8) | 100.0% (99.9 to 100.0) |
| With fuzzy matching | No reading errors (by construction a perfect score) | 4944 | 0.0% | 100.0% (99.9 to 100.0) | 100.0% (99.9 to 100.0) | 100.0% (99.9 to 100.0) |
| With fuzzy matching | Light: about 1 in 50 characters wrong | 5017 | 2.3% | 97.6% (97.2 to 98.0) | 100.0% (99.9 to 100.0) | 100.0% (99.9 to 100.0) |
| With fuzzy matching | Moderate: about 1 in 20 | 4966 | 6.0% | 93.9% (93.2 to 94.6) | 99.9% (99.8 to 100.0) | 100.0% (99.9 to 100.0) |
| With fuzzy matching | Heavy: about 1 in 10 | 5068 | 14.1% | 85.6% (84.6 to 86.5) | 99.7% (99.5 to 99.8) | 100.0% (99.9 to 100.0) |

When the dictionary cannot match a line, the line is kept for the AI fallback. Those lines are not counted as wrong here, only as not found.
