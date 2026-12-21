#!/usr/bin/env node
/**
 * Reproducible chronological evaluator for Our Engine V2.
 *
 * Input JSON:
 * {
 *   "matches": [{"date":"YYYY-MM-DD","league":"...","home":"...","away":"...","home_score":1,"away_score":0}],
 *   "fixtures": [{"date":"YYYY-MM-DD","league":"...","home":"...","away":"...","home_score":1,"away_score":0}]
 * }
 *
 * Fixture outcomes are used only after prediction. Training history is filtered
 * to the same competition and dates strictly before each fixture's Lagos-local
 * calendar date. No live archive, Reference Feed or database access occurs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fitOpponentAdjustedPoisson, predictFootballMarkets } from "../supabase/functions/_shared/football-model-v2.mjs";
import { predictFootballMarketsV1Baseline } from "../supabase/functions/_shared/football-model-v1-baseline.mjs";

const isDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""))) return false;
  const date = new Date(String(value) + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const norm = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function validateRows(rows, name) {
  if (!Array.isArray(rows)) throw new TypeError(name + " must be an array");
  return rows.filter(row => row && isDate(row.date) && String(row.league ?? "").trim() &&
    String(row.home ?? "").trim() && String(row.away ?? "").trim() &&
    Number.isInteger(Number(row.home_score)) && Number(row.home_score) >= 0 && Number(row.home_score) <= 20 &&
    Number.isInteger(Number(row.away_score)) && Number(row.away_score) >= 0 && Number(row.away_score) <= 20 &&
    norm(row.home) !== norm(row.away));
}

function outcomeFor(market, selection, fixture) {
  const h = Number(fixture.home_score), a = Number(fixture.away_score);
  if (market === "1X2") return selection === "Home" ? h > a : selection === "Draw" ? h === a : a > h;
  if (market === "Double Chance") return selection === "1X" ? h >= a : selection === "X2" ? a >= h : h !== a;
  if (market === "Goals") return selection === "Over 2.5" ? h + a >= 3 : h + a <= 2;
  if (market === "BTTS") return selection === "Yes" ? h > 0 && a > 0 : h === 0 || a === 0;
  if (market === "Correct Score") return selection === h + "-" + a;
  return false;
}

function selectedMarkets(prediction) {
  const markets = prediction.markets;
  const choose = (name, choices) => {
    const sorted = choices.map(selection => ({ selection, probability: markets[name][selection] }))
      .sort((a, b) => b.probability - a.probability);
    return { market: name, ...sorted[0] };
  };
  return [
    choose("1X2", ["Home", "Draw", "Away"]),
    choose("Double Chance", ["1X", "X2", "12"]),
    choose("Goals", ["Over 2.5", "Under 2.5"]),
    choose("BTTS", ["Yes", "No"]),
    choose("Correct Score", Object.keys(markets["Correct Score"]))
  ];
}

function summarize(rows) {
  if (!rows.length) return { n: 0, wins: 0, hitRate: null, meanProbability: null, brier: null, logLoss: null, ece: null, hitRate95: null };
  const n = rows.length, wins = rows.filter(x => x.outcome).length, hitRate = wins / n;
  const meanProbability = rows.reduce((s, x) => s + x.probability, 0) / n;
  const brier = rows.reduce((s, x) => s + (x.probability - Number(x.outcome)) ** 2, 0) / n;
  const logLoss = rows.reduce((s, x) => s - (x.outcome ? Math.log(Math.max(1e-12, x.probability)) : Math.log(Math.max(1e-12, 1 - x.probability))), 0) / n;
  const bins = Array.from({ length: 10 }, (_, i) => rows.filter(x => x.probability >= i / 10 && (x.probability < (i + 1) / 10 || (i === 9 && x.probability <= 1))));
  const ece = bins.reduce((sum, bin) => {
    if (!bin.length) return sum;
    const p = bin.reduce((s, x) => s + x.probability, 0) / bin.length;
    const y = bin.filter(x => x.outcome).length / bin.length;
    return sum + bin.length / n * Math.abs(p - y);
  }, 0);
  const z = 1.96, den = 1 + z * z / n;
  const center = (hitRate + z * z / (2 * n)) / den;
  const margin = z * Math.sqrt(hitRate * (1 - hitRate) / n + z * z / (4 * n * n)) / den;
  return { n, wins, hitRate, meanProbability, brier, logLoss, ece, hitRate95: [Math.max(0, center - margin), Math.min(1, center + margin)] };
}

export function evaluateDataset(input, options = {}) {
  const matches = validateRows(input?.matches, "matches");
  const fixtures = validateRows(input?.fixtures, "fixtures").sort((a, b) => a.date.localeCompare(b.date) || String(a.league).localeCompare(String(b.league)));
  const minLeagueMatches = Math.max(50, Number(options.minimumLeagueMatches ?? 50));
  const minimumMatches = Math.max(6, Number(options.minimumTeamMatches ?? 6));
  const rows = [], baselineRows = [], skipped = { invalidMatches: (input?.matches?.length ?? 0) - matches.length, invalidFixtures: (input?.fixtures?.length ?? 0) - fixtures.length, insufficientHistory: 0 };
  for (const fixture of fixtures) {
    const league = String(fixture.league).trim();
    const history = matches.filter(match => String(match.league).trim() === league && match.date < fixture.date);
    const fit = fitOpponentAdjustedPoisson(history, fixture.date, options.model ?? {});
    const prediction = predictFootballMarkets(fit, fixture.home, fixture.away, {
      minimumLeagueMatches: minLeagueMatches, minimumMatches, ...(options.prediction ?? {})
    });
    if (!prediction) { skipped.insufficientHistory++; continue; }
    const baseline = predictFootballMarketsV1Baseline(history, fixture.home, fixture.away, options.baseline ?? {});
    for (const selected of selectedMarkets(baseline)) {
      baselineRows.push({ date: fixture.date, league, fixture: fixture.home + " vs " + fixture.away,
        market: selected.market, selection: selected.selection,
        probability: clamp(Number(selected.probability), 0, 1),
        outcome: outcomeFor(selected.market, selected.selection, fixture),
        modelVersion: baseline.modelVersion, trainingMatchCount: baseline.trainingMatchCount });
    }
    for (const selected of selectedMarkets(prediction)) {
      rows.push({ date: fixture.date, league, fixture: fixture.home + " vs " + fixture.away,
        market: selected.market, selection: selected.selection,
        probability: clamp(Number(selected.probability), 0, 1),
        outcome: outcomeFor(selected.market, selected.selection, fixture),
        modelVersion: prediction.modelVersion, trainingMatchCount: prediction.trainingMatchCount });
    }
  }
  const byMarket = Object.fromEntries([...new Set(rows.map(x => x.market))].sort().map(market => [market, summarize(rows.filter(x => x.market === market))]));
  const hybridPredictions = [];
  const baselineByKey = new Map(baselineRows.map(row => [row.date + "|" + row.league + "|" + row.fixture + "|" + row.market, row]));
  for (const row of rows) {
    const configured = options.routingPolicy?.[row.league]?.[row.market] ?? options.routingPolicy?.default?.[row.market];
    const defaultSource = row.market === "1X2" || row.market === "Double Chance" ? "v2" : "v1";
    const modelSource = configured === "v2" || configured === "v1" ? configured : defaultSource;
    const baseline = baselineByKey.get(row.date + "|" + row.league + "|" + row.fixture + "|" + row.market);
    hybridPredictions.push(modelSource === "v2" ? { ...row, modelSource } : { ...baseline, modelSource });
  }
  const byMarketHybrid = Object.fromEntries([...new Set(hybridPredictions.map(x => x.market))].sort().map(market => [market, summarize(hybridPredictions.filter(x => x.market === market))]));
  const byLeagueHybrid = Object.fromEntries([...new Set(hybridPredictions.map(x => x.league))].sort().map(league => [league, Object.fromEntries([...new Set(hybridPredictions.filter(x => x.league === league).map(x => x.market))].sort().map(market => [market, summarize(hybridPredictions.filter(x => x.league === league && x.market === market))]))]));
  const byMarketV1 = Object.fromEntries([...new Set(baselineRows.map(x => x.market))].sort().map(market => [market, summarize(baselineRows.filter(x => x.market === market))]));
  const comparison = Object.fromEntries([...new Set(rows.map(x => x.market))].sort().map(market => {
    const v1 = byMarketV1[market], v2 = byMarket[market];
    return [market, { v1, v2, deltaV2MinusV1: {
      hitRate: v1.hitRate === null || v2.hitRate === null ? null : v2.hitRate - v1.hitRate,
      brier: v1.brier === null || v2.brier === null ? null : v2.brier - v1.brier,
      logLoss: v1.logLoss === null || v2.logLoss === null ? null : v2.logLoss - v1.logLoss,
      ece: v1.ece === null || v2.ece === null ? null : v2.ece - v1.ece
    }}];
  }));
  const byLeague = Object.fromEntries([...new Set(rows.map(x => x.league))].sort().map(league => [league, Object.fromEntries([...new Set(rows.filter(x => x.league === league).map(x => x.market))].sort().map(market => [market, summarize(rows.filter(x => x.league === league && x.market === market))]))]));
  const dates = fixtures.map(x => x.date).sort();
  return { schema: "our-engine-v2-vs-frozen-v1-walk-forward-evaluation-v2", modelVersion: rows[0]?.modelVersion ?? null,
    baselineModelVersion: baselineRows[0]?.modelVersion ?? null,
    rules: { sameLeagueHistoryOnly: true, strictPriorLocalDateOnly: true, minimumLeagueMatches: minLeagueMatches, minimumTeamMatches: minimumMatches,
      selection: "highest-probability outcome within each market", note: "This is model-selection accuracy and proper scoring, not ROI, CLV or bookmaker-relative skill." },
    fixtureWindow: { start: dates[0] ?? null, end: dates.at(-1) ?? null, requested: fixtures.length, evaluated: new Set(rows.map(x => x.fixture + "|" + x.date)).size },
    skipped, byMarket, byMarketV1, byMarketHybrid, byLeagueHybrid, comparison, byLeague, predictions: rows, baselinePredictions: baselineRows, hybridPredictions };
}

if (process.argv[1] && import.meta.url === new URL("file://" + resolve(process.argv[1])).href) {
  const positional = process.argv.slice(2).filter(x => !x.startsWith("--options-file="));
  const inputPath = resolve(positional[0] ?? "");
  const optionsArg = process.argv.find(x => x.startsWith("--options-file="));
  const options = optionsArg ? JSON.parse(readFileSync(resolve(optionsArg.slice("--options-file=".length)), "utf8")) : {};
  if (!positional[0]) {
    process.stderr.write("Usage: node scripts/evaluate-engine-v2.mjs <input.json> [output.json] [--options-file=options.json]\n");
    process.exitCode = 2;
  } else {
    const result = evaluateDataset(JSON.parse(readFileSync(inputPath, "utf8")), options);
    const output = JSON.stringify(result, null, 2);
    if (positional[1]) writeFileSync(resolve(positional[1]), output + "\n");
    else process.stdout.write(output + "\n");
  }
}
