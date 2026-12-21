# Our Engine — Architecture and Model Upgrade Audit
**Audit date:** 21 December 2026  
**Scope:** Our Own Engine only. The Elite Reference Feed is explicitly out of scope.

## Executive assessment

The current independent football model is a browser-executed, venue-aware weighted Poisson model. It is a reasonable baseline, but the historical validation does not show reliable probability skill across all markets. Low Risk / Double Chance is the strongest market family. Goals, BTTS and parts of 1X2 are materially overconfident in the available chronological replay.

The most important upgrade is not another probability threshold. It is to make the engine reproducible and server-authoritative, improve opponent-adjusted strength estimation, add market-specific calibration trained only on prior outcomes, and compare every candidate against both the frozen baseline and a complete no-vig market benchmark.

No candidate should replace the production model until a genuinely out-of-sample walk-forward replay shows a material improvement. The current branch is an isolated source synchronisation and audit; it does not change live predictions.

## Verified production architecture

| Component | Live state | Responsibility |
|---|---:|---|
| `docs/static/app.js` | GitHub Pages frontend | Contains the current football model calculation, category selectors, orchestration, and presentation logic |
| `engine-fixtures` | Supabase Edge Function v5 | Retrieves ESPN fixtures and normalises kickoff/date to Africa/Lagos |
| `engine-team-history` | Supabase Edge Function v5 | Resolves ESPN teams and retrieves their schedules/results |
| `engine-sports-data` | Supabase Edge Function v11 | Separate basketball and tennis data workflows |
| `engine-prediction-archive` | Supabase Edge Function v34 | Validates archive requests, saves outcomes and immutable forecast versions, stores feature snapshots when schema supports them |
| `engine_prediction_archive` | Database | Latest mutable archive/result state |
| `engine_prediction_versions` | Database | Immutable production forecast versions |
| `engine_odds_snapshots` | Database | Timestamped entry/closing price observations |

The reference-feed functions are separate. This audit did not modify `elite-tips-feed-refresh`, the Reference Feed selectors, the reference feed archive, or its probability scorer.

## Current model — verified from deployed frontend source

The football model currently:

- Uses league-average home and away goals as priors.
- Builds team attack/defence ratios from the latest 12 completed results.
- Applies 0.90 per-match recency decay.
- Uses venue-specific history when at least six observations exist; otherwise falls back to all venues.
- Shrinks team rates toward the league prior with a five-match prior strength.
- Requires at least six usable matches per team.
- Produces expected goals and a 0–10 Poisson score grid, then derives 1X2, Double Chance, Over/Under 2.5, BTTS and modal correct score.
- Enables a Dixon–Coles low-score adjustment only for selected profiles; the current rho estimate is a coarse league-level fit, not a fully validated per-league model choice.
- Applies category selection rules in the browser after model probabilities are calculated.

## Material limitations

1. **Client-side model authority.** Core calculations run in `app.js`. The browser should render predictions, not own the authoritative calculation or model version.
2. **Opponent strength is not explicitly modelled.** Raw goals-for/goals-against ratios can overrate teams with easier recent schedules and underrate teams facing stronger opposition.
3. **Sparse context.** The current football model does not use verified event-level xG, shot quality, lineups, injuries, rest, travel, or manager changes.
4. **No inference-time market calibration.** Validation shows meaningful overconfidence in Goals, BTTS and 1X2. A 60% threshold does not correct a biased probability.
5. **Market-price evidence is absent.** The production odds-snapshot table currently contains zero observations. ROI, CLV and a complete no-vig market benchmark therefore cannot be established.
6. **Accumulator independence assumption.** Multiplying leg probabilities assumes independence and is not calibrated at coupon level. Coupon results must be assessed as coupon outcomes, never as independent legs.
7. **Incomplete historical feature snapshots.** The live archive function attempts to write `feature_snapshot` and `feature_snapshot_schema`, but those columns are not present in the current production `engine_prediction_versions` schema. The function falls back to saving legacy forecast fields. Existing historic forecasts cannot be reconstructed as exact historical inputs.
8. **Version drift.** The deployed archive function was v34 while the repository copy was labelled/synchronised from v29. The live engine services have now been copied into this isolated branch to restore a source-controlled reference before redesign.
9. **Security finding.** Supabase currently reports RLS disabled on `public.engine_validation_lead_time_metrics`. This is a critical exposed-schema finding. It was not changed automatically because the intended access policy must be decided before enabling RLS; a blanket change could break intended readers.

## Recommended target architecture

### 1. Server-authoritative forecast service
Introduce a versioned `engine-model` Edge Function for Our Engine only. It should:
- Accept a validated local date, sport, and model profile.
- Obtain fixtures and history from the existing engine data services.
- Enforce an as-of cutoff on the server for every target fixture.
- Compute probabilities using a versioned model module.
- Apply calibration only from earlier, settled, out-of-sample forecasts.
- Persist the exact model version, parameter hash, input snapshot, source timestamps and forecast timestamp.
- Return a compact forecast payload to the frontend.

The browser should call the forecast endpoint and render the returned result. It should no longer calculate authoritative probabilities.

### 2. Versioned model module
Build a pure, testable model library separate from HTTP, database and UI code. Candidate v2 should be evaluated against the frozen v1 baseline and include:
- Opponent-adjusted attack/defence estimation using regularised, recency-weighted Poisson likelihood.
- League-specific home advantage and shrinkage.
- A dynamic score grid with explicit tail handling.
- Dixon–Coles correction only when a league's out-of-sample results justify it.
- Market-specific rolling calibration (1X2, Double Chance, Goals, BTTS), trained strictly on prior predictions.
- Explicit sample-quality and feature-availability diagnostics.

Do not add injury, lineup, xG or market features until their source, timestamp and missingness are reliable and captured in the forecast snapshot.

### 3. Immutable research and validation layer
Every forecast should preserve:
- Fixture identity and kickoff.
- Model version and code/parameter hash.
- Raw and calibrated probability.
- Feature snapshot schema and source timestamps.
- Team-history rows actually used.
- Market-price snapshots and bookmaker/source metadata.
- Final result source and settlement status.

Backtests must be repeatable from these immutable inputs. Historical rows with missing snapshots must be marked unreplayable, not filled with today's features.

### 4. Separate selectors from probabilities
Category selectors should be versioned separately from the model. A category may choose among markets, but it must not change the underlying probability. Tune selector thresholds only on a training window, then evaluate once on a later holdout window.

### 5. Promotion gates
Keep candidates in shadow mode until they pass:
- At least 300 settled independent outcomes per market/category.
- At least five competitions and 90 days of chronological coverage.
- At least 90% verified entry and closing price coverage for price-edge claims.
- ECE no greater than 5%.
- Positive Brier skill versus a complete no-vig bookmaker baseline.
- Positive lower 95% confidence bound for ROI and positive CLV before any profitability claim.
- No material regression against v1 on log loss, Brier, or calibration in the holdout.

## Work completed in this branch

- Created isolated branch `engine/architecture-upgrade-audit`.
- Synchronized the deployed production source for `engine-prediction-archive` v34, `engine-fixtures` v5, `engine-team-history` v5 and `engine-sports-data` v11.
- Added the backtest baseline and this architecture audit.
- No production Edge Function was redeployed.
- No prediction logic, Reference Feed code, historical archive rows, or live database schema was changed.

## Next engineering steps

1. Add the missing additive feature-snapshot columns through a reviewed database migration; existing rows will remain explicitly empty and cannot be treated as reconstructed history.
2. Build a reproducible historical data export and walk-forward harness using the same ESPN source, Lagos-local dates and strict prior-results-only cutoff.
3. Implement v2 as a separate candidate module and compare it with the frozen v1 model on the same fixtures.
4. Add server-side forecast calculation and keep it disconnected from production selectors until the holdout test passes.
5. Resolve the RLS finding with a deliberate service-only access policy.

## Candidate implementation added after the audit

- Added isolated pure module `supabase/functions/_shared/football-model-v2.mjs` implementing opponent-adjusted regularised Poisson strengths, probability generation and prior-only Platt calibration.
- Added `tests/football-model-v2.test.cjs` with four tests for strict as-of cutoffs, minimum sample gating, probability normalisation/bounds and calibration gating.
- Added `docs/ENGINE_V2_CANDIDATE_BACKTEST_2026-12-21.md` with the full-window and later-period holdout comparison, including the same-day calibration leakage correction.
- These files are candidate-only. They are not imported by the production frontend or any deployed Edge Function.

## Server-side shadow architecture prototype

- Added `supabase/functions/engine-model-v2/index.ts`. It fetches ESPN fixtures and multi-season team schedules server-side, computes candidate probabilities through the pure shared module, applies an exclusive Lagos-local as-of cutoff, and returns coverage diagnostics.
- The service is explicitly shadow-only: no archive writes, no production database writes, no Reference Feed calls. Schedule requests use a global concurrency limit of 12 to reduce upstream rate-limit risk.
- Added an additive, unapplied migration at `supabase/migrations/20261221090000_engine_feature_snapshots.sql` for the two feature-snapshot columns expected by live archive function v34. Existing rows remain empty/legacy and are not fabricated into replayable snapshots.
- Added tests for server endpoint isolation and request concurrency. The pure model module also has a 50-match minimum league-history gate; the replay cohort's minimum prior league history was 261 matches, so that gate would not change the 849-fixture comparison.
- The candidate endpoint and migration have not been deployed or applied.

## Production migration and endpoint safety status

- The additive feature-snapshot migration was attempted against the identified `elitetips-production` project. Supabase rejected the DDL because the connection runs in a read-only transaction (`25006: cannot execute ALTER TABLE`). The migration was **not applied**; no production schema changed. The SQL remains in the branch for an authorised write-enabled migration run.
- The shadow endpoint is source-only and is **not production-ready for public deployment**. It currently has no authenticated-user or per-client rate-limit layer. CORS is not authentication, and one forecast request can generate many ESPN calls. Before deployment, add a trusted invocation policy, rate limiting, and caching. Do not expose this endpoint publicly as-is.
