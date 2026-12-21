#!/usr/bin/env node
/**
 * Tune only on an earlier chronological window. The later Sep-Dec 2026
 * evaluation window is deliberately excluded from parameter selection.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateDataset } from "./evaluate-engine-v2.mjs";

const START = "2026-01-01", END = "2026-09-10";
const CORE_MARKETS = ["Double Chance", "1X2", "Goals", "BTTS"];
const PER_LEAGUE = 30;

export function buildTuningSample(dataset, perLeague = PER_LEAGUE) {
  const grouped = new Map();
  for (const match of dataset.matches ?? []) {
    if (match.date < START || match.date > END) continue;
    if (!grouped.has(match.league)) grouped.set(match.league, []);
    grouped.get(match.league).push(match);
  }
  const fixtures = [];
  const coverage = {};
  for (const [league, rows] of grouped) {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    const take = Math.min(perLeague, rows.length);
    const selected = [];
    if (take === 1) selected.push(rows[0]);
    else for (let i = 0; i < take; i++) selected.push(rows[Math.round(i * (rows.length - 1) / (take - 1))]);
    fixtures.push(...selected);
    coverage[league] = { available: rows.length, sampled: selected.length, start: rows[0]?.date ?? null, end: rows.at(-1)?.date ?? null };
  }
  fixtures.sort((a, b) => a.date.localeCompare(b.date) || a.league.localeCompare(b.league));
  return { fixtures, coverage };
}

export function tuneParameters(dataset) {
  const sample = buildTuningSample(dataset);
  if (sample.fixtures.length < 100) throw new Error("Insufficient earlier-window fixtures for parameter tuning");
  const candidates = [];
  for (const halfLifeDays of [90, 180, 365]) {
    for (const ridge of [0.75, 1.5]) {
      for (const step of [0.45, 0.65]) {
        const model = { halfLifeDays, ridge, step, iterations: 32, interceptRidge: 0 };
        const result = evaluateDataset({ matches: dataset.matches, fixtures: sample.fixtures }, {
          model, minimumLeagueMatches: 50, minimumTeamMatches: 6
        });
        const marketMetrics = Object.fromEntries(CORE_MARKETS.map(market => [market, result.byMarket[market] ?? null]));
        const eligible = CORE_MARKETS.every(market => marketMetrics[market]?.n >= 100 && Number.isFinite(marketMetrics[market]?.brier));
        const meanBrier = eligible ? CORE_MARKETS.reduce((sum, market) => sum + marketMetrics[market].brier, 0) / CORE_MARKETS.length : null;
        const meanEce = eligible ? CORE_MARKETS.reduce((sum, market) => sum + marketMetrics[market].ece, 0) / CORE_MARKETS.length : null;
        candidates.push({ model, evaluatedFixtures: result.fixtureWindow.evaluated, eligible, meanBrier, meanEce, marketMetrics });
      }
    }
  }
  const ranked = candidates.filter(x => x.eligible).sort((a, b) => a.meanBrier - b.meanBrier || a.meanEce - b.meanEce);
  if (!ranked.length) throw new Error("No candidate met the minimum per-market tuning sample gate");
  const best = ranked[0];
  const routeEvaluation = evaluateDataset({ matches: dataset.matches, fixtures: sample.fixtures }, {
    model: best.model, minimumLeagueMatches: 50, minimumTeamMatches: 6
  });
  const routingPolicy = { default: {} };
  const globalRoutingEvidence = {};
  for (const market of ["1X2","Double Chance","Goals","BTTS","Correct Score"]) {
    const v1 = routeEvaluation.baselinePredictions.filter(x => x.market === market);
    const v2 = routeEvaluation.predictions.filter(x => x.market === market);
    const brier = rows => rows.length ? rows.reduce((sum, row) => sum + (row.probability - Number(row.outcome)) ** 2, 0) / rows.length : null;
    const v1Brier = brier(v1), v2Brier = brier(v2), n = Math.min(v1.length, v2.length);
    const useV2 = n >= 150 && v1Brier !== null && v2Brier !== null && (v1Brier - v2Brier) >= 0.003;
    routingPolicy.default[market] = useV2 ? "v2" : "v1";
    globalRoutingEvidence[market] = { n, v1Brier, v2Brier, v2BrierImprovement: v1Brier === null || v2Brier === null ? null : v1Brier - v2Brier, selected: routingPolicy.default[market] };
  }
  const routingEvidence = {};
  const leagues = [...new Set(routeEvaluation.predictions.map(x => x.league))].sort();
  for (const league of leagues) {
    routingPolicy[league] = {};
    routingEvidence[league] = {};
    for (const market of ["1X2","Double Chance","Goals","BTTS","Correct Score"]) {
      const v1 = routeEvaluation.baselinePredictions.filter(x => x.league === league && x.market === market);
      const v2 = routeEvaluation.predictions.filter(x => x.league === league && x.market === market);
      const brier = rows => rows.length ? rows.reduce((sum, row) => sum + (row.probability - Number(row.outcome)) ** 2, 0) / rows.length : null;
      const v1Brier = brier(v1), v2Brier = brier(v2), n = Math.min(v1.length, v2.length);
      const useV2 = n >= 25 && v1Brier !== null && v2Brier !== null && (v1Brier - v2Brier) >= 0.01;
      routingPolicy[league][market] = useV2 ? "v2" : "v1";
      routingEvidence[league][market] = { n, v1Brier, v2Brier, v2BrierImprovement: v1Brier === null || v2Brier === null ? null : v1Brier - v2Brier, selected: routingPolicy[league][market] };
    }
  }
  return {
    schema: "our-engine-v2-chronological-tuning-v2",
    tuningWindow: { start: START, end: END },
    selectionRule: "Minimum equal-weight mean Brier across Double Chance, 1X2, Goals and BTTS; ECE is tie-breaker. Candidate grid and earlier-window sample are fixed before the later evaluation window.",
    routingRule: "Start with V1 for every competition/market. Route to V2 only when at least 25 earlier-window fixtures exist and V2 Brier is at least 0.01 lower than V1 Brier for that competition and market.",
    sample: { fixtures: sample.fixtures.length, perLeague: PER_LEAGUE, byCompetition: sample.coverage },
    best,
    candidates: candidates.sort((a, b) => (a.meanBrier ?? Infinity) - (b.meanBrier ?? Infinity)),
    globalRoutingEvidence,
    diagnosticLeagueRoutingEvidence: routingEvidence,
    optionsFile: { model: best.model, routingPolicy, minimumLeagueMatches: 50, minimumTeamMatches: 6 }
  };
}

if (process.argv[1] && import.meta.url === new URL("file://" + resolve(process.argv[1])).href) {
  const inputPath = resolve(process.argv[2] ?? "");
  const optionsPath = resolve(process.argv[3] ?? "v2-options.json");
  const reportPath = resolve(process.argv[4] ?? "v2-tuning-report.json");
  if (!process.argv[2]) {
    process.stderr.write("Usage: node scripts/tune-engine-v2.mjs <dataset.json> [options.json] [report.json]\n");
    process.exitCode = 2;
  } else {
    const tuned = tuneParameters(JSON.parse(readFileSync(inputPath, "utf8")));
    writeFileSync(optionsPath, JSON.stringify(tuned.optionsFile, null, 2) + "\n");
    writeFileSync(reportPath, JSON.stringify(tuned, null, 2) + "\n");
    process.stdout.write(JSON.stringify({ tuningFixtures: tuned.sample.fixtures, best: tuned.best.model, meanBrier: tuned.best.meanBrier }) + "\n");
  }
}
