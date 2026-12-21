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
