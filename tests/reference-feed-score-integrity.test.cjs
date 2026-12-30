const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("docs/static/app.js", "utf8");
function loadFunction(name, context = {}) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name + " must exist in the production app");
  const open = source.indexOf("{", start);
  let depth = 0, end = -1;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) { end = i + 1; break; }
  }
  assert.notEqual(end, -1, name + " must have a complete function body");
  return vm.runInNewContext("(" + source.slice(start, end) + ")", context);
}

const WON = "https://bettingtips-api.azurewebsites.net/Media/MatchStatus/e3190eb4-3e86-4e9f-aac4-1c5825076a24.png";
const LOST = "https://bettingtips-api.azurewebsites.net/Media/MatchStatus/4db424f1-8999-4ef7-b67c-1ab77e1477da.png";
const fixture = (overrides = {}) => ({
  league: "England Premier League", match_date: "2026-12-01",
  home: "Arsenal", away: "Chelsea", status: WON,
  home_score: "2", away_score: "0", ...overrides
});

test("conflicting scores for the same fixture across Reference Feed categories are marked", () => {
  const annotate = loadFunction("annotateReferenceScoreIntegrity");
  const contextRows = [
    fixture({ api_category: "Football", match_id: "100", home_score: "2", away_score: "0" }),
    fixture({ api_category: "Popular Bets", match_id: "200", home_score: "3", away_score: "0" })
  ];
  const result = annotate([contextRows[0]], contextRows);
  assert.equal(result[0].score_integrity, "conflicting_cross_category_scores");
});

test("accented team aliases are normalized before comparing fixture scores", () => {
  const annotate = loadFunction("annotateReferenceScoreIntegrity");
  const contextRows = [
    fixture({ league: "Turkey League", home: "Fenerbahçe", away: "Beşiktaş", home_score: "1", away_score: "0" }),
    fixture({ league: "Turkey League", home: "Fenerbahce", away: "Besiktas", home_score: "2", away_score: "0" })
  ];
  assert.equal(annotate([contextRows[0]], contextRows)[0].score_integrity, "conflicting_cross_category_scores");
});

test("a basketball 0-0 score is withheld, while a football 0-0 remains valid", () => {
  const annotate = loadFunction("annotateReferenceScoreIntegrity");
  const basketball = fixture({ league: "Euroleague", home_score: "0", away_score: "0" });
  const football = fixture({ league: "England Premier League", home_score: "0", away_score: "0" });
  assert.equal(annotate([basketball])[0].score_integrity, "impossible_zero_zero_basketball");
  assert.equal(annotate([football])[0].score_integrity, undefined);
});

test("pending records are not marked as settled-score conflicts", () => {
  const annotate = loadFunction("annotateReferenceScoreIntegrity");
  const pending = fixture({ status: "pending", home_score: "0", away_score: "0" });
  assert.equal(annotate([pending])[0].score_integrity, undefined);
});

test("normalization hides untrusted scores and withholds the win/loss outcome", () => {
  const normalize = loadFunction("normalizeFeedRow", {
    pendingStatus: () => false,
    normalizeDate: value => value,
    lagosToday: () => "2026-12-27",
    settlement: () => "lost"
  });
  const conflicted = normalize(fixture({ score_integrity: "conflicting_cross_category_scores" }));
  assert.equal(conflicted.score, null);
  assert.equal(conflicted.result_status, "unresolved");
  assert.equal(conflicted.result_label, "AWAITING VERIFIED RESULT");
  const basketball = normalize(fixture({ league: "Euroleague", home_score: "0", away_score: "0",
    score_integrity: "impossible_zero_zero_basketball" }));
  assert.equal(basketball.score, null);
  assert.equal(basketball.result_status, "unresolved");
  assert.equal(basketball.result_label, "AWAITING VERIFIED RESULT");
  const validFootball = normalize(fixture({ home_score: "0", away_score: "0" }));
  assert.equal(validFootball.score, "0 - 0");
});
