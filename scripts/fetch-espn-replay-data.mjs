#!/usr/bin/env node
/**
 * Download reproducible ESPN soccer history for an Our Engine walk-forward replay.
 * No Supabase access, Reference Feed access, or production writes.
 *
 * Usage:
 * node scripts/fetch-espn-replay-data.mjs --start=2026-09-11 --end=2026-12-04 --seasons=2025,2026 --out=espn-replay.json
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const LEAGUES = [
  ["England Premier League", "eng.1"], ["Spain League", "esp.1"],
  ["Germany League", "ger.1"], ["Italy League", "ita.1"],
  ["France League", "fra.1"], ["Netherlands League", "ned.1"],
  ["Portugal League", "por.1"], ["Scotland League", "sco.1"],
  ["England Championship", "eng.2"], ["Germany 2 League", "ger.2"]
];
const args = Object.fromEntries(process.argv.slice(2).map(x => {
  const i = x.indexOf("="); return i > 0 ? [x.slice(2, i), x.slice(i + 1)] : [x.replace(/^--/, ""), "true"];
}));
const START = args.start ?? "2026-09-11";
const END = args.end ?? "2026-12-04";
const SEASONS = String(args.seasons ?? "2025,2026").split(",").map(Number);
const OUTPUT = resolve(args.out ?? "espn-replay-dataset.json");
const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer/";

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""))) return false;
  const d = new Date(String(value) + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
if (!validDate(START) || !validDate(END) || START > END) throw new Error("Invalid --start/--end date window");
if (!SEASONS.length || SEASONS.some(y => !Number.isInteger(y) || y < 2010 || y > 2035)) throw new Error("Invalid --seasons list");

const localDate = value => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date(value));
const scoreValue = value => value && typeof value === "object" ? value.value ?? value.displayValue ?? null : value ?? null;
const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms));

async function getJson(url) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "OurEngineResearchReplay/1.0" },
        signal: AbortSignal.timeout(25000)
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error("ESPN HTTP " + response.status);
        await sleep(500 * (2 ** attempt));
        continue;
      }
      if (!response.ok) throw new Error("ESPN HTTP " + response.status);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await sleep(400 * (2 ** attempt));
    }
  }
  throw lastError ?? new Error("ESPN request failed");
}

async function mapLimit(items, limit, fn) {
  const output = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      try { output[index] = await fn(items[index], index); }
      catch (error) { output[index] = { error: error instanceof Error ? error.message : "Request failed" }; }
    }
  }));
  return output;
}

const directories = await mapLimit(LEAGUES, 5, async ([league, slug]) => {
  const data = await getJson(BASE + slug + "/teams?limit=1000");
  const teams = (data?.sports?.[0]?.leagues?.[0]?.teams ?? [])
    .map(x => x?.team).filter(t => t?.id)
    .map(t => ({ id: String(t.id), name: String(t.displayName ?? t.name ?? "") }));
  return { league, slug, teams };
});
const directoryErrors = directories.filter(x => x?.error).map(x => ({ error: x.error }));
const teamRows = directories.flatMap(x => x?.teams ? x.teams.map(team => ({ league: x.league, slug: x.slug, ...team })) : []);
const scheduleJobs = teamRows.flatMap(team => SEASONS.map(season => ({ ...team, season })));
const scheduleResults = await mapLimit(scheduleJobs, 12, async job => {
  const data = await getJson(BASE + job.slug + "/teams/" + job.id + "/schedule?season=" + job.season);
  return { job, events: Array.isArray(data?.events) ? data.events : [] };
});

const matchesById = new Map(), errors = [];
for (let i = 0; i < scheduleResults.length; i++) {
  const result = scheduleResults[i], job = scheduleJobs[i];
  if (result?.error) { errors.push({ league: job.league, team: job.name, season: job.season, error: result.error }); continue; }
  for (const event of result?.events ?? []) {
    const competition = event?.competitions?.[0] ?? {};
    const competitors = competition.competitors ?? [];
    const home = competitors.find(x => x.homeAway === "home");
    const away = competitors.find(x => x.homeAway === "away");
    if (!home || !away) continue;
    const kickoff = String(event.date ?? competition.date ?? "");
    if (!kickoff || !Number.isFinite(Date.parse(kickoff))) continue;
    const date = localDate(kickoff);
    const status = competition.status ?? event.status ?? {};
    const type = status.type ?? {};
    const hs = scoreValue(home.score), as = scoreValue(away.score);
    const completed = type.completed === true || type.state === "post";
    if (!completed || hs === null || as === null || !Number.isInteger(Number(hs)) || !Number.isInteger(Number(as))) continue;
    const id = String(event.id ?? competition.id ?? "");
    if (!id) continue;
    const key = job.slug + "::" + id;
    matchesById.set(key, {
      id, league: job.league, league_slug: job.slug, season: job.season, date,
      kickoff, home: String(home.team?.displayName ?? home.team?.name ?? ""),
      away: String(away.team?.displayName ?? away.team?.name ?? ""),
      home_score: Number(hs), away_score: Number(as), source: "ESPN"
    });
  }
}
const matches = [...matchesById.values()].sort((a, b) => a.date.localeCompare(b.date) || a.league.localeCompare(b.league));
const fixtures = matches.filter(m => m.date >= START && m.date <= END);
const counts = Object.fromEntries(LEAGUES.map(([league]) => [league, {
  historyMatches: matches.filter(m => m.league === league).length,
  targetFixtures: fixtures.filter(m => m.league === league).length
}]));
const dataset = {
  schema: "our-engine-espn-replay-dataset-v1",\n  collectorVersion: "1.0.1",
  generatedAt: new Date().toISOString(),
  source: "ESPN public team schedules",
  dateBasis: "Africa/Lagos calendar date",
  window: { start: START, end: END },
  seasons: SEASONS,
  coverage: { competitions: LEAGUES.length, teams: teamRows.length, scheduleRequests: scheduleJobs.length,
    successfulSchedules: scheduleResults.filter(x => x && !x.error).length,
    failedSchedules: errors.length + directoryErrors.length, uniqueCompletedMatches: matches.length,
    targetFixtures: fixtures.length, byCompetition: counts },
  errors: [...directoryErrors, ...errors],
  matches,
  fixtures
};
writeFileSync(OUTPUT, JSON.stringify(dataset));
process.stdout.write(JSON.stringify({ output: OUTPUT, coverage: dataset.coverage, errorCount: dataset.errors.length }) + "\n");
