const test = require("node:test");
const assert = require("node:assert/strict");

test("v2 excludes same-day and future results from its training window", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = [];
  for (let i = 0; i < 8; i += 1) {
    const day = String(i + 1).padStart(2, "0");
    history.push({ date: "2026-10-" + day, home: "Alpha FC", away: "Beta FC", home_score: 2, away_score: 0 });
    history.push({ date: "2026-10-" + day, home: "Gamma FC", away: "Alpha FC", home_score: 0, away_score: 1 });
  }
  history.push({ date: "2026-10-09", home: "Alpha FC", away: "Beta FC", home_score: 0, away_score: 8 });
  history.push({ date: "2026-10-11", home: "Alpha FC", away: "Beta FC", home_score: 0, away_score: 8 });
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-09");
  assert.equal(fit.trainingMatchCount, 16);
  assert.equal(fit.appearances.get("alpha fc"), 16);
  assert.equal(fit.appearances.get("beta fc"), 8);
});

test("v2 returns bounded probabilities and a normalised 1X2 distribution", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = [];
  for (let i = 0; i < 12; i += 1) {
    const day = String(i + 1).padStart(2, "0");
    history.push({ date: "2026-09-" + day, home: "Alpha FC", away: "Gamma FC", home_score: 2, away_score: 0 });
    history.push({ date: "2026-09-" + day, home: "Gamma FC", away: "Beta FC", home_score: 0, away_score: 1 });
  }
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-01");
  const prediction = model.predictFootballMarkets(fit, "Alpha FC", "Beta FC", { minimumLeagueMatches: 20 });
  assert.ok(prediction);
  assert.ok(prediction.expectedHomeGoals > prediction.expectedAwayGoals);
  const oneXTwo = prediction.markets["1X2"];
  assert.ok(Math.abs(Object.values(oneXTwo).reduce((a, b) => a + b, 0) - 1) < 1e-10);
  for (const market of Object.values(prediction.markets)) {
    for (const probability of Object.values(market)) assert.ok(probability >= 0 && probability <= 1);
  }
});

test("v2 refuses a forecast when either team has fewer than six prior matches", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = Array.from({ length: 5 }, (_, i) => ({
    date: "2026-09-" + String(i + 1).padStart(2, "0"), home: "Alpha", away: "Beta", home_score: 1, away_score: 0
  }));
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-01");
  assert.equal(model.predictFootballMarkets(fit, "Alpha", "Beta"), null);
});

test("Platt calibration remains identity until the minimum prior sample exists", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const short = model.fitPlattCalibration(Array.from({ length: 99 }, () => ({ probability: 0.7, outcome: 1 })));
  assert.equal(short.active, false);
  assert.equal(model.applyPlattCalibration(0.7, short), 0.7);
  const trained = model.fitPlattCalibration(Array.from({ length: 120 }, (_, i) => ({
    probability: 0.7, outcome: i % 3 === 0 ? 0 : 1
  })));
  assert.equal(trained.active, true);
  assert.equal(trained.sampleCount, 120);
  const calibrated = model.applyPlattCalibration(0.7, trained);
  assert.ok(calibrated > 0 && calibrated < 1);
});


test("server-side v2 shadow endpoint is isolated from the Reference Feed and archive writes", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const source = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "engine-model-v2", "index.ts"), "utf8");
  assert.match(source, /football-model-v2\.mjs/);
  assert.match(source, /as_of_date_exclusive/);
  assert.match(source, /Africa\/Lagos/);
  assert.match(source, /persistence:"disabled: shadow-only endpoint; no production archive writes"/);
  assert.doesNotMatch(source, /engine-prediction-archive|elite-tips-feed-refresh|elite-tips-probability/);
});

test("v2 shadow service bounds concurrent ESPN schedule requests", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const source = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "engine-model-v2", "index.ts"), "utf8");
  assert.match(source, /mapLimit\(scheduleJobs,12/);
  assert.match(source, /mapLimit\(scoreboardJobs,10/);
});


test("v2 requires a minimum league history before issuing a forecast", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = [];
  for (let i = 0; i < 12; i += 1) {
    const day = String(i + 1).padStart(2, "0");
    history.push({ date: "2026-09-" + day, home: "Alpha FC", away: "Gamma FC", home_score: 2, away_score: 0 });
    history.push({ date: "2026-09-" + day, home: "Gamma FC", away: "Beta FC", home_score: 0, away_score: 1 });
  }
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-01");
  assert.equal(model.predictFootballMarkets(fit, "Alpha FC", "Beta FC"), null);
  assert.ok(model.predictFootballMarkets(fit, "Alpha FC", "Beta FC", { minimumLeagueMatches: 20 }));
});


test("v2 rejects impossible calendar dates instead of accepting regex-shaped dates", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  assert.throws(() => model.fitOpponentAdjustedPoisson([], "2026-02-31"), /real Lagos-local/);
  assert.throws(() => model.fitOpponentAdjustedPoisson([], "2026-13-01"), /real Lagos-local/);
});

test("v2 ignores invalid scores, self-fixtures and malformed dates", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = [
    { date: "2026-09-01", home: "Alpha", away: "Beta", home_score: 2, away_score: 0 },
    { date: "2026-09-02", home: "Alpha", away: "Alpha", home_score: 5, away_score: 0 },
    { date: "2026-09-03", home: "Alpha", away: "Beta", home_score: -1, away_score: 0 },
    { date: "2026-02-31", home: "Alpha", away: "Beta", home_score: 1, away_score: 0 },
    { date: "2026-09-04", home: "Alpha", away: "Beta", home_score: 2.5, away_score: 0 }
  ];
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-01");
  assert.equal(fit.trainingMatchCount, 1);
  assert.equal(fit.appearances.get("alpha"), 1);
  assert.equal(fit.appearances.get("beta"), 1);
});

test("optional Dixon-Coles correction preserves bounded, normalised market probabilities", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = [];
  for (let i = 0; i < 12; i += 1) {
    const day = String(i + 1).padStart(2, "0");
    history.push({ date: "2026-09-" + day, home: "Alpha", away: "Gamma", home_score: 1, away_score: 1 });
    history.push({ date: "2026-09-" + day, home: "Gamma", away: "Beta", home_score: 0, away_score: 0 });
  }
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-01");
  const baseline = model.predictFootballMarkets(fit, "Alpha", "Beta", { minimumLeagueMatches: 20 });
  const corrected = model.predictFootballMarkets(fit, "Alpha", "Beta", { minimumLeagueMatches: 20, dixonColesRho: 0.08 });
  assert.equal(baseline.dixonColesRho, 0);
  assert.ok(corrected.dixonColesRho > 0);
  for (const result of [baseline, corrected]) {
    const oneXTwo = result.markets["1X2"];
    assert.ok(Math.abs(Object.values(oneXTwo).reduce((a, b) => a + b, 0) - 1) < 1e-10);
    for (const market of Object.values(result.markets)) {
      for (const probability of Object.values(market)) assert.ok(probability >= 0 && probability <= 1);
    }
  }
  assert.notEqual(corrected.markets["1X2"].Draw, baseline.markets["1X2"].Draw);
});

test("Dixon-Coles correction is bounded to prevent negative low-score cell weights", async () => {
  const model = await import("../supabase/functions/_shared/football-model-v2.mjs");
  const history = [];
  for (let i = 0; i < 12; i += 1) {
    const day = String(i + 1).padStart(2, "0");
    history.push({ date: "2026-09-" + day, home: "Alpha", away: "Gamma", home_score: 4, away_score: 0 });
    history.push({ date: "2026-09-" + day, home: "Gamma", away: "Beta", home_score: 0, away_score: 4 });
  }
  const fit = model.fitOpponentAdjustedPoisson(history, "2026-10-01");
  const result = model.predictFootballMarkets(fit, "Alpha", "Beta", { minimumLeagueMatches: 20, dixonColesRho: 0.15 });
  assert.ok(result.dixonColesRho <= 0.15);
  assert.ok(result.dixonColesRho >= 0);
  for (const market of Object.values(result.markets)) {
    for (const probability of Object.values(market)) assert.ok(probability >= 0 && probability <= 1);
  }
});


test("replay harness uses only strictly prior same-league results and emits market metrics", async () => {
  const { evaluateDataset } = await import("../scripts/evaluate-engine-v2.mjs");
  const matches = Array.from({ length: 60 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10),
    league: "Test League", home: "Alpha", away: "Beta",
    home_score: i % 3 === 0 ? 2 : 1, away_score: i % 4 === 0 ? 1 : 0
  }));
  const fixture = { date: "2026-10-01", league: "Test League", home: "Alpha", away: "Beta", home_score: 2, away_score: 0 };
  const baseline = evaluateDataset({ matches, fixtures: [fixture] });
  const contaminated = evaluateDataset({ matches: [...matches,
    { date: "2026-10-01", league: "Test League", home: "Alpha", away: "Beta", home_score: 0, away_score: 9 },
    { date: "2026-10-02", league: "Test League", home: "Alpha", away: "Beta", home_score: 0, away_score: 9 }
  ], fixtures: [fixture] });
  assert.equal(baseline.fixtureWindow.evaluated, 1);
  assert.equal(contaminated.fixtureWindow.evaluated, 1);
  assert.deepEqual(contaminated.predictions.map(x => x.probability), baseline.predictions.map(x => x.probability));
  assert.equal(baseline.predictions.length, 5);
  assert.equal(baseline.baselinePredictions.length, 5);
  assert.equal(baseline.comparison["Double Chance"].v1.n, 1);
  assert.equal(baseline.comparison["Double Chance"].v2.n, 1);
  assert.equal(baseline.hybridPredictions.length, 5);
  assert.equal(baseline.hybridPredictions.find(x => x.market === "Double Chance").modelSource, "v2");
  assert.equal(baseline.hybridPredictions.find(x => x.market === "BTTS").modelSource, "v1");
  for (const metric of Object.values(baseline.byMarket)) {
    assert.equal(metric.n, 1);
    assert.ok(metric.brier >= 0 && metric.brier <= 1);
    assert.ok(metric.logLoss >= 0);
    assert.ok(metric.ece >= 0 && metric.ece <= 1);
  }
});

test("replay harness excludes invalid fixtures and insufficient-history forecasts", async () => {
  const { evaluateDataset } = await import("../scripts/evaluate-engine-v2.mjs");
  const result = evaluateDataset({
    matches: [{ date: "2026-09-01", league: "L", home: "A", away: "B", home_score: 1, away_score: 0 }],
    fixtures: [
      { date: "2026-09-02", league: "L", home: "A", away: "B", home_score: 1, away_score: 0 },
      { date: "2026-02-31", league: "L", home: "A", away: "B", home_score: 1, away_score: 0 }
    ]
  });
  assert.equal(result.skipped.invalidFixtures, 1);
  assert.equal(result.skipped.insufficientHistory, 1);
  assert.equal(result.predictions.length, 0);
});


test("frozen V1 comparator reproduces venue-aware baseline probabilities", async () => {
  const { predictFootballMarketsV1Baseline } = await import("../supabase/functions/_shared/football-model-v1-baseline.mjs");
  const history = [];
  for (let i = 0; i < 12; i += 1) {
    const day = String(i + 1).padStart(2, "0");
    history.push({ date: "2026-09-" + day, home: "Alpha FC", away: "Gamma FC", home_score: 2, away_score: 0 });
    history.push({ date: "2026-09-" + day, home: "Gamma FC", away: "Beta FC", home_score: 0, away_score: 1 });
  }
  const prediction = predictFootballMarketsV1Baseline(history, "Alpha FC", "Beta FC");
  assert.equal(prediction.modelVersion, "venue-aware-weighted-poisson-v1-frozen-baseline");
  assert.equal(prediction.trainingMatchCount, 24);
  assert.ok(prediction.homeSample >= 6 && prediction.awaySample >= 6);
  const oneXTwo = prediction.markets["1X2"];
  assert.ok(Math.abs(Object.values(oneXTwo).reduce((a, b) => a + b, 0) - 1) < 1e-10);
  for (const market of Object.values(prediction.markets)) {
    for (const probability of Object.values(market)) assert.ok(probability >= 0 && probability <= 1);
  }
});


test("tuning sample is restricted to the earlier window and capped per competition", async () => {
  const { buildTuningSample } = await import("../scripts/tune-engine-v2.mjs");
  const matches = Array.from({ length: 40 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    league: "League A", home: "Alpha", away: "Beta", home_score: 1, away_score: 0
  }));
  matches.push({ date: "2026-09-11", league: "League A", home: "Alpha", away: "Beta", home_score: 2, away_score: 0 });
  const sample = buildTuningSample({ matches }, 12);
  assert.equal(sample.fixtures.length, 12);
  assert.ok(sample.fixtures.every(x => x.date >= "2026-01-01" && x.date <= "2026-09-10"));
  assert.equal(sample.coverage["League A"].available, 40);
  assert.equal(sample.coverage["League A"].sampled, 12);
});


test("market router uses V2 for 1X2 and Double Chance and V1 for weaker markets", async () => {
  const { routeFootballMarkets, MARKET_ROUTER_VERSION } = await import("../supabase/functions/_shared/football-market-router.mjs");
  const v1 = { modelVersion: "v1", markets: {
    "1X2": { Home: 0.4, Draw: 0.3, Away: 0.3 },
    "Double Chance": { "1X": 0.7, "X2": 0.6, "12": 0.7 },
    Goals: { "Over 2.5": 0.45, "Under 2.5": 0.55 },
    BTTS: { Yes: 0.6, No: 0.4 },
    "Correct Score": { "1-0": 0.2 }
  }};
  const v2 = { modelVersion: "v2", markets: {
    "1X2": { Home: 0.5, Draw: 0.25, Away: 0.25 },
    "Double Chance": { "1X": 0.75, "X2": 0.5, "12": 0.75 },
    Goals: { "Over 2.5": 0.5, "Under 2.5": 0.5 },
    BTTS: { Yes: 0.5, No: 0.5 },
    "Correct Score": { "2-0": 0.18 }
  }};
  const routed = routeFootballMarkets(v1, v2);
  assert.equal(routed.modelVersion, MARKET_ROUTER_VERSION);
  assert.deepEqual(routed.markets["1X2"], v2.markets["1X2"]);
  assert.deepEqual(routed.markets["Double Chance"], v2.markets["Double Chance"]);
  assert.deepEqual(routed.markets.Goals, v1.markets.Goals);
  assert.deepEqual(routed.markets.BTTS, v1.markets.BTTS);
  assert.deepEqual(routed.markets["Correct Score"], v1.markets["Correct Score"]);
  assert.equal(routeFootballMarkets(null, v2), null);
});


test("market router honors a competition-specific route override", async () => {
  const { routeFootballMarkets } = await import("../supabase/functions/_shared/football-market-router.mjs");
  const v1 = { modelVersion: "v1", markets: {
    "1X2": { Home: 0.4, Draw: 0.3, Away: 0.3 },
    "Double Chance": { "1X": 0.7, "X2": 0.6, "12": 0.7 },
    Goals: { "Over 2.5": 0.45, "Under 2.5": 0.55 },
    BTTS: { Yes: 0.6, No: 0.4 },
    "Correct Score": { "1-0": 0.2 }
  }};
  const v2 = { modelVersion: "v2", markets: {
    "1X2": { Home: 0.5, Draw: 0.25, Away: 0.25 },
    "Double Chance": { "1X": 0.75, "X2": 0.5, "12": 0.75 },
    Goals: { "Over 2.5": 0.5, "Under 2.5": 0.5 },
    BTTS: { Yes: 0.5, No: 0.5 },
    "Correct Score": { "2-0": 0.18 }
  }};
  const routed = routeFootballMarkets(v1, v2, {
    league: "League A",
    routingPolicy: { default: { "1X2": "v1" }, "League A": { "Double Chance": "v2", Goals: "v2" } }
  });
  assert.deepEqual(routed.markets["1X2"], v1.markets["1X2"]);
  assert.deepEqual(routed.markets["Double Chance"], v2.markets["Double Chance"]);
  assert.deepEqual(routed.markets.Goals, v2.markets.Goals);
  assert.equal(routed.routingPolicy["1X2"], "v1");
  assert.equal(routed.routingPolicy["Double Chance"], "v2");
});


test("V2 immutable feature snapshot normaliser preserves reproducibility inputs", async () => {
  const { normalizeV2ModelInputs } = await import("../supabase/functions/_shared/feature-snapshot-v2.mjs");
  const raw = {
    schema: "xkp-football-opp-adjusted-poisson-v2",
    as_of_date_exclusive: "2026-12-20",
    history_source: "ESPN",
    history_match_count: 321,
    history_fingerprint: "a".repeat(64),
    target_fixture: { id: "event-1", league: "England Premier League", home: "Home FC", away: "Away FC", date: "2026-12-21" },
    mu_home: 0.25, mu_away: 0.1,
    attack: { "home fc": 0.12, "away fc": -0.08, bad: "not-a-number" },
    defence: { "home fc": -0.03, "away fc": 0.04 },
    appearances: { "home fc": 15, "away fc": 14 },
    parameters: { halfLifeDays: 90, ridge: 0.75, iterations: 32, step: 0.45, interceptRidge: 0, priorHomeGoals: 1.45, priorAwayGoals: 1.15 },
    v1_model_version: "v1", v2_model_version: "v2", market_router_version: "router",
    market_routing_policy: { "1X2": "v2", Goals: "v1" },
    market_model_versions: { "1X2": "v2", Goals: "v1" },
    untrusted_extra: "must not be copied"
  };
  const snapshot = normalizeV2ModelInputs(raw);
  assert.equal(snapshot.schema, "xkp-football-opp-adjusted-poisson-v2");
  assert.equal(snapshot.history_match_count, 321);
  assert.equal(snapshot.attack["home fc"], 0.12);
  assert.equal(snapshot.attack.bad, undefined);
  assert.equal(snapshot.parameters.half_life_days, 90);
  assert.equal(snapshot.market_routing_policy["1X2"], "v2");
  assert.equal(snapshot.untrusted_extra, undefined);
  assert.equal(normalizeV2ModelInputs({ schema: "unknown" }), null);
});

test("V2 feature snapshot normaliser rejects non-finite coefficients", async () => {
  const { normalizeV2ModelInputs } = await import("../supabase/functions/_shared/feature-snapshot-v2.mjs");
  const snapshot = normalizeV2ModelInputs({
    schema: "xkp-football-opp-adjusted-poisson-v2",
    attack: { Alpha: "NaN", Beta: Infinity },
    defence: { Alpha: 0.1 },
    appearances: { Alpha: 12 },
    parameters: { ridge: "Infinity" }
  });
  assert.deepEqual(snapshot.attack, {});
  assert.equal(snapshot.parameters.ridge, null);
});

test("archive writer parses and routes V2 feature snapshots through the shared normalizer", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const source = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "engine-prediction-archive", "index.ts"), "utf8");
  assert.match(source, /if\(schema===\"xkp-football-opp-adjusted-poisson-v2\"\)return normalizeV2ModelInputs\(value\);\n\s+if\(schema===\"xkp-basketball-form-v1\"\)/);
  assert.doesNotMatch(source, /return normalizeV2ModelInputs\(value\);\\n\s+if\(schema/);
});
