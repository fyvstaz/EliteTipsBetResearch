# Prediction Quality Review — 9 December 2026

## Scope and evidence

This review uses the platform's stored validation runs and production selector code. The large replay covers 10 competitions, 4,277 unique completed ESPN results and 906 target-window fixtures across 11 September–4 December 2026. It uses chronological issue-date cutoffs (completed matches strictly before the simulated issue date), but it is a fixed-lead historical replay using currently retrieved ESPN schedules/results, not a perfect replay of every historical app refresh.

The active research gate requires at least 300 settled independent outcomes, at least 300 distinct fixtures (or coupon outcomes for accumulator categories), five leagues, 90 calendar days, 90% verified entry and closing price coverage, ECE no greater than 5%, Brier skill versus a complete no-vig bookmaker baseline, positive lower 95% ROI confidence bound, and positive CLV. Actual bookmaker snapshot coverage is currently 0%; therefore all categories remain WITHHOLD.

## What the current code did

- Football VIP: BTTS Yes/No, model probability at least 60%, model fair odds 1.30–1.6667, six-match team sample floor.
- Daily 10+ Odds: excludes Double Chance and Correct Score, accepts model fair odds 1.25–1.6667 and at least 60% per leg, then multiplies up to ten legs. The number shown is model fair odds, not a bookmaker accumulator quote.
- Big Risk Big Money: excludes Double Chance and Correct Score, accepts 1.25–1.6667 fair odds and at least 60% probability, sorts legs by descending fair odds, then combines up to four legs to reach 2.00. Because fair odds are the inverse of probability, sorting by the largest fair odds tends to choose the weakest probability among eligible legs.

The engine model is a venue-aware weighted Poisson approach: last 12 team results, 0.90 recency decay, venue-specific history when six observations exist, otherwise all-venue fallback, and a five-match league shrinkage prior. The production sample floor is six per team. The model does not currently use verified bookmaker prices, lineups, injuries or event-level xG. A Dixon–Coles correction is used only in selected profiles, and such corrections need league-specific validation rather than blanket adoption.

## Stored results

### Football VIP / BTTS

The fixed-lead replay reports:

| Lead time | Settled picks | Hit rate | Mean predicted probability | ECE | Brier skill vs empirical base rate |
|---|---:|---:|---:|---:|---:|
| 0 days | 282 (163W/119L) | 57.80% | 66.55% | 8.75% | -2.43% |
| 7 days | 274 (157W/117L) | 57.30% | 66.56% | 9.26% | -3.06% |

A separate category summary reports 283 settled BTTS selections, 60.42% hit rate, 66.31% mean probability, 5.997% ECE and -1.65% Brier skill. These are different cohorts/runs and should not be merged. Both indicate overconfidence and no demonstrated probability skill.

### Daily 10+ Odds

The fixed-lead replay reports 0 wins from 23 coupons at 0-day lead (mean predicted coupon probability 8.25%) and 0 wins from 24 coupons at 7-day lead (mean predicted probability 8.23%). This is a serious warning, but the sample is too small to estimate a stable long-run rate. The coupons were evaluated as coupon outcomes, not as independent constituent legs.

### Big Risk Big Money

The primary category summary reports 9 wins from 38 coupons (23.68%) against 38.52% mean predicted coupon probability, 14.84% ECE and -10.37% Brier skill. The fixed-lead table is a different replay cohort:

| Lead time | Settled coupons | Hit rate | Mean predicted probability | ECE | Brier skill |
|---|---:|---:|---:|---:|---:|
| 0 days | 37 | 35.14% | 39.90% | 4.76% | -2.08% |
| 3 days | 38 | 36.84% | 39.94% | 5.41% | -1.18% |
| 7 days | 38 | 34.21% | 39.98% | 9.06% | -5.01% |

All these records remain WITHHOLD. The different sample counts/results reflect distinct validation cohorts, not one merged sample. No actual entry or closing bookmaker prices exist, so ROI and CLV cannot be established.

## Diagnosis

1. **The word VIP was not backed by a VIP standard.** The deployed rule was only a BTTS market filter plus a 60% threshold and narrow fair-odds band. It did not require stronger confidence or more evidence than the general engine.
2. **The accumulator totals were not bookmaker prices.** The platform multiplied model fair odds, but no actual bookmaker quote snapshots had been captured. List View also did not make the combined coupon total prominent.
3. **Big Risk selected the weakest eligible legs first.** Sorting descending by fair odds is equivalent to prioritising lower probabilities within the allowed range. This conflicts with a quality-first strategy.
4. **Coupon probabilities are fragile.** Multiplying leg probabilities assumes independence. Even when fixtures are distinct, the product has not been empirically calibrated at coupon level and can be materially overconfident.
5. **The model is relatively sparse.** Six matches per team, results-only team attack/defence estimates, and no lineup/injury/market-price inputs can miss important match context and create unstable estimates.
6. **Accuracy is not value.** A high hit rate alone cannot establish positive expected value. Entry prices, closing prices, margin removal, ROI uncertainty and CLV are needed.

## Implemented selector changes (shadow mode only)

### Football VIP
- BTTS only.
- Model probability at least 75%.
- At least eight recent matches for each team.
- Model fair odds 1.25–1.40.
- The UI states the VIP criteria and explicitly says it is not a proven edge.

### Daily 10+ Odds
- 7–10 legs, one per league and one per fixture.
- Each leg at least 70% model probability and model fair odds 1.30–1.54.
- The accumulator is shown only if the product of model fair odds is at least 10.000.
- If the quality/coverage gates do not produce a valid coupon, it is withheld rather than padded with weak legs.
- A prominent summary shows combined model fair odds and the naive product of leg probabilities, clearly labelled as an uncalibrated independence estimate and not bookmaker odds.

### Big Risk Big Money
- 3–4 legs, one per league and one per fixture.
- Each leg at least 75% model probability and model fair odds 1.25–1.40.
- Selects the highest-probability eligible leg first (not the highest fair odds).
- Publishes only when combined model fair odds reach at least 2.000.
- Shows the naive combined probability and clearly labels it uncalibrated and shadow-only.

The archive Edge Function now validates the new probability/price bands, minimum sample for VIP, coupon leg counts, unique matches/leagues, a shared coupon name/total, and that the stated combined fair odds match the product of leg fair odds.

**Important:** these selector changes are not yet validated by a fresh historical replay. They are a more conservative, auditable selection policy, not proof of improved hit rate or profitability. Do not move these categories out of shadow mode until a new chronological replay and actual price capture satisfy the research gate.

## External research used

- [Simple models can predict football — and beat the odds? Lessons from the German Bundesliga (2026)](https://journals.sagepub.com/doi/10.1177/22150218261416681): stresses out-of-sample calibration and shows market probabilities generally calibrate better by outcome in the studied league.
- [Domain-Driven Identification of Football Probabilities (2025)](https://www.mdpi.com/2227-7390/13/24/3976): studies 359,035 matches and compares probability inference with bookmaker-margin effects; supports using complete de-vigged market prices as a benchmark.
- [Dixon–Coles Match Predictor — Football Data Science](https://www.footballdatascience.co.uk/models/dixon-coles): explains that low-score corrections can help in some competitions and barely help or worsen metrics in others; validate per league.
- [Compounding an Edge? Expected Utility and the Puzzle of Parlay Betting (2026)](https://www.karlwhelan.com/Papers/Parlays.pdf): analyses the additional risk of combining multiple legs and why more legs do not automatically improve expected utility.

## Separate security finding

Supabase reports that `public.engine_validation_lead_time_metrics` has Row Level Security disabled. It contains validation data and is exposed to the Data API roles. I did not change it automatically because enabling RLS without a deliberate access policy could break access. The project owner should decide whether this table should be private; if so, enable RLS and define the intended read/write policies.
