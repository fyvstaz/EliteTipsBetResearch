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

test("downloaded production HTML and static assets match the checked-in build", async ({ request }, testInfo) => {
  test.skip(!productionAudit, "Runs after a production deployment or manual audit, not on pull requests.");
  const cacheBust = "audit=" + Date.now();
  const indexResponse = await request.get(baseURL + (baseURL.includes("?") ? "&" : "?") + cacheBust);
  expect(indexResponse.status()).toBe(200);
  const publishedHTML = await indexResponse.body();
  expect(sha256(publishedHTML)).toBe(sha256(read("docs/index.html")));

  const html = publishedHTML.toString("utf8");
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
    const source = read(path.join("docs", asset.split("?")[0]));
    const result = { asset, bytes: published.length, published_sha256: sha256(published), repository_sha256: sha256(source), exact_match: sha256(published) === sha256(source) };
    results.push(result);
    expect(result.exact_match, asset + " differs from the checked-in production asset").toBe(true);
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


test("Our Engine archive and forecast versions are inspected with read-only REST requests", async ({ request }, testInfo) => {
  test.skip(!productionAudit, "Runs after a production deployment or manual audit, not on pull requests.");
  test.skip(testInfo.project.name === "mobile-chromium", "Database record inspection is viewport-independent; run once.");
  const appSource = read("docs/static/app.js").toString("utf8");
  const projectUrl = appSource.match(/const SUPABASE_URL="([^"]+)"/)?.[1];
  const publicKey = appSource.match(/const SUPABASE_PUBLIC_KEY="([^"]+)"/)?.[1];
  expect(projectUrl, "Supabase project URL must be present in the public app configuration").toBeTruthy();
  expect(publicKey, "Supabase publishable key must be present in the public app configuration").toBeTruthy();
  const headers = { apikey: publicKey, Authorization: "Bearer " + publicKey, Accept: "application/json" };
  const [archiveResponse, versionsResponse] = await Promise.all([
    request.get(projectUrl + "/rest/v1/engine_prediction_archive?select=*&order=match_date.desc&limit=1000", { headers }),
    request.get(projectUrl + "/rest/v1/engine_prediction_versions?select=*&order=prediction_timestamp.desc&limit=1000", { headers })
  ]);
  const inspect = async response => {
    if (!response.ok()) return { http_status: response.status(), readable: false, rows: null };
    const data = await response.json();
    return { http_status: response.status(), readable: Array.isArray(data), rows: Array.isArray(data) ? data : null };
  };
  const archive = await inspect(archiveResponse);
  const versions = await inspect(versionsResponse);
  const archiveRows = archive.rows || [];
  const versionRows = versions.rows || [];
  const statusCounts = {};
  const archiveFindings = { missingId: 0, missingMatchId: 0, missingCategory: 0, invalidProbability: 0,
    invalidMatchDate: 0, settledWithoutScores: 0, invalidScores: 0 };
  for (const row of archiveRows) {
    const status = String(row.status || "unknown").toUpperCase();
    statusCounts[status] = (statusCounts[status] || 0) + 1;
    if (!row.id) archiveFindings.missingId++;
    if (!row.match_id) archiveFindings.missingMatchId++;
    if (!row.category) archiveFindings.missingCategory++;
    const p = Number(row.probability);
    if (!Number.isFinite(p) || p < 0 || p > 1) archiveFindings.invalidProbability++;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.match_date || ""))) archiveFindings.invalidMatchDate++;
    if (["WON", "LOST"].includes(status) &&
      (row.home_score === null || row.home_score === undefined || row.away_score === null || row.away_score === undefined)) archiveFindings.settledWithoutScores++;
    if (row.home_score !== null && row.home_score !== undefined &&
      (!Number.isInteger(Number(row.home_score)) || Number(row.home_score) < 0)) archiveFindings.invalidScores++;
    if (row.away_score !== null && row.away_score !== undefined &&
      (!Number.isInteger(Number(row.away_score)) || Number(row.away_score) < 0)) archiveFindings.invalidScores++;
  }
  const versionFindings = { missingId: 0, missingArchiveLink: 0, invalidProbability: 0, invalidTimestamp: 0 };
  for (const row of versionRows) {
    if (!row.id) versionFindings.missingId++;
    if (!row.archive_prediction_id) versionFindings.missingArchiveLink++;
    const p = Number(row.probability);
    if (!Number.isFinite(p) || p < 0 || p > 1) versionFindings.invalidProbability++;
    if (!Number.isFinite(Date.parse(row.prediction_timestamp || ""))) versionFindings.invalidTimestamp++;
  }
  const report = {
    method: "Direct Supabase REST GET only; no Edge Function archive list action was called because that action also invokes settlement writes.",
    archive: { http_status: archive.http_status, readable: archive.readable, row_count: archiveRows.length, status_counts: statusCounts, findings: archiveFindings },
    forecast_versions: { http_status: versions.http_status, readable: versions.readable, row_count: versionRows.length, findings: versionFindings },
    interpretation: "A 401/403/404 means browser-role access is not available; a 5xx (including Cloudflare 522) means the REST gateway did not return a usable table response. Neither case means the tables are empty. The app Edge Function archive route is audited separately in its own request logs."
  };
  await testInfo.attach("our-engine-readonly-record-audit.json", {
    body: Buffer.from(JSON.stringify(report, null, 2)), contentType: "application/json"
  });
  console.log("OUR_ENGINE_READONLY_RECORD_AUDIT " + JSON.stringify({
    archive: { status: archive.http_status, rows: archiveRows.length, findings: archiveFindings },
    versions: { status: versions.http_status, rows: versionRows.length, findings: versionFindings }
  }));
  const reportableStatus = status => status === 200 || status === 401 || status === 403 || status === 404 || (status >= 500 && status < 600);
  expect(reportableStatus(archive.http_status), "Unexpected archive REST status").toBe(true);
  expect(reportableStatus(versions.http_status), "Unexpected versions REST status").toBe(true);
});
