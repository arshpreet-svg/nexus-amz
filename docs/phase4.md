# Phase 4 status

Each item from the plan, what exists, and what is still missing. Everything here is simulator or single-month evidence unless stated.

| # | Item | Status | What exists | What is missing |
|---|---|---|---|---|
| A | Real-data pilot | Not started | Chemist codes, held bills, privacy note, co-occurrence counters | Chemists, consent, 4 to 8 weeks of bills, BMC counts to compare |
| B | Basket fingerprints | Partly | Per ward-day counters of symptom-group pairs in every trusted bill (no medicine names) | Labelled real bills to learn from; we will not simulate baskets |
| C | Negative-binomial model with pooling | Done, no gain | Pooled dispersion CUSUM, benchmarked: `docs/nb-eval.md` | A reason to switch. The shipped detector is unchanged |
| D | Spatial scan | Done as experiment | `backend/src/core/spatial.mjs`, `docs/spatial-eval.md` | Real ward adjacency and chemist catchments. Not wired into the dashboard |
| E | Officer feedback loop | Built and wired | Real outbreak and False alarm buttons, per-ward Bayesian threshold, `docs/feedback-eval.md` | Real officer labels. In simulation a uniform threshold raise does as well |
| F | Rainfall sensitivity | Hook plus first look | `backend/src/core/rainfall.mjs` (off), June to July rainfall against BMC counts in the Evidence panel | Several monsoons of history to calibrate the number of days |
| G | Hospital-load nowcast | Done as experiment | `backend/src/core/nowcast.mjs`, `docs/nowcast-eval.md` | Real chemist and hospital series. Intervals are too narrow as they stand |
| H | Multi-stream fusion | Not built | Rainfall, search interest and chemist signals each exist on their own | At least two real streams aligned over several seasons to fit and test a combined score |
| I | Passive capture | Not started | Nothing to build yet | Conversations with billing-software vendors and chemist associations |
| J | Equity layer | Not started | Nothing to build yet | BMC dispensary-level data and permission to use it |

Impact estimator: `docs/impact-model.md` (illustrative growth model on each alert card).

Real-noise check: `docs/real-sales-check.md` runs the detector on six years of daily sales from one real pharmacy (public Kaggle set, not Mumbai, no outbreak labels).

## Why H, I and J are not code

A fusion score fitted on one month of rainfall and search data would be decoration, and the evaluation plan says to remove each stream in turn on real history. Items I and J are conversations with outside parties.
