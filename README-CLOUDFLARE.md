# Cloudflare migration (isolated branch)

This branch is a migration candidate. It does not change `main`, `feature/web-replica`, or the current Render deployment.

## Architecture
- Cloudflare Workers serves the API and static assets.
- Cloudflare D1 stores predictions, raw feed captures, history and snapshots.
- The API preserves the existing category, predictions and refresh routes.

## Activate deployment
A GitHub Actions deployment workflow is now included at `.github/workflows/deploy-cloudflare.yml`. It deploys only from `feature/cloudflare-migration`; it does not touch the Render service or the other branches.

One-time Cloudflare setup:
1. In the Cloudflare dashboard, open **Workers & Pages → D1 SQL Database → Create** and create a database named `elitetips-production`. Copy its database ID.
2. Create a Cloudflare API token with account-level permissions **Workers Scripts: Edit**, **D1: Edit**, and **Account Settings: Read**. Limit it to the intended Cloudflare account.
3. In GitHub, open this repository's **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `CLOUDFLARE_API_TOKEN` — the API token (never put it in source code or chat)
   - `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID
   - `D1_DATABASE_ID` — the ID of the D1 database created in step 1
4. Push a change to the migration branch (or run **Actions → Deploy EliteTips to Cloudflare → Run workflow** once the workflow is available). The workflow injects the D1 ID into the runner's temporary checkout, applies migrations, then deploys the Worker and static assets.
5. Verify `/health`, `/api/categories`, manual refresh and persistence after a subsequent deployment before considering a production cutover.

The Cloudflare credentials and D1 ID are GitHub Actions secrets, not committed files. The deployment workflow cannot succeed until all three secrets exist.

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
