# Our Engine v2 Candidate — Walk-Forward Backtest
**Run date:** 21 December 2026 | **Candidate:** `opp-adjusted-poisson-v2.0.0-candidate` | **Status:** isolated shadow candidate, not deployed.

## Data and controls
- ESPN public team schedules; 10 competitions; 186 teams; 372 team-season schedule requests.
- 4,915 unique completed matches retrieved across 2025/2026 schedules.
- 906 completed target fixtures from 11 Sep to 4 Dec 2026 (Africa/Lagos dates).
- 849 common eligible fixtures had at least six prior matches for both teams; 57 were excluded by the sample-quality gate.
- For each fixture, only completed matches with Lagos-local dates strictly earlier than the target date were admitted. V1 and V2 were evaluated on the same 849 fixtures.
- No Reference Feed data was read or modified.

## Candidate
V2 is a regularised, recency-weighted Poisson regression with separate opponent-adjusted team attack and defence strengths. Prototype parameters: 180-day half-life, ridge 1.5, 32 iterations, six-match minimum, 0–12 score grid. Optional Platt calibration uses at least 100 earlier out-of-sample forecasts. No xG, lineups, injuries, rest, market prices or closing odds are used.

The pure model is isolated at `supabase/functions/_shared/football-model-v2.mjs`; it has no network, database, browser or Reference Feed dependency. Four Node tests cover date cutoffs, minimum sample size, probability bounds, 1X2 normalisation and calibration gating.

## Full-window market results (849 fixtures each)

| Market | Model | Hit rate | Mean p | Brier | Log loss | ECE |
|---|---|---:|---:|---:|---:|---:|
| 1X2 | v1 | 49.00% | 51.94% | 0.23741 | 0.66708 | 3.17% |
| 1X2 | v2 raw | 52.53% | 52.22% | 0.23616 | 0.66505 | 2.80% |
| 1X2 | v2 calibrated | 52.53% | 50.61% | 0.23821 | 0.67014 | 2.64% |
| Double Chance | v1 | 75.15% | 78.75% | 0.18679 | 0.56052 | 4.24% |
| Double Chance | v2 raw | 77.15% | 78.81% | 0.17331 | 0.52774 | 2.14% |
| Double Chance | v2 calibrated | 77.15% | 75.53% | 0.17567 | 0.53367 | 2.92% |
| Goals O/U 2.5 | v1 | 56.42% | 62.21% | 0.25045 | 0.69719 | 5.81% |
| Goals O/U 2.5 | v2 raw | 55.12% | 61.27% | 0.24894 | 0.69275 | 6.16% |
| Goals O/U 2.5 | v2 calibrated | 55.12% | 55.77% | 0.24597 | 0.68517 | 2.09% |
| BTTS | v1 | 56.77% | 59.95% | 0.24402 | 0.68144 | 3.30% |
| BTTS | v2 raw | 56.42% | 58.76% | 0.24533 | 0.68415 | 2.34% |
| BTTS | v2 calibrated | 56.42% | 56.18% | 0.24524 | 0.68368 | 1.94% |
| Correct Score | v1 | 10.72% | 11.27% | 0.09617 | 0.34241 | 1.37% |
| Correct Score | v2 raw | 11.43% | 11.59% | 0.10147 | 0.35636 | 1.27% |
| Correct Score | v2 calibrated | 11.43% | 11.08% | 0.10147 | 0.35656 | 0.45% |

Lower Brier, log loss and ECE are better. Hit rate alone is not a proper scoring rule.

## Later temporal holdout: 10 Nov–4 Dec (218 common fixtures)

| Market | Model | Hit rate | Mean p | Brier | Log loss | ECE |
|---|---|---:|---:|---:|---:|---:|
| 1X2 | v1 | 50.46% | 53.54% | 0.24898 | 0.69209 | 6.31% |
| 1X2 | v2 raw | 55.05% | 53.99% | 0.24468 | 0.68531 | 6.19% |
| 1X2 | v2 calibrated | 55.05% | 54.12% | 0.24548 | 0.68845 | 5.76% |
| Double Chance | v1 | 77.52% | 79.44% | 0.17685 | 0.54040 | 3.44% |
| Double Chance | v2 raw | 79.36% | 79.66% | 0.16184 | 0.50249 | 1.16% |
| Double Chance | v2 calibrated | 79.36% | 78.05% | 0.16242 | 0.50404 | 2.38% |
| Goals O/U 2.5 | v1 | 58.72% | 63.34% | 0.24262 | 0.68200 | 6.80% |
| Goals O/U 2.5 | v2 raw | 55.96% | 61.71% | 0.24078 | 0.67708 | 6.32% |
| Goals O/U 2.5 | v2 calibrated | 55.96% | 55.25% | 0.24063 | 0.67436 | 3.31% |
| BTTS | v1 | 61.01% | 60.39% | 0.23687 | 0.66609 | 4.62% |
| BTTS | v2 raw | 58.26% | 58.80% | 0.24499 | 0.68351 | 3.27% |
| BTTS | v2 calibrated | 58.26% | 56.45% | 0.24436 | 0.68185 | 2.37% |
| Correct Score | v1 | 13.30% | 11.15% | 0.11729 | 0.40115 | 2.77% |
| Correct Score | v2 raw | 13.76% | 11.48% | 0.12050 | 0.40829 | 2.75% |
| Correct Score | v2 calibrated | 13.76% | 10.83% | 0.12022 | 0.40775 | 3.14% |

## Category holdout
- **Low Risk / Double Chance:** v1 169/218 (77.52%), Brier 0.17685, ECE 3.44%; v2 raw 173/218 (79.36%), Brier 0.16184, ECE 1.16%. Strongest improvement.
- **Football selector:** v1 97/147 (65.99%), Brier 0.23052, ECE 8.58%; experimental hybrid 51/79 (64.56%), Brier 0.23216, ECE 6.28%. Hybrid generated 46% fewer picks; not a like-for-like improvement.
- **Football VIP / BTTS:** retain v1; holdout 60/96 (62.50%), Brier 0.23511, ECE 3.97%.
- **Correct Score VIP:** retain v1; holdout 28/201 (13.93%), Brier 0.12242, ECE 3.14%.

## Calibration correction
An early exploratory calibration pass updated its training sample after each fixture, allowing one result to influence another fixture on the same date. Those preliminary numbers were discarded. Every calibrated result above uses a calibrator frozen at the start of each Lagos-local date and updated only after all fixtures on that date have been scored.

## Decision
- Advance **Double Chance v2 raw** to a longer isolated shadow test.
- Continue testing **1X2 v2 raw** and **Goals v2 with prior-only calibration**; neither is approved for production yet.
- Retain v1 for **BTTS** and **Correct Score**.
- No production frontend or Edge Function was switched.

The 218-fixture holdout is useful but not large enough for final promotion, particularly by league. The production odds-snapshot table has zero observations, so ROI, CLV and value versus a complete no-vig bookmaker baseline remain unmeasured. A fresh future holdout with verified price capture is required before claiming a reliable betting edge.

## Further tuning and promotion caution

An exploratory hyperparameter scan was run on the 10 November–4 December temporal period after the initial candidate comparison. The ridge-4 / intercept-prior-5 variant improved holdout Brier for 1X2 (0.24344) and Goals (0.23995), while the current v2 configuration remained strongest on several calibration measures. No single parameter set dominated every market; BTTS and Correct Score remained weaker than v1.

Because this period has now been used for exploratory hyperparameter comparison, it is no longer a blind holdout. Freeze the chosen configuration using training-window evidence only and evaluate it on a fresh future 90-day holdout before any promotion. The candidate defaults remain unchanged; the optional intercept prior is exposed for controlled experiments, not enabled in the shadow endpoint.

## Operational caveats

The feature-snapshot migration was attempted but not applied: the Supabase connection rejected `ALTER TABLE` in a read-only transaction (SQLSTATE 25006). The endpoint remains source-only; before deployment it needs authentication, rate limiting and caching because it fans out to many ESPN schedule requests. CORS alone is not an access-control mechanism.
