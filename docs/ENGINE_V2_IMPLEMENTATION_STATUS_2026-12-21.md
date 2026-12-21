# Our Engine V2 — Implementation Status and Production Readiness
**Updated:** 21 December 2026  
**Branch:** `engine/architecture-upgrade-audit`  
**Scope:** Our Own Engine only. No Reference Feed changes.

## Work completed in this implementation pass

- Added GitHub Actions workflow `.github/workflows/engine-v2-candidate-tests.yml` for isolated Node regression tests and Deno type-checking of the shadow endpoint.
- Hardened `football-model-v2.mjs`: true calendar-date validation, non-negative integer score validation (0–20), and self-fixture rejection.
- Added an optional Dixon–Coles low-score dependence correction. It is bounded, renormalises the score grid, reports the effective rho, and remains **disabled by default** pending real walk-forward evidence.
- Added `scripts/evaluate-engine-v2.mjs`, a deterministic JSON-in/JSON-out chronological evaluator. It uses same-competition history strictly before each fixture's Africa/Lagos date, requires minimum league/team samples, and reports hit rate with Wilson interval, mean probability, Brier, log loss and ECE by market and competition.
- Added a frozen backtest-only V1 comparator extracted from the current venue-aware weighted-Poisson implementation; paired V1/V2 evaluation now uses identical fixtures.\n- Added a 10-competition ESPN collector (186 teams, 372 schedule requests) and a pre-holdout tuning harness that samples 300 fixtures, 30 per competition, from 1 Jan–10 Sep 2026.\n- Added a market router: tuned V2 supplies Double Chance and 1X2; frozen V1 supplies Goals, BTTS and Correct Score. The later validation window was used to choose this conservative route, so it must be reconfirmed in forward shadow.\n- Added immutable V2 feature snapshots: the shadow endpoint emits the as-of date, ESPN history fingerprint, fitted team coefficients, appearance counts, model parameters and V1/V2/router provenance. The archive writer recognises and sanitises the new schema before persisting it to the immutable version row when the database columns exist.\n- Added regression tests for date/score validation, low-score correction normalisation, strict as-of replay, insufficient-history handling and chronological tuning-window isolation.
- Verified that repository copies of the deployed `engine-prediction-archive` v34, `engine-fixtures` v5 and `engine-team-history` v5 sources are byte-for-byte identical to the currently deployed Supabase source. Corrected the archive source provenance header from v29 to v34.

## Automated verification

The candidate Node suite completed successfully on GitHub Actions:
- 13 tests passed
- 0 failed
- 0 skipped

Run: https://github.com/fyvstaz/EliteTipsBetResearch/actions/runs/50767716749

The separate Deno type-check step has been added to the workflow and is awaiting its first completed result. Do not treat it as passed until the run reports success.

## Replaying a dataset

Prepare a JSON file with this shape:

```json
{
  "matches": [
    {"date":"2026-08-01","league":"England Premier League","home":"Home FC","away":"Away FC","home_score":2,"away_score":1}
  ],
  "fixtures": [
    {"date":"2026-10-01","league":"England Premier League","home":"Home FC","away":"Away FC","home_score":1,"away_score":0}
  ]
}
```

Run:

```bash
node scripts/evaluate-engine-v2.mjs historical-dataset.json paired-report.json\nnode scripts/tune-engine-v2.mjs historical-dataset.json v2-options.json v2-tuning-report.json\nnode scripts/evaluate-engine-v2.mjs historical-dataset.json tuned-report.json --options-file=v2-options.json
```

The evaluator compares the frozen V1 baseline and V2 on the same fixtures. The ESPN collector is separate and only reads public ESPN schedules. Neither script reads production databases or changes either production feed. The evaluation intentionally does not claim ROI, CLV or bookmaker-relative skill.

## Live production checks — Supabase project `elitetips-production`

Read-only checks confirmed:
- 643 rows in `engine_prediction_archive`
- 1,957 rows in `engine_prediction_versions`
- 24 rows in `engine_validation_lead_time_metrics`
- 0 rows in `engine_odds_snapshots`
- 0 of the two feature-snapshot columns currently exist on `engine_prediction_versions`
- The SQL connection reports `transaction_read_only = on`; the additive snapshot migration cannot be applied through this connection.

The additive migration remains in the repository and has **not** been applied. Existing historical predictions must remain marked as legacy/unreplayable where their original input snapshots are absent. The archive writer already has a fallback that stores legacy fields when the snapshot columns are absent; the V2 snapshot will be persisted only after the migration is applied. The new snapshot normaliser is covered by Node tests and its standalone module passes Deno checking. The full legacy archive file still has unrelated pre-existing strict Deno type errors, so I have not claimed a whole-file archive type-check passed.

## Security blocker requiring owner decision

Supabase reports that `public.engine_validation_lead_time_metrics` has RLS disabled. The table has 24 rows. This exposes it to the `anon` and `authenticated` roles according to the Supabase security advisor.

Supabase also reports 11 public tables with RLS enabled but no policies. This is consistent with a service-role-only/internal design for several engine archive and validation tables, but the intended access model should be confirmed.

**Do not apply an automatic policy change without deciding whether any browser client is supposed to read these metrics.** For a strictly internal metrics table, the minimal protection is to enable RLS and leave browser roles without policies; service-role operations bypass RLS. Suggested SQL for owner review:

```sql
ALTER TABLE public.engine_validation_lead_time_metrics ENABLE ROW LEVEL SECURITY;
```

This will block direct `anon`/`authenticated` access unless an explicit policy is later added. The change has not been run.

## Production deployment status

- No V2 model or endpoint has been deployed.
- No production schema has been changed.
- No Reference Feed function, data, selector, scorer or archive has been modified.
- The shadow endpoint now requires a server-side `ENGINE_V2_SHADOW_TOKEN`, validates real calendar dates, retries/time-limits ESPN requests and caches ESPN responses in memory. It has not been deployed and the secret has not been configured. A robust distributed per-client rate limiter and persistent shared cache are still required before public exposure. CORS is not authentication.
- Existing production engine Edge Functions are configured with JWT verification disabled; their in-function key checks are not equivalent to verified user identity. Review separately before expanding the public attack surface.

## Model validation status and promotion gates

The prior 849-fixture replay report remains the available V1/V2 comparison; it was not regenerated by this implementation pass. Its later temporal period was used for exploratory tuning, so it is no longer a blind holdout. The optional Dixon–Coles correction has not been evaluated on that real dataset.

No model is approved for production promotion yet. Before promotion:
1. Run the new evaluator on the full raw historical dataset and independently reproduce the published figures.
2. Add a frozen V1 baseline implementation to the same evaluator for true paired comparison.
3. Freeze all V2 parameters before a fresh, untouched 90-day chronological holdout.
4. Validate by competition and market; retain V1 wherever V2 regresses.
5. Capture verified entry and closing bookmaker prices; current price coverage is zero.
6. Pass authentication, rate-limit, cache and database snapshot design reviews.
7. Apply the additive schema migration through an authorised write-enabled database connection, then verify the columns and migration record.

**Current decision:** keep V2 in isolated research/shadow status. The evidence does not justify replacing production predictions or claiming improved betting profitability.
