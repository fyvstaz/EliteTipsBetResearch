# Our Engine V2 — Implementation Status and Production Readiness
**Updated:** 21 December 2026  
**Branch:** `engine/architecture-upgrade-audit`  
**Scope:** Our Own Engine only. The Reference Feed is explicitly excluded.

## Executive status

The V2 candidate and conservative market router are implemented in an isolated branch. Historical evaluation and CI completed successfully. This is **not a production model promotion**: V2 remains a candidate for forward shadow validation. The production frontend, Reference Feed and live model routing have not been changed.

## Implemented

- Opponent-adjusted regularised Poisson candidate model in `supabase/functions/_shared/football-model-v2.mjs`, with strict calendar-date, score and fixture validation.
- Frozen V1 baseline copied from the deployed browser model for paired evaluation.
- Market router: tuned V2 for Double Chance and 1X2; frozen V1 for Goals O/U, BTTS and Correct Score.
- Optional bounded Dixon–Coles low-score adjustment, disabled by default pending separate evidence.
- Versioned immutable feature snapshot normalizer and candidate shadow endpoint. The endpoint is source-only, requires a server-side `ENGINE_V2_SHADOW_TOKEN`, and has not been deployed.
- ESPN replay collector, chronological evaluator and earlier-window tuner.
- Regression tests and GitHub Actions workflows for model validation, endpoint type-checking, feature-snapshot checks and historical replay.

## Historical replay

The completed ESPN replay covered 10 competitions, 186 teams, 4,915 unique completed historical matches and 906 target fixtures. Both V1 and V2 were compared on the same 849 eligible fixtures; 57 were excluded for insufficient prior history. All 372 schedule requests succeeded.

Tuning used 300 earlier-window fixtures from 1 January–10 September 2026. The later 11 September–4 December period was already inspected and is therefore **not a pristine blind holdout**.

The tuned V2 comparison showed:
- Double Chance: hit rate 75.15% to 77.62%; Brier 0.18679 to 0.17102.
- 1X2: hit rate 49.00% to 51.94%; Brier 0.23741 to 0.23428.
- Goals: V2 Brier slightly worse; retain V1.
- BTTS: V2 hit rate and Brier worse; retain V1.
- Correct Score: V2 Brier worse; retain V1.

The hybrid route preserves V1 for the three weaker markets and is the recommended **forward-shadow candidate only**. Results do not establish profitability, ROI or CLV; production odds snapshot coverage is zero.

Detailed paired report: [ENGINE_V1_V2_PAIRED_BACKTEST_2026-12-21.md](ENGINE_V1_V2_PAIRED_BACKTEST_2026-12-21.md).

## Automated verification

- Candidate CI run: https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50781455440 — 20 Node tests passed; Deno shadow-endpoint type-check and standalone feature-snapshot check passed.
- Historical replay: https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50770251154 — all collection, tuning, evaluation and artifact steps succeeded.
- Replay artifact: https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50770251154/artifacts/17423529338.

The full legacy archive Edge Function has pre-existing strict Deno type errors; no whole-file type-check pass is claimed for it.

## Production database changes

Project: `elitetips-production` (`rtufztdnqehmttzrsded`).

Two reviewed migrations are included in this branch:
1. `20261221090000_engine_feature_snapshots.sql` — adds the two additive snapshot columns to immutable prediction versions.
2. `20261221120000_engine_validation_metrics_service_only.sql` — enables RLS on `public.engine_validation_lead_time_metrics`, revokes direct table privileges from `PUBLIC`, `anon` and `authenticated`, and grants table privileges to `service_role`.

The second migration implements the selected service-role-only access model. Supabase's documentation confirms that table grants and RLS are separate controls; the migration uses both so browser roles cannot access the table directly while trusted server-side service-role code can.

**Neither migration has been applied.** The connected Supabase migration/SQL calls failed during TLS connection setup before executing SQL. Earlier inspection also reported the SQL session as read-only. No production schema change is claimed. Apply both migrations through an authorised write-enabled Supabase migration connection, in timestamp order, then verify the columns, RLS flag, grants and migration history.

## Production and isolation guarantees

- No Reference Feed source, selector, scorer, archive or data was modified.
- No production prediction code or live model routing was replaced.
- The candidate shadow endpoint has not been deployed and no server secret has been configured.
- No live archive rows were rewritten.
- Existing historical predictions without feature snapshots remain legacy/unreplayable; no missing inputs are fabricated.
- The Pages deployment workflow is kept unchanged. The frontend application source is not changed by this candidate branch.

## Required before model promotion

1. Apply and verify the two database migrations using write-enabled access.
2. Configure the shadow token as a server-side secret and add authenticated invocation, rate limiting and shared caching before deploying the candidate endpoint.
3. Run a fresh, frozen 90-day forward shadow period without retuning against the inspected replay window.
4. Validate by market and competition; retain V1 wherever V2 regresses.
5. Capture verified entry and closing bookmaker prices before making any price-edge, ROI or CLV claim.
6. Promote only after pre-registered statistical, calibration, security and operational gates are met.

**Decision:** merge the isolated research, testing and snapshot-preparation work only after CI/PR checks; keep V2 in forward-shadow status. Do not deploy the shadow endpoint or switch production model routing as part of this merge.
