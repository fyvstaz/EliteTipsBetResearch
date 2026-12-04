# Cloudflare migration (isolated branch)

This branch is a migration candidate. It does not change `main`, `feature/web-replica`, or the current Render deployment.

## Architecture
- Cloudflare Workers serves the API and static assets.
- Cloudflare D1 stores predictions, raw feed captures, history and snapshots.
- The API preserves the existing category, predictions and refresh routes.

## Before deployment
1. Create a D1 database named `elitetips-production` in a Cloudflare account.
2. Replace the placeholder database ID in `wrangler.toml`.
3. Apply `migrations/0001_initial.sql`.
4. Deploy the Worker with static assets.
5. Verify `/health`, `/api/categories`, a manual refresh and persisted records after a new deployment.

## Important migration notes
- No local SQLite database has been imported. The local database file is not in the Git repository; obtain it from the owner's machine if historical records must be retained.
- The current frontend's "Our Engine" API is deliberately not represented as active here. It returns an explicit migration notice until its model endpoint is ported and validated.
- Feed refresh uses a five-page safety cap, consistent with the current deployed web route. Reconciliation only runs when pagination reaches a confirmed end and no page errors occur.

- Prediction rows use a deterministic identity hash built from category/day and the available coupon, fixture, date, and selection fields. This prevents repeated refreshes from duplicating records when the upstream API omits coupon or match IDs.
- Confirm upstream pagination behavior against real responses before enabling scheduled refresh in production.
- This is a staging candidate, not a production cutover. Keep the Render deployment intact until acceptance checks pass.

## Free-plan execution constraint
Cloudflare Workers Free currently has a 10 ms CPU limit per invocation, including Cron Trigger invocations. The existing Python parser can process multiple encrypted pages and many records, so the Worker-based ingestion path must pass CPU tests before any schedule is enabled. The Cron Trigger is intentionally disabled in this branch. Do not enable it merely by adding a cron expression.

A safer fallback, if Worker ingestion exceeds 10 ms, is to run the existing Python extractor in GitHub Actions (scheduled workflow) and sync verified records into D1 through the D1 API. This keeps the computationally heavier parsing out of the Worker while the Worker serves the static UI and read API. That fallback still needs a secure Cloudflare API token stored as a GitHub Actions secret.
