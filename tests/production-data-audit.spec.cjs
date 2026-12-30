const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const baseURL = process.env.BASE_URL || "https://fyvstaz.github.io/EliteTipsBetResearch/";
const productionAudit = process.env.PRODUCTION_DATA_AUDIT === "true";
const root = path.join(__dirname, "..");
const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
const read = file => fs.readFileSync(path.join(root, file));

test("Our Engine and Reference Feed use disjoint data request paths", async ({ page }) => {
  const requests = [];
  page.on("request", request => requests.push(request.url()));
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".platform-primary-nav")).toBeVisible({ timeout: 20000 });
  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  await expect(page.locator('.source-btn[data-source="elite"]')).toBeVisible();
  await page.waitForTimeout(1200);

  requests.length = 0;
  const engineCall = page.waitForRequest(request =>
    request.url().includes("/functions/v1/engine-fixtures"), { timeout: 20000 });
  await page.locator('.source-btn[data-source="engine"]').click();
  await engineCall;
  await page.waitForTimeout(1200);
  const engineRequests = [...requests];
  expect(engineRequests.some(url => url.includes("/functions/v1/engine-fixtures"))).toBe(true);
  expect(engineRequests.some(url =>
    url.includes("/rest/v1/elite_tips_public_predictions") ||
    url.includes("/rest/v1/elite_tips_predictions") ||
    url.includes("data/elite-feed.json")
  ), "Our Engine must not read Reference Feed tables or the Reference Feed backup").toBe(false);

  requests.length = 0;
  const referenceCall = page.waitForRequest(request =>
    request.url().includes("/rest/v1/elite_tips_public_predictions") ||
    request.url().includes("data/elite-feed.json"), { timeout: 20000 });
  await page.locator('.source-btn[data-source="elite"]').click();
  await referenceCall;
  await page.waitForTimeout(1000);
  const referenceRequests = [...requests];
  expect(referenceRequests.some(url =>
    url.includes("/rest/v1/elite_tips_public_predictions") ||
    url.includes("data/elite-feed.json")
  )).toBe(true);
  expect(referenceRequests.some(url => url.includes("/functions/v1/engine-fixtures")),
    "Reference Feed must not invoke Our Engine fixture generation").toBe(false);
});

test("published HTML and referenced static assets are reachable and theme-consistent", async ({ request }, testInfo) => {
  test.skip(!productionAudit, "Runs after a production deployment or manual audit, not on pull requests.");
  const cacheBust = "audit=" + Date.now();
  const indexResponse = await request.get(baseURL + (baseURL.includes("?") ? "&" : "?") + cacheBust);
  expect(indexResponse.status()).toBe(200);
  const publishedHTML = await indexResponse.body();
  const html = publishedHTML.toString("utf8");
  expect(html).toContain("<title>Prediction Research Platform | Football Intelligence</title>");
  expect(html).toContain('content="#b9ddf3"');

  for (const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))(?:\?([^"]+))?"/g)) {
    const params = new URLSearchParams(match[2] || "");
    expect(params.get("v"), match[1] + " must have a cache-busting version").toMatch(/^\d{8}-\d+$/);
  }

  const assets = new Set(["data/elite-feed.json",
    "static/platform/core/store.js",
    "static/platform/core/event-bus.js",
    "static/platform/core/route-boundary.js",
    "static/platform/domains/reference-feed.js",
    "static/platform/domains/our-engine.js"
  ]);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const value = match[1];
    if (/^(?:https?:|#|data:|mailto:)/i.test(value)) continue;
    const pathname = new URL(value, baseURL).pathname;
    const prefix = new URL(baseURL).pathname;
    if (pathname.startsWith(prefix)) { const relative = pathname.slice(prefix.length); if (relative) assets.add(relative); }
  }

  const results = [];
  for (const asset of [...assets].sort()) {
    const url = new URL(asset + (asset.includes("?") ? "&" : "?") + cacheBust, baseURL).toString();
    const response = await request.get(url);
    expect(response.status(), asset + " must be downloadable from production").toBe(200);
    const published = await response.body();
    expect(published.length, asset + " must not be empty").toBeGreaterThan(0);
    const text = published.toString("utf8");
    if (asset.endsWith("styles.css")) {
      expect(text).toContain("FINAL PRODUCTION THEME");
      expect(text).toContain("color-scheme:light!important");
    }
    if (asset.endsWith("app.js")) {
      expect(text).toContain("shouldUseFreshBackup");
      expect(text).toContain("backupSnapshotGeneration");
    }
    results.push({ asset, bytes: published.length, published_sha256: sha256(published) });
  }
  await testInfo.attach("production-asset-integrity.json", {
    body: Buffer.from(JSON.stringify({ production_url: baseURL, index_sha256: sha256(publishedHTML), assets: results }, null, 2)),
    contentType: "application/json"
  });
});

test("published Reference Feed records receive a historical-integrity audit", async ({ request }, testInfo) => {
  test.skip(!productionAudit, "Runs after a production deployment or manual audit, not on pull requests.");
  const response = await request.get(new URL("data/elite-feed.json?audit=" + Date.now(), baseURL).toString());
  expect(response.status()).toBe(200);
  const payload = await response.json();
  expect(payload.schema).toBe("xkp-elite-feed-backup-v1");
  expect(Array.isArray(payload.predictions)).toBe(true);

  const rows = payload.predictions;
  const scopesFailed = Array.isArray(payload.scopes_failed) ? payload.scopes_failed : [];
  const statusCounts = { pending_or_other: 0, won: 0, lost: 0, void: 0 };
  const findings = { missingMatchId: 0, missingTeams: 0, missingSelection: 0, invalidMatchDate: 0,
    invalidScores: 0, settledWithoutScores: 0, pendingWithNonzeroScores: 0, duplicateScopeKeys: 0,
    staleRows: 0, conflictingSettledFixtureScores: 0, zeroZeroSettledRows: 0, impossibleBasketballZeroZeroRows: 0 };
  const scopeKeys = new Set();
  const settledByFixture = new Map();
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  for (const row of rows) {
    const status = String(row.status || "").toLowerCase();
    const won = status.includes("e3190eb4-3e86-4e9f-aac4-1c5825076a24") || status === "won";
    const lost = status.includes("4db424f1-8999-4ef7-b67c-1ab77e1477da") || status === "lost";
    const isVoid = status.includes("8026c19e") || status === "void";
    statusCounts[won ? "won" : lost ? "lost" : isVoid ? "void" : "pending_or_other"]++;
    if (!row.match_id) findings.missingMatchId++;
    if (!String(row.home || "").trim() || !String(row.away || "").trim()) findings.missingTeams++;
    if (!String(row.selection || "").trim()) findings.missingSelection++;
    if (!validDate(row.match_date)) findings.invalidMatchDate++;
    const hasScores = row.home_score !== null && row.home_score !== undefined && String(row.home_score).trim() !== "" &&
      row.away_score !== null && row.away_score !== undefined && String(row.away_score).trim() !== "";
    const hs = Number(row.home_score), as = Number(row.away_score);
    if (hasScores && (!Number.isInteger(hs) || !Number.isInteger(as) || hs < 0 || as < 0)) findings.invalidScores++;
    if ((won || lost) && !hasScores) findings.settledWithoutScores++;
    if (!won && !lost && !isVoid && hasScores && (hs !== 0 || as !== 0)) findings.pendingWithNonzeroScores++;
    if (row.is_stale) findings.staleRows++;
    const scopeKey = [row.api_category, row.api_day, row.api_page, row.coupon_id, row.match_id].join("|");
    if (scopeKeys.has(scopeKey)) findings.duplicateScopeKeys++;
    scopeKeys.add(scopeKey);
    if (won || lost) {
      const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const fixtureKey = [normalize(row.league), row.match_date, normalize(row.home), normalize(row.away)].join("|");
      if (!settledByFixture.has(fixtureKey)) settledByFixture.set(fixtureKey, []);
      settledByFixture.get(fixtureKey).push({ category: row.api_category, match_id: row.match_id, selection: row.selection,
        status: won ? "won" : "lost", score: hasScores ? hs + "-" + as : null });
      if (hasScores && hs === 0 && as === 0) {
        findings.zeroZeroSettledRows++;
        if (/basketball|nba|wnba|euroleague|eurocup/i.test(String(row.league || ""))) findings.impossibleBasketballZeroZeroRows++;
      }
    }
  }
  const conflicts = [...settledByFixture.entries()].filter(([, records]) =>
    new Set(records.map(record => record.score).filter(Boolean)).size > 1
  );
  findings.conflictingSettledFixtureScores = conflicts.length;
  const lastSeenFreshness = { within24h: 0, within7d: 0, within14d: 0, olderThan14d: 0, missingOrInvalid: 0 };
  const snapshotTime = Date.parse(payload.generated_at);
  for (const row of rows) {
    const seen = Date.parse(row.last_seen_at || "");
    if (!Number.isFinite(seen) || !Number.isFinite(snapshotTime)) { lastSeenFreshness.missingOrInvalid++; continue; }
    const ageDays = Math.max(0, (snapshotTime - seen) / 86400000);
    if (ageDays <= 1) lastSeenFreshness.within24h++;
    else if (ageDays <= 7) lastSeenFreshness.within7d++;
    else if (ageDays <= 14) lastSeenFreshness.within14d++;
    else lastSeenFreshness.olderThan14d++;
  }
  const report = {
    generated_at: payload.generated_at, lagos_date: payload.lagos_date, source: payload.source,
    last_seen_freshness: lastSeenFreshness,
    row_count: rows.length, category_count: payload.categories?.length || 0,
    scopes_failed: payload.scopes_failed || [], status_counts: statusCounts, findings,
    conflicting_fixtures_sample: conflicts.slice(0, 12).map(([fixture, records]) => ({ fixture, records })),
    interpretation: "Conflicting scores for the same league/date/home/away identity require authoritative reconciliation before historical accuracy or settlement claims are trusted. Zero-zero scores alone are not treated as errors."
  };
  await testInfo.attach("reference-feed-data-integrity.json", {
    body: Buffer.from(JSON.stringify(report, null, 2)), contentType: "application/json"
  });
  console.log("REFERENCE_FEED_DATA_INTEGRITY " + JSON.stringify({ row_count: rows.length, status_counts: statusCounts, findings }));
  expect(findings.missingMatchId + findings.missingTeams + findings.missingSelection + findings.invalidMatchDate +
    findings.invalidScores + findings.settledWithoutScores + findings.pendingWithNonzeroScores +
    findings.duplicateScopeKeys).toBe(0);
});


test("Our Engine historical archive is audited through its read-only audit_report action", async ({ request }, testInfo) => {
  test.skip(!productionAudit, "Runs after a production deployment or manual audit, not on pull requests.");
  test.skip(testInfo.project.name === "mobile-chromium", "Database audit is viewport-independent; run once.");
  const appSource = read("docs/static/app.js").toString("utf8");
  const projectUrl = appSource.match(/const SUPABASE_URL="([^"]+)"/)?.[1];
  const publicKey = appSource.match(/const SUPABASE_PUBLIC_KEY="([^"]+)"/)?.[1];
  expect(projectUrl).toBeTruthy();
  expect(publicKey).toBeTruthy();
  const feed = JSON.parse(read("docs/data/elite-feed.json").toString("utf8"));
  const categories = ["Low Risk Tips", "Football", "Football VIP", "Daily 10+ Odds", "Big Risk Big Money"];
  const endpoint = projectUrl.replace(/\/$/, "") + "/functions/v1/engine-prediction-archive";
  const headers = { apikey: publicKey, Authorization: "Bearer " + publicKey,
    Origin: "https://fyvstaz.github.io", "Content-Type": "application/json", Accept: "application/json" };
  const results = [];
  for (const category of categories) {
    const response = await request.post(endpoint, {
      headers, timeout: 25000,
      data: { action: "audit_report", category, today: feed.lagos_date }
    });
    const body = await response.json().catch(() => ({}));
    expect(response.status(), category + " historical archive audit must succeed").toBe(200);
    expect(body.category).toBe(category);
    expect(Number.isFinite(Number(body.settled_count))).toBe(true);
    expect(Array.isArray(body.markets)).toBe(true);
    results.push(body);
  }
  const report = {
    method: "Read-only engine-prediction-archive action=audit_report; no list/settlement action invoked.",
    audit_date: feed.lagos_date,
    category_count: results.length,
    total_settled_records: results.reduce((sum, item) => sum + Number(item.settled_count || 0), 0),
    total_odds_snapshots: results.reduce((sum, item) => sum + Number(item.odds_snapshot_count || 0), 0),
    categories: results
  };
  await testInfo.attach("our-engine-historical-audit.json", {
    body: Buffer.from(JSON.stringify(report, null, 2)), contentType: "application/json"
  });
  console.log("OUR_ENGINE_HISTORICAL_AUDIT " + JSON.stringify({
    total_settled_records: report.total_settled_records,
    total_odds_snapshots: report.total_odds_snapshots,
    categories: results.map(item => ({ category: item.category, settled_count: item.settled_count,
      markets: item.markets.map(m => ({ market: m.market, sample_size: m.sample_size, hit_rate: m.hit_rate,
        brier_score: m.brier_score, log_loss: m.log_loss, evidence_status: m.evidence_status,
        gating_reasons: m.gating_reasons })) }))
  }));
});


test("feed refresh quarantines contradictory settled scores and impossible basketball zero-zero results", () => {
  const source = read("supabase/functions/elite-tips-feed-refresh/index.ts").toString("utf8");
  expect(source).toContain("async function quarantineUnreliableSettlements()");
  expect(source).toContain("conflicting_fixtures");
  expect(source).toContain("basketball_zero_zero");
  expect(source).toContain("pending - result verification required");
  expect(source).toContain("original_json");
});


test("unverified reference scores cannot be counted as wins or losses in history", () => {
  const source = read("docs/static/app.js").toString("utf8");
  expect(source).toContain('if(scoreSuppressed)result="unresolved"');
  expect(source).toContain('"conflicting_cross_category_scores","impossible_zero_zero_basketball"');
});
