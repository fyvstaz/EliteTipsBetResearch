# XKP Forecast Validation & Implementation Status — 9 December 2026

## Release verification

- GitHub repository: `fyvstaz/EliteTipsBetResearch`
- Production site: https://fyvstaz.github.io/EliteTipsBetResearch/
- Release build at initial verification: `20261209-73`; forecast-snapshot UI release: `20261209-74`; full multi-sport input snapshot release: `20261209-76` — **deployed and verified live**. GitHub Actions run `48253552936` completed successfully on commit `7f7dd53a98d93c608c115abbea70ee8b2e870deb`; all 15 frontend regression tests passed and live HTML/JavaScript asset references were checked.
- Confirmed deployed commit before this report: `b4f235e7409b475d1c80b49d8e3ac5bc7e24b593`
- GitHub Actions run `48247481366`: **success**. Both the frontend validation/build job and Pages deployment job completed successfully.
- The follow-up commits in this implementation trigger another Pages workflow; verify the latest run before treating those follow-up documentation/UI changes as live.

## Work completed in this implementation

1. Deployed `engine-prediction-archive` Edge Function version **29**. Version 26 introduced the structured snapshot writer and null-safe values; version 27 added verified league allowlisting; version 28 added bounded recent-match inputs for football; version 29 added corresponding input snapshots for basketball and tennis.
2. Synchronized the exact deployed version 29 source into `supabase/functions/engine-prediction-archive/index.ts` so the live function is version-controlled alongside the app.
3. The forecast payload now includes the recent match/result rows actually used by the football, basketball and tennis models, not just the final probability.
4. The structured snapshot records football's recent team matches, league scoring baselines, venue fallback, model parameters and derived attack/defence features; basketball's recent team game rows, points-for/against and margin features; and tennis's recent player win/loss results, weighted win rates and Bayesian/logistic parameters.
5. Version 29 sanitizes and bounds each history array to 12 rows per side/player. It attempts to save the structured object into `engine_prediction_versions.feature_snapshot`; the schema marker is `xkp-model-inputs-v1`.
6. For backward compatibility, if the two new database columns are not installed, version 29 retries the existing immutable version write without the new fields. Existing prediction archiving therefore continues; the function returns `feature_snapshots_persisted=false` and a clear migration notice rather than silently pretending the structured snapshot was saved.
7. Updated the app's save notice to tell the user whether structured feature snapshots were actually persisted. No prediction probabilities or model parameters were changed by snapshot instrumentation.
8. Added regression tests for snapshot-status messaging, football/basketball/tennis input propagation, sanitizer coverage, and verified league mappings.
9. Added the additive SQL patch at `ops/supabase-production-remediation-2026-12-09.sql` and reproducible Brier/log-loss/calibration queries at `ops/forecast-validation-metrics.sql`.
10. Expanded the live ESPN fixture feed, team-history lookup, and archive league validation with four verified competitions: Argentina League (`arg.1`), Argentina B League (`arg.2`), Portugal Cup (`por.taca.portugal`), and USA League / MLS (`usa.1`). The matching Edge Functions are now version **5 / 5 / 29** and their sources are tracked in the repository.
11. Verified ESPN league slugs, team directories, and completed team-schedule history before enabling those four competitions. Added regression checks that all three server functions share the same mapping.

No prediction probabilities, category thresholds, feed records, or historical archive rows were changed by this work.

## Current database security blocker

The live project query confirmed:

- `public.engine_validation_lead_time_metrics`: RLS **disabled**.
- Broad table grants exist for both `anon` and `authenticated`, including SELECT/INSERT/UPDATE/DELETE and other privileges.
- `engine_validation_category_metrics` and `engine_validation_runs`: RLS enabled.

The intended remediation is included in the SQL patch: enable RLS, revoke all privileges from PUBLIC/anon/authenticated, and grant the required table operations to `service_role`.

**The database change is not yet applied.** Both the direct SQL route and the migration route returned PostgreSQL error `25006: cannot execute ALTER TABLE in a read-only transaction`. The Supabase connector can read this project's schema but its current SQL execution context refuses DDL. The patch is ready, but do not report the table as secured until it is run through a writable Supabase SQL Editor/migration session and verified.

The same patch adds the two structured snapshot columns. Until that is applied, Edge Function v25 safely falls back to the existing version schema.

## Forecast archive evidence

The live archive currently contains server-recorded production versions from earlier engine releases:

| Model version | Forecast versions | Pre-kickoff timestamp records | Notes |
|---|---:|---:|---|
| `20261207-55` | 88 | 88 | Most recent recorded engine cohort |
| `20261205-46` | 867 | 866 | Larger earlier cohort |
| Legacy estimated versions | 152 | 148 | Excluded from precise price/CLV validation |

No `20261209-72` forecast versions had been written at the time of this database check. Build `20261209-73` is the website release/cache version; `20261209-72` remains the model-version label passed by the current frontend because the watchlist-only build did not change the prediction algorithm.

### Recent model version 55, settled archive outcomes

| Category / market | Settled | Wins | Hit rate | Mean model probability |
|---|---:|---:|---:|---:|
| Low Risk Tips — Double Chance | 32 | 30 | 93.8% | 76.4% |
| Football — 1X2 | 5 | 5 | 100.0% | 64.7% |
| Football — Goals | 16 | 6 | 37.5% | 63.6% |
| Higher Odds — Goals | 0 | 0 | — | 61.9% |
| Balanced Value — Goals | 0 | 0 | — | 61.9% |
| Basketball Tips — Moneyline | 0 | 0 | — | 69.0% |
| Daily 10+ Odds — 1X2 / BTTS / Goals | 0 | 0 | — | 64–68% |

These are small, immature cohorts, not a claim of profitability. The 5/5 1X2 result is too small to establish performance. The 6/16 Football Goals result is a warning that this market needs scrutiny, but it is not enough on its own to justify a permanent model rewrite.

The larger earlier version 46 cohort also shows mixed results: Low Risk Double Chance 519/690 (75.2%) against 79.2% mean predicted probability; Football VIP BTTS 18/33 (54.5%) against 66.1%; Football 1X2 4/9 (44.4%) against 70.5%; and Football Goals 23/33 (69.7%) against 70.7%. The samples are still not sufficient for strong league-level conclusions.

### Proper scoring and calibration diagnostics

The following were computed from immutable production-save versions joined to settled outcomes. Lower Brier score and log loss are better; they are diagnostics, not standalone profitability measures.

| Model version | Category / market | n | Brier | Log loss | Mean predicted | Observed |
|---|---|---:|---:|---:|---:|---:|
| 20261207-55 | Low Risk — Double Chance | 32 | 0.0909 | 0.3452 | 76.4% | 93.8% |
| 20261207-55 | Football — Goals | 16 | 0.3019 | 0.7998 | 63.6% | 37.5% |
| 20261207-55 | Football — 1X2 | 5 | 0.1249 | 0.4359 | 64.7% | 100.0% |
| 20261205-46 | Low Risk — Double Chance | 690 | 0.1873 | 0.5653 | 79.2% | 75.2% |
| 20261205-46 | Football — Goals | 33 | 0.2145 | 0.6226 | 70.7% | 69.7% |
| 20261205-46 | Football VIP — BTTS | 33 | 0.2597 | 0.7140 | 66.1% | 54.5% |
| 20261205-46 | Football — 1X2 | 9 | 0.3138 | 0.8366 | 70.5% | 44.4% |
| 20261205-46 | Daily 10+ — Goals | 9 | 0.2832 | 0.7715 | 76.2% | 55.6% |

Calibration bands show the recent version 55 cohort is uneven: its 60–69% band was 19 picks at 47.4% observed, while its 70–79% band was 30 picks at 93.3% observed. The 80–89% band had only four picks. Version 46's 70–79% band was 468 picks at 71.4% observed, and its 90–100% band was 24 picks at 75.0% observed. This reinforces the need to calibrate by model version, market and probability band rather than apply one blanket correction.

The read-only SQL used to reproduce these diagnostics is tracked at `ops/forecast-validation-metrics.sql`.

## What cannot honestly be called complete yet

- **Historical chronological replay:** older archive rows do not preserve the full model feature matrix as it existed at each forecast time. A retrospective replay using today's features would introduce look-ahead bias. Do not present it as a valid backtest.
- **Structured feature snapshots:** the Edge Function support is deployed, but persistence of the new JSONB snapshot remains disabled until the SQL patch is applied.
- **RLS remediation:** prepared but not applied because the connected SQL execution context is read-only.
- **ROI and CLV:** no adequate verified bookmaker entry/closing quote coverage exists. Model fair odds are not bookmaker prices; do not infer ROI or CLV from them.
- **Remaining competition requests:** Turkey 2 League, Denmark Cup, Romania League, Algeria League, and Croatia League remain withheld because the current ESPN league catalogue did not expose verified slugs for those requested competitions. Denmark's top division (`den.1`) is not Denmark Cup. Do not map them to a different competition just to increase fixture counts.

## Verification gate before model changes

1. Apply the SQL patch and verify RLS is enabled, public/authenticated grants are absent, and the snapshot columns exist.
2. Load the live app and refresh Our Own Engine; verify the UI says structured model-input snapshots were saved.
3. Confirm a new version row contains a non-empty `feature_snapshot`, a `feature_snapshot_schema` of `xkp-model-inputs-v1`, a server timestamp, and a kickoff later than the timestamp.
4. Collect a meaningful chronological settled sample by market and league; report Brier score, log loss, calibration, hit rate and confidence intervals.
5. Capture actual pre-match bookmaker entry and closing prices before reporting ROI/CLV.
6. Change model weights or category gates only when the time-ordered evidence supports the change.

## Preservation

Existing feeds, categories, archive records, model probability calculations and prediction thresholds were preserved. No historical data was deleted, no category was removed, and no bookmaker price was fabricated.
