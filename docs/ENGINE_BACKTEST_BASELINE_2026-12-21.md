# Our Engine — Historical Backtest Baseline
**Evidence date:** 21 December 2026  
**Purpose:** Freeze the current model's measured baseline before any candidate v2 change.  
**Scope:** Independent Our Engine only. Reference Feed results are excluded.

## Method

The stored validation run `10-competition ESPN chronological walk-forward · 2026-12-05` used 906 target-window fixtures across ten competitions from 11 September through 4 December 2026, with 4,277 unique completed ESPN history results and 372 team-schedule requests with zero fetch errors.

For each target fixture, the simulated issue date was the fixture's Lagos-local date minus the selected lead time. Only completed matches whose Lagos-local date was strictly earlier than the simulated issue date were eligible as model history. Same-day results were excluded. One selected forecast per target match/category was evaluated; accumulator coupons were counted as coupon outcomes, not as independent legs.

A separate fixed-lead replay was stored for 0, 1, 3 and 7 days. These are historical ESPN replay diagnostics using currently retrieved schedules/results, not a perfect replay of every historical app refresh or historical bookmaker price.

## Primary fixed-lead results

| Category / market | Lead | Settled | Wins | Hit rate | Mean predicted | ECE | Brier | Brier skill |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low Risk — Double Chance | 0d | 734 | 549 | 74.80% | 78.57% | 3.78% | 0.1879 | +0.33% |
| Football — selected 1X2/Goals | 0d | 429 | 249 | 58.04% | 68.58% | 10.59% | 0.2513 | −3.17% |
| Football VIP — BTTS | 0d | 282 | 163 | 57.80% | 66.55% | 8.75% | 0.2498 | −2.43% |
| Correct Score VIP | 0d | 702 | 82 | 11.68% | 11.71% | 0.72% | 0.1039 | −0.70% |
| Daily 10+ Odds | 0d | 23 coupons | 0 | 0.00% | 8.25% | 8.25% | 0.0069 | — |
| Big Risk Big Money | 0d | 37 coupons | 13 | 35.14% | 39.90% | 4.76% | 0.2326 | −2.08% |

At seven-day lead:

| Category / market | Settled | Wins | Hit rate | Mean predicted | ECE | Brier | Brier skill |
|---|---:|---:|---:|---:|---:|---:|---:|
| Low Risk — Double Chance | 715 | 537 | 75.10% | 78.49% | 3.58% | 0.1869 | +0.04% |
| Football — selected 1X2/Goals | 421 | 240 | 57.01% | 68.49% | 11.48% | 0.2558 | −4.36% |
| Football VIP — BTTS | 274 | 157 | 57.30% | 66.56% | 9.26% | 0.2522 | −3.06% |
| Correct Score VIP | 683 | 81 | 11.86% | 11.71% | 0.64% | 0.1053 | −0.70% |
| Daily 10+ Odds | 24 coupons | 0 | 0.00% | 8.23% | 8.23% | 0.0069 | — |
| Big Risk Big Money | 38 coupons | 13 | 34.21% | 39.98% | 9.06% | 0.2364 | −5.01% |

## Separate category-level diagnostic cohort

A second stored category summary from the 10-competition walk-forward reports the following market-level diagnostics. This cohort is not merged with the fixed-lead table above.

| Our Engine market | Settled sample | Wins | Hit rate | Mean predicted | ECE | Brier skill |
|---|---:|---:|---:|---:|---:|---:|
| Low Risk — Double Chance | 715 | 556 | 77.76% | 78.70% | 1.93% | +1.21% |
| Football — Goals | 332 | 190 | 57.23% | 69.20% | 11.97% | −5.15% |
| Football — 1X2 | 92 | 70 | 76.09% | 68.47% | 10.39% | −0.46% |
| Football VIP — BTTS | 283 | 171 | 60.42% | 66.31% | 6.00% | −1.65% |
| Big Risk — combo coupon | 38 coupons | 9 | 23.68% | 38.52% | 14.84% | −10.37% |
| Daily 10+ — coupon | 20 coupons | 0 | 0.00% | 8.05% | 8.05% | — |

## Interpretation

1. **Low Risk / Double Chance is the strongest current market family.** It is the only major market in these diagnostics with positive Brier skill and low calibration error. Even this is not a profitability claim.
2. **Goals is the clearest model failure.** In the category diagnostic, mean predicted probability was 69.20% while observed hit rate was 57.23%; ECE was 11.97% and Brier skill was −5.15%.
3. **BTTS is overconfident.** Mean predicted probability exceeded observed hit rate by about 5.9 percentage points in the category diagnostic.
4. **1X2 has an insufficient sample and poor calibration.** Its 92-pick diagnostic cohort is too small for strong conclusions and shows negative Brier skill.
5. **Accumulator estimates are not reliable.** The Big Risk and Daily 10+ coupon cohorts are small and show poor calibration; multiplying leg probabilities assumes independence.
6. **Hit rate alone is not an edge.** Actual bookmaker entry and closing-price coverage is 0%, so ROI, CLV and no-vig market-relative skill cannot be established.

## Current database evidence

At the time of this audit, the production database contained:
- 643 rows in `engine_prediction_archive`.
- 1,957 rows in `engine_prediction_versions`.
- 0 rows in `engine_odds_snapshots`.
- 3 validation runs.
- 24 fixed-lead validation metric rows.

The current `engine_prediction_versions` schema does not contain `feature_snapshot` or `feature_snapshot_schema`, although deployed archive function v34 attempts to write them and falls back when the columns are missing. This prevents exact replay of older production predictions from their original model inputs.

## Backtest conclusion

**Current production model: not approved as a proven edge.** Keep all categories in shadow research. Prioritise opponent-adjusted team-strength estimation and rolling market-specific calibration, then rerun a chronological holdout against the frozen baseline. Do not change the Reference Feed or promote a candidate based only on this baseline.
