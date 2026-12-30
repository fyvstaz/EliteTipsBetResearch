const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appPath = path.join(__dirname, "..", "docs", "static", "app.js");
const htmlPath = path.join(__dirname, "..", "docs", "index.html");
const source = fs.readFileSync(appPath, "utf8");
const archivePath = path.join(__dirname, "..", "supabase", "functions", "engine-prediction-archive", "index.ts");
const archiveSource = fs.readFileSync(archivePath, "utf8");
const fixturesSource = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "engine-fixtures", "index.ts"), "utf8");
const historySource = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "engine-team-history", "index.ts"), "utf8");
const sportsSource = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "engine-sports-data", "index.ts"), "utf8");
const html = fs.readFileSync(htmlPath, "utf8");

function makeRenderers(view) {
  const start = source.indexOf("function renderPriceCapture(row){");
  const end = source.indexOf("function activeProfileLabel()", start);
  assert.notEqual(start, -1, "price capture renderer must exist");
  assert.notEqual(end, -1, "renderer block boundary must exist");
  const rendererBlock = source.slice(start, end);
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const state = { view, source: "engine", day: true };
  const factory = new Function("state", "escapeHtml", "dateLabel", "outcomeMarkup",
    rendererBlock + "; return { renderCard, renderListRow, renderDetail, renderCouponSummary, predictionOdds, canonicalPredictionLine, slipEligible, slipButton };");
  return factory(state, escapeHtml, () => "07 Dec 2026", () => "<span>WON</span>");
}

const fixture = {
  home: "Team <A>", away: "Team B", league: "Premier League",
  display_date: "2026-12-07", match_date: "2026-12-07", match_time: "18:00",
  selection: "1X2: Home", odds: "1.52", result_status: "pending", model: true,
  model_market: "1X2", model_selection: "Home", price_requirement: "Real entry quote required",
  prediction_version_id: "version-test-1", match_id: "fixture-test-1",
  home_sample: 8, away_sample: 8, expected_home_goals: 1.5, expected_away_goals: 0.8,
  probability: 0.68, confidence_percent: 68, fair_odds: 1.52, odds_type: "model_fair",
  coupon_name: "DAILY 10+ · TEST", coupon_total_odds: 10.5, coupon_probability: 0.08
};

test("renderer evaluates price gate and capture markup, never leaks template source", () => {
  for (const view of ["card", "list", "detail"]) {
    const renderers = makeRenderers(view);
    const output = view === "card" ? renderers.renderCard(fixture)
      : view === "list" ? renderers.renderListRow(fixture)
      : renderers.renderDetail(fixture, 0);
    assert.match(output, /MODEL PROBABILITY/);
    assert.match(output, /68\.0%/);
    assert.ok(!output.includes("MODEL FAIR ODDS") && !output.includes("1.520") && !output.includes("1.52"));
    assert.match(output, /PRICE GATE · Real entry quote required/);
    assert.doesNotMatch(output, /\\?\$\{row\.price_requirement/);
    assert.doesNotMatch(output, /\\?\$\{renderPriceCapture\(row\)\}/);
    assert.match(output, /Team &lt;A&gt;/);
    if (view === "list") assert.doesNotMatch(output, /class="odds-capture"/);
    else assert.match(output, /class="odds-capture"/);
  }
});

test("HTML static IDs are unique and all app.js static ID references exist", () => {
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], [], "duplicate HTML id attributes");
  const referenced = [...source.matchAll(/\$\(["']([^"']+)["']\)/g)].map(match => match[1]);
  const missing = [...new Set(referenced)].filter(id => !ids.includes(id));
  assert.deepEqual(missing, [], "app.js references missing HTML ids");
});

test("deployed CSS and JS asset cache versions stay synchronized", () => {
  const refs = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
    .map(match => match[1]);
  const versions = refs.map(ref => (ref.match(/[?&]v=([^&]+)/) || [])[1]).filter(Boolean);
  assert.equal(refs.length, 4, "expected categories.js, app.js, platform shell module, and one CSS asset");
  assert.equal(refs.filter(ref => /\.js(?:\?|$)/.test(ref)).length, 3, "category registry, app runtime and platform shell must be loaded");
  const jsRefs = refs.filter(ref => /\.js(?:\?|$)/.test(ref));
  assert.ok(jsRefs[0].includes("categories.js"), "category registry must load before app.js");
  assert.ok(jsRefs[1].includes("app.js"), "app.js must load after the category registry");
  assert.ok(jsRefs[2].includes("platform-shell.js"), "platform shell must load as the final ES module");
  assert.equal(new Set(versions).size, 1, "asset cache versions must match");
});

test("date normalization is deterministic in the Africa/Lagos calendar", () => {
  const start = source.indexOf("function normalizeDate(value){");
  const end = source.indexOf("function previousCalendarDate(date)", start);
  assert.notEqual(start, -1, "date normalizer must exist");
  assert.notEqual(end, -1, "date helper boundary must exist");
  const dateBlock = source.slice(start, end);
  const helpers = new Function(dateBlock + "; return { normalizeDate, lagosToday };")();
  assert.equal(helpers.normalizeDate("7.12.2026"), "2026-12-07");
  assert.equal(helpers.normalizeDate("2026-12-06T23:30:00Z"), "2026-12-07");
  assert.equal(helpers.lagosToday(new Date("2026-12-06T23:30:00Z")), "2026-12-07");
});


test("historical score lookup widens date matching only when the one-day match misses", () => {
  assert.ok(source.includes('if(!candidates.length)candidates=indexed.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)<=259200000);'));
  assert.ok(source.includes("Legacy feed dates can drift by two calendar days"));
  assert.ok(source.includes("As above, allow a narrow fallback for known legacy date drift only if the normal one-day match misses"));
  assert.ok(source.includes('const closest=candidates.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)===nearest);'));
});

test("accumulator summary displays combined model probability only, without fair-odds figures", () => {
  const renderers = makeRenderers("list");
  const output = renderers.renderCouponSummary(fixture, 7);
  assert.match(output, /Combined model probability: 8\.00%/);
  assert.match(output, /NOT bookmaker odds/);
  assert.match(output, /7 legs/);
  assert.doesNotMatch(output, /COMBINED MODEL FAIR ODDS/);
  assert.doesNotMatch(output, /10\.500×/);
});

test("quality accumulator chooses highest-probability diversified legs and enforces target odds", () => {
  const start = source.indexOf("function buildAccumulator(");
  const end = source.indexOf("async function loadPredictions", start);
  assert.notEqual(start, -1, "accumulator builder must exist");
  assert.notEqual(end, -1, "accumulator helper boundary must exist");
  const helper = source.slice(start, end);
  const buildAccumulator = new Function(helper + "; return buildAccumulator;")();
  const entries = [
    {item:{fixture:{id:"m1",league:"L1"}},pick:{probability:.78,fair_odds:1.28}},
    {item:{fixture:{id:"m2",league:"L2"}},pick:{probability:.77,fair_odds:1.30}},
    {item:{fixture:{id:"m3",league:"L3"}},pick:{probability:.76,fair_odds:1.32}},
    {item:{fixture:{id:"m4",league:"L4"}},pick:{probability:.74,fair_odds:1.35}},
    {item:{fixture:{id:"m5",league:"L1"}},pick:{probability:.79,fair_odds:1.26}}
  ];
  const result = buildAccumulator(entries,{targetOdds:2,minLegs:3,maxLegs:4,minProbability:.75,uniqueLeague:true});
  assert.equal(result.chosen.length,3);
  assert.deepEqual(result.chosen.map(x=>x.pick.probability),[.79,.77,.76]);
  assert.ok(result.totalOdds >= 2);
  assert.equal(new Set(result.chosen.map(x=>x.item.fixture.league)).size,3);
});

test("Daily 10+ requires at least seven quality legs and a genuine 10.000+ model total", () => {
  const start = source.indexOf("function buildAccumulator(");
  const end = source.indexOf("async function loadPredictions", start);
  const buildAccumulator = new Function(source.slice(start,end) + "; return buildAccumulator;")();
  const entries = Array.from({length:10},(_,i)=>({item:{fixture:{id:"d"+i,league:"League "+i}},pick:{probability:.714,fair_odds:1.40}}));
  const result = buildAccumulator(entries,{targetOdds:10,minLegs:7,maxLegs:10,minProbability:.70,uniqueLeague:true});
  assert.equal(result.chosen.length,7);
  assert.ok(result.totalOdds >= 10);
  const short = buildAccumulator(entries.slice(0,6),{targetOdds:10,minLegs:7,maxLegs:10,minProbability:.70,uniqueLeague:true});
  assert.equal(short.chosen.length,0);
});

test("VIP selector is stricter than the standard 60% engine floor", () => {
  assert.match(source, /p\.probability>=0\.75&&p\.fair_odds>=1\.25&&p\.fair_odds<=1\.40&&item\.model\.home_sample>=8&&item\.model\.away_sample>=8/);
  assert.match(source, /VIP standard: BTTS only; at least 75% model probability/);
});

test("league-market watchlist marks selected relationships without touching model probability", () => {
  const renderers = makeRenderers("card");
  const priorityOutput = renderers.renderCard(fixture);
  assert.match(priorityOutput, /VALIDATION PRIORITY · England Premier League · Match Winner \/ Handicap/);
  const noPriority = renderers.renderCard({...fixture, model_market:"BTTS", selection:"BTTS Yes"});
  assert.doesNotMatch(noPriority, /VALIDATION PRIORITY/);
  const start = source.indexOf("function canonicalWatchlistLeague(value){");
  const end = source.indexOf("function renderLeagueMarketPriority(row){", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const helpers = new Function(source.slice(start, end) + "; return { canonicalWatchlistLeague, leagueMarketPriority };")();
  assert.equal(helpers.canonicalWatchlistLeague("UEFA NATIONEL"), "UEFA Nations League");
  assert.equal(helpers.canonicalWatchlistLeague("Serie A"), "Italy League");
  assert.equal(helpers.leagueMarketPriority({league:"Turkey League",selection:"Correct Score 2-1"}), "Turkey League · Correct Score");
  assert.equal(helpers.leagueMarketPriority({league:"Italy League",model_market:"BTTS"}), "");
  assert.equal(helpers.leagueMarketPriority({league:"Turkey League",model_market:"Double Chance"}), "");
  assert.equal(helpers.leagueMarketPriority({league:"England Championship",model_market:"1X2"}), "");
});


test("forecast archive reports whether structured model-input snapshots are persisted", () => {
  assert.match(source, /saved\.feature_snapshots_persisted/);
  assert.match(source, /Structured feature snapshot pending database migration/);
  assert.match(source, /immutable forecast versions for result and price tracking/);
});


test("engine forecast rows preserve venue fallback and Dixon-Coles model context", () => {
  assert.match(source, /home_used_all_venues:m\.home_used_all_venues/);
  assert.match(source, /away_used_all_venues:m\.away_used_all_venues/);
  assert.match(source, /rho:m\.rho/);
});


test("archive Edge Function captures structured model inputs with a safe legacy fallback", () => {
  assert.match(archiveSource, /const optionalNumber=\(value:any\)=>value===null\|\|value===undefined\|\|value===""\?null/);
  assert.match(archiveSource, /feature_snapshot:featureSnapshot\(p\)/);
  assert.match(archiveSource, /feature_snapshot_schema:"xkp-model-inputs-v1"/);
  assert.match(archiveSource, /featureSnapshotsPersisted=false/);
  assert.match(archiveSource, /compatibleRows=versionRows\.map/);
});


test("archive Edge Function normalizes V2 football model inputs before snapshot persistence", () => {
  assert.match(archiveSource, /normalizeV2ModelInputs/);
  assert.match(archiveSource, /schema==="xkp-football-opp-adjusted-poisson-v2"/);
  assert.match(archiveSource, /feature_snapshot:featureSnapshot\(p\)/);
});

test("verified ESPN competitions are consistent across fixtures, history and archive validation", () => {
  const mappings = [
    ["Argentina League", "arg.1", "argentina league"],
    ["Argentina B League", "arg.2", "argentina b league"],
    ["Portugal Cup", "por.taca.portugal", "portugal cup"],
    ["USA League", "usa.1", "usa league"]
  ];
  for (const [display, slug, historyKey] of mappings) {
    assert.ok(fixturesSource.includes(`"${display}":["${slug}"]`), `${display} fixture mapping`);
    assert.ok(historySource.includes(`"${historyKey}":["${slug}"]`), `${display} history mapping`);
    assert.ok(archiveSource.includes(`"${display}"`), `${display} archive validation`);
  }
});


test("football forecast snapshots preserve the exact recent match inputs used by the model", () => {
  assert.match(source, /home_recent_matches:hr\.map/);
  assert.match(source, /away_recent_matches:ar\.map/);
  assert.match(source, /model_inputs:m\.model_inputs/);
  assert.match(archiveSource, /modelInputsSnapshot\(p\.model_inputs\)/);
  assert.match(archiveSource, /slice\(-12\)\.map\(snapshotMatch\)/);
  assert.match(archiveSource, /schema==="xkp-football-poisson-inputs-v1"/);
});


test("basketball and tennis model inputs are included in structured forecast snapshots", () => {
  assert.match(source, /schema:"xkp-basketball-form-v1"/);
  assert.match(source, /recent_matches:home\.recent_matches/);
  assert.match(source, /schema:"xkp-tennis-win-rate-v1"/);
  assert.match(source, /recent_results:a\.recent_results/);
  assert.match(archiveSource, /xkp-basketball-form-v1/);
  assert.match(archiveSource, /xkp-tennis-win-rate-v1/);
});


test("Our Engine opens on the validated low-risk Double Chance profile without changing its gates", () => {
  assert.match(source, /previousSource===\"elite\"&&state\.modelProfile===\"standard\"\)state\.modelProfile=\"elite-low-risk\"/);
  assert.match(source, /No Double Chance selections currently meet the six-match and 60% gates/);
  assert.match(source, /model\.sample_quality!==\"usable\"/);
  assert.match(source, /model\.markets\.filter\(m=>m\.confidence_percent>=60&&m\.fair_odds!==null\)/);
});

test("engine archive reconciles ESPN results when provider event IDs differ", () => {
  assert.match(archiveSource, /const findMatch=\(row:any\)=>/);
  assert.match(archiveSource, /const exact=byId\.get\(String\(row\.match_id\)\);if\(exact\)return exact/);
  assert.match(archiveSource, /normTeamName\(m\.home\)===home&&normTeamName\(m\.away\)===away/);
  assert.match(archiveSource, /return scores\.size===1\?closest\[0\]:null/);
  assert.match(archiveSource, /if\(!nearby\.length\)nearby=candidates\.filter/);
  assert.match(archiveSource, /for\(let offset=0;offset<teams\.length;offset\+=30\)/);
  assert.match(archiveSource, /teams:teamBatch/);
  assert.ok(archiveSource.includes(`const pendingParams=new URLSearchParams({select:"*",status:"eq.MODEL_ESTIMATE",match_date:"lt."+today`));
  assert.match(archiveSource, /Reconcile every overdue category in one history refresh/);
});


test("historical reference feed resolves supported basketball and tennis results through ESPN", () => {
  assert.match(source, /async function fetchEngineSportsResults\(rows\)/);
  assert.match(source, /functions\/v1\/engine-sports-data/);
  assert.match(source, /category==="Tennis Tips"/);
  assert.match(source, /const sportsScores=await fetchEngineSportsResults\(rows\)/);
  assert.match(sportsSource, /const resolve=\(row:any\)=>/);
  assert.match(sportsSource, /return orient\(closest\[0\],row\)/);
  assert.match(sportsSource, /winner_side:match\.winner_side/);
});

test("engine archive passes fixture names to sports-result matching fallback", () => {
  assert.match(archiveSource, /rows:items\.map\(row=>\(\{match_id:row\.match_id,match_date:row\.match_date,league,home:row\.home,away:row\.away\}\)\)/);
});

test("settled engine text statuses are reusable as verified historical score sources", () => {
  const start = source.indexOf("function settledImageOutcome(row){");
  const end = source.indexOf("function fixtureTeamsKey", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const helper = new Function(source.slice(start, end) + "; return settledImageOutcome;")();
  assert.equal(helper({status:"WON"}), "won");
  assert.equal(helper({status:"LOST"}), "lost");
  assert.equal(helper({status:"MODEL_ESTIMATE"}), null);
});


test("single qualifying pick is explicitly labeled as an incomplete accumulator instead of unavailable", () => {
  const start = source.indexOf("function renderCouponSummary(row,legCount){");
  const end = source.indexOf("// League-market watchlist:", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const helperSource = source.slice(start, end);
  assert.match(helperSource, /if\(legs<2\)/);
  assert.match(helperSource, /ACCUMULATOR STATUS/);
  assert.match(helperSource, /NOT FORMED/);
  assert.match(helperSource, /at least two eligible picks qualify/);
  assert.doesNotMatch(helperSource.slice(0, helperSource.indexOf("const oddsLabel=Number.isFinite(total)")), /NOT AVAILABLE/);
});


test("history and previous-day results are sorted newest-first while today's fixtures stay chronological", () => {
  const start = source.indexOf("function sortFeedRows(rows,currentDay=false){");
  const end = source.indexOf("function dedupeFeedRows(rows){", start);
  assert.notEqual(start, -1, "feed sorting helper must exist");
  assert.notEqual(end, -1, "feed sorting helper boundary must exist");
  const normalizeDate = value => {
    const s = String(value || "").trim();
    return s.length === 10 && s[4] === "-" && s[7] === "-" ? s : "";
  };
  const helper = source.slice(start, end);
  const sortFeedRows = new Function("normalizeDate", helper + "; return sortFeedRows;")(normalizeDate);
  const rows = [
    {match_date:"2026-12-07",match_time:"18:00",id:"old"},
    {match_date:"2026-12-09",match_time:"16:00",id:"latest-early"},
    {match_date:"2026-12-09",match_time:"20:00",id:"latest-late"},
    {match_date:"2026-12-08",match_time:"12:00",id:"middle"}
  ];
  assert.deepEqual(sortFeedRows(rows,false).map(row=>row.id),["latest-late","latest-early","middle","old"]);
  assert.deepEqual(sortFeedRows(rows,true).map(row=>row.id),["old","middle","latest-early","latest-late"]);
});


test("all Elite categories retrieve linked probability records without category substitution", () => {
  assert.match(source, /const probabilityRows=await fetchEliteProbabilityScores\(feedCategory\)/);
  assert.match(source, /const probabilityRows=await fetchEliteProbabilityScores\(feedCategory\),scoreMap=new Map\(probabilityRows\.map\(row=>\[probabilityMatchKey\(row\),row\]\)\)/);
  assert.match(source, /probabilityMatchKey\(row\)/);
  assert.match(source, /MODEL PROBABILITY NOT RECORDED/);
});

test("Fixed VIP renders linked probability scores and never fabricates missing estimates", () => {
  assert.match(source, /function renderProbabilityScore\(row\)/);
  assert.match(source, /MODEL PROBABILITY NOT RECORDED/);
  assert.match(source, /probabilityMatchKey\(row\)/);
  assert.match(source, /fetchEliteProbabilityScores\(feedCategory\)/);
  assert.match(source, /confidence_percent:Number\(score\.confidence_percent\)/);
  assert.match(source, /probability-chip/);
});

test("all-category refresh is driven by the canonical registry and preserves category-specific feeds", () => {
  assert.match(source, /async function refreshAllEliteFeeds\(\)/);
  assert.match(source, /const categories=CATEGORY_REGISTRY,total=categories\.length/);
  assert.match(source, /categoryEntry\.feedCategory/);
  assert.match(source, /completed\+"\/"\+total/);
  const registry = fs.readFileSync(path.join(__dirname, "..", "docs", "static", "categories.js"), "utf8");
  assert.doesNotMatch(registry, /Correct Score VIP/);
  assert.ok(registry.includes('label: "Daily 50 Odds", feedCategory: "Daily 50+Odds VIP"'));
  assert.match(source, /action:"refresh_category",category:name,day:true/);
  assert.match(source, /probabilities_captured/);
  assert.match(source, /\$\("syncAllBtn"\)\.addEventListener\("click",refreshAllEliteFeeds\)/);
  assert.match(source, /body:JSON\.stringify\(\{category:categoryConfig\(category\)\?\.feedCategory\|\|category,day\}\)/);
  assert.match(source, /const supported=new Set\(\[/);
});


test("desktop toolbar keeps period and layout tabs on one row while search yields width", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "docs", "static", "styles.css"), "utf8");
  assert.match(css, /@media\(min-width:1101px\)/);
  assert.match(css, /grid-template-columns:175px minmax\(150px,175px\) minmax\(0,1fr\) 155px/);
  assert.match(css, /\.toolbar-controls\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(css, /\.search-box\{width:100%;min-width:0;max-width:none/);
  assert.match(css, /\.mode-btn\{flex:1 1 0;min-width:0;padding:8px 5px;font-size:10px;white-space:nowrap/);
  assert.match(css, /\.view-btn\{padding:8px 8px;font-size:10px;white-space:nowrap/);
});

test("Our Engine navigation remains limited to its five intended categories", () => {
  assert.match(source, /const ENGINE_CATEGORY_LABELS=Object\.freeze\(\["Low Risk Tips","Football","Football VIP","Daily 10\+ Odds","Big Risk Big Money"\]\)/);
  assert.match(source, /return state\.source==="engine"\?CATEGORY_REGISTRY\.filter\(item=>ENGINE_CATEGORY_LABELS\.includes\(item\.label\)\):CATEGORY_REGISTRY/);
});

test("Our Engine desktop toolbar overrides its source-specific layout without hiding tabs", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "docs", "static", "styles.css"), "utf8");
  assert.match(css, /body\.engine-source \.toolbar\{grid-template-columns:175px minmax\(150px,175px\) minmax\(0,1fr\) 155px/);
  assert.match(css, /body\.engine-source \.toolbar-controls\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(css, /body\.engine-source \.mode-btn\{flex:1 1 0;min-width:0;padding:8px 5px;font-size:10px;white-space:nowrap/);
  assert.match(css, /body\.engine-source \.search-box\{width:100%;min-width:0;max-width:none/);
});


test("engine history requests are chunked within the ESPN 2–30 team limit", () => {
  const start = source.indexOf("const MAX_HISTORY_TEAMS_PER_REQUEST=30;");
  const end = source.indexOf("async function fetchEngineHistory", start);
  assert.notEqual(start, -1, "history request limit must be explicit");
  assert.notEqual(end, -1, "history batching helper boundary must exist");
  const helper = new Function(source.slice(start, end) + "; return buildHistoryLookupBatches;")();
  const names = Array.from({length: 31}, (_, i) => "Team " + i);
  const batches = helper(new Map([
    ["England Premier League", new Set(names)],
    ["Incomplete group", new Set(["Only team"])],
    ["Two-team group", new Set(["Home", "Away"])]
  ]));
  assert.deepEqual(batches.map(batch => batch.teams.length), [16, 15, 2]);
  assert.ok(batches.every(batch => batch.teams.length >= 2 && batch.teams.length <= 30));
  assert.deepEqual(batches.flatMap(batch => batch.teams).sort(), [...names, "Home", "Away"].sort());
  assert.ok(batches.every(batch => batch.league !== "Incomplete group"));
});


test("bookmaker price timestamps are server-authoritative, not browser-supplied", () => {
  assert.ok(archiveSource.includes("now=Date.now(),rows=[]"));
  assert.ok(archiveSource.includes("priceTs=now"));
  assert.ok(archiveSource.includes("price_timestamp:new Date(priceTs).toISOString()"));
  assert.ok(!archiveSource.includes("priceTs=Date.parse(String(s.price_timestamp"));
});


test("Reference Feed history and previous-day queries are category-scoped and stably paginated", () => {
  assert.match(source, /order:"match_date\.asc,id\.asc"/);
  assert.match(source, /let dailyRows=\[\],allFeedRows=\[\],categoryRows=\[\]/);
  assert.match(source, /fetchRows\(\{api_category:"eq."\+feedCategory\},loadSignal\)/);
  assert.match(source, /const scoped=day\?\[\.\.\.dailyScoped,\.\.\.fallbackScoped\]:categoryRows\.filter/);
  assert.match(source, /enrichHistoricalResults\(uniqueRows,allFeedRows\)/);
  assert.match(source, /state\.resultsOnly\?matchDate===previousCalendarDate\(today\):\(matchDate!==""&&matchDate<today\)/);
  assert.match(source, /if\(day&&row\.is_stale\)return false/);
});


test("Reference Feed period tabs have a dedicated full-width row outside the crowded toolbar", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
  const rowStart = html.indexOf('<nav class="period-switch-row"');
  const toolbarEnd = html.indexOf("</section>", html.indexOf('<section class="toolbar">'));
  assert.ok(rowStart > toolbarEnd, "period tabs must sit outside the source/model/search toolbar");
  const periodMarkup = html.slice(rowStart, html.indexOf("</nav>", rowStart));
  assert.match(periodMarkup, /data-day="true"[^>]*>Today's tips/);
  assert.match(periodMarkup, /data-day="false"[^>]*>History/);
  assert.match(periodMarkup, /data-results-only="true"[^>]*>Previous Day Results/);
  const css = fs.readFileSync(path.join(__dirname, "..", "docs", "static", "styles.css"), "utf8");
  assert.match(css, /\.period-switch-row\{[\s\S]*?width:100%/);
  assert.match(css, /\.period-switch-row \.mode-btn\{[\s\S]*?flex:1 1 0/);
});


test("prediction cards, list rows and detail rows expose one canonical match-pick-odds syntax", () => {
  assert.match(source, /function canonicalPredictionLine\(row\)/);
  assert.match(source, /base\+" @ "/);
  assert.match(source, /canonical-pick-line/);
  assert.match(source, /MODEL PROBABILITY/);
  assert.match(source, /\$\{slipButton\(row\)\}/);
});

test("accumulator slip adds only eligible upcoming picks with valid decimal odds and prevents duplicates", () => {
  assert.match(source, /function predictionOdds\(row\)/);
  assert.match(source, /function slipEligible\(row\)/);
  assert.match(source, /state\.slip\.some\(leg=>leg\.key===key\)/);
  assert.match(source, /function addSlipLeg\(row\)/);
  assert.match(source, /product\*leg\.odds/);
});

test("accumulator copy output is clean plain text without odds or internal identifiers", () => {
  assert.match(source, /leg\.home\+" vs "\+leg\.away\+" - "\+leg\.market/);
  assert.match(source, /navigator\.clipboard\.writeText\(text\)/);
  assert.match(source, /data-slip-remove/);
  assert.match(source, /copySlipBtn/);
});

test("accumulator cushion guidance highlights Double Chance and Over 1.5 without changing model selections", () => {
  assert.match(source, /function isCushionMarket\(row\)/);
  assert.ok(source.includes("double\\s*chance"));
  assert.ok(source.includes("over\\s*1\\.5"));
  assert.match(source, /HIGH-VARIANCE AWAY WIN/);
  const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
  assert.match(html, /Cushion discipline: favour Double Chance 1X\/X2 and Over 1\.5 Goals/);
});


test("accumulator DOM identifiers do not expose backend match IDs", () => {
  const start = source.indexOf("function slipKey(row){");
  const end = source.indexOf("function slipEligible(row){", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const keySource = source.slice(start, end);
  assert.doesNotMatch(keySource, /row\.match_id/);
  assert.match(keySource, /clean\(row\.home\)/);
});


test("accumulator buttons are visible on all fixtures and only enable for future pending picks", () => {
  assert.match(source, /function slipButton\(row\)/);
  assert.match(source, /"\+ Add to Slip"/);
  assert.match(source, /"Upcoming fixtures only"/);
  assert.match(source, /"Odds unavailable"/);
  assert.match(source, /!hasModelPrice\(row\)&&state\.day&&!state\.resultsOnly&&row\.result_status==="pending"/);
  assert.match(source, /return '<button type="button" class="slip-add-btn/);
});


test("stalled Supabase reads time out and enter the independent GitHub backup path", () => {
  assert.match(source, /async function fetchWithTimeout\(url,options=\{\},timeoutMs=10000\)/);
  assert.match(source, /const controller=new AbortController\(\)/);
  assert.match(source, /setTimeout\(\(\)=>controller\.abort\(\),timeoutMs\)/);
  assert.match(source, /fetchWithTimeout\(url,\{headers:apiHeaders\(\),signal\},10000\)/);
  const start = source.indexOf("async function fetchRows(filters,signal){");
  const end = source.indexOf("const MAX_HISTORY_TEAMS_PER_REQUEST", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const fetchRowsSource = source.slice(start, end);
  assert.match(fetchRowsSource, /if\(signal\?\.aborted\)throw signal\.reason/);
  assert.match(fetchRowsSource, /fetchBackupRows\(filters,error,signal\)/);
});


test("Our Engine never treats internal fair prices as bookmaker odds or slip prices", () => {
  const renderers = makeRenderers("card");
  assert.equal(renderers.predictionOdds(fixture), null);
  const feedRow = {...fixture, model: false, odds_type: "bookmaker", fair_odds: null, model_fair_odds: null, odds: "1.85"};
  assert.equal(renderers.predictionOdds(feedRow), 1.85);
  assert.equal(renderers.slipEligible(fixture), false);
  assert.match(renderers.slipButton(fixture), /Bookmaker quote required/);
  assert.ok(!renderers.canonicalPredictionLine(fixture).includes("@") && !renderers.canonicalPredictionLine(fixture).includes("1.52"));
  const noProbability = renderers.renderCard({...fixture, probability: undefined, fair_odds: 1.52});
  assert.match(noProbability, /MODEL PROBABILITY/);
  assert.ok(!noProbability.includes("1.520") && !noProbability.includes("1.52") && !noProbability.includes("MODEL FAIR ODDS"));
});


test("initial page and accumulator copy do not claim live odds or equate model estimates with bookmaker prices", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
  const shell = fs.readFileSync(path.join(__dirname, "..", "docs", "static", "platform-shell.js"), "utf8");
  assert.ok(html.includes('<div class="topbar-meta">PREDICTION CENTRE</div>'));
  assert.doesNotMatch(html, /LIVE PREDICTIONS|Model fair odds are estimates/);
  assert.match(html, /Model probabilities are estimates, not bookmaker prices/);
  assert.match(html, /Skip to main content/);
  assert.match(shell, /REFERENCE FEED · CURRENT SNAPSHOT/);
  assert.match(shell, /WORKSPACE READY/);
  assert.doesNotMatch(shell, /LIVE SNAPSHOT|PLATFORM ONLINE/);
});


test("switching sources aborts obsolete Reference Feed reads before they can use the backup", () => {
  assert.match(source, /activeLoadController=null/);
  assert.match(source, /if\(activeLoadController\)activeLoadController\.abort\(\)/);
  assert.match(source, /fetchRows\(\{api_category:"eq."\+feedCategory,api_day:"eq.true"\},loadSignal\)/);
  assert.match(source, /if\(signal\?\.aborted\)throw signal\.reason/);
  assert.match(source, /fetch\("data\/elite-feed\.json\?backup=1",\{cache:"no-store",signal\}\)/);
});


test("switching sources aborts obsolete Reference Feed reads before they can use the backup", () => {
  assert.match(source, /if\(activeLoadController\)activeLoadController\.abort\(\)/);
  assert.match(source, /const loadController=new AbortController\(\);activeLoadController=loadController;const loadSignal=loadController\.signal/);
  assert.match(source, /fetchRows\(\{api_category:"eq."\+feedCategory,api_day:"eq.true"\},loadSignal\)/);
  assert.match(source, /if\(signal\?\.aborted\)throw signal\.reason/);
  assert.match(source, /fetch\("data\/elite-feed\.json\?backup=1",\{cache:"no-store",signal\}\)/);
});

test("stale Supabase feed yields to a newer independent backup snapshot", () => {
  const match = source.match(/function shouldUseFreshBackup\(dbRows,backupRows,generatedAt,now=Date\.now\(\),scopeFailed=false\)\{[\s\S]*?\n\}/);
  assert.ok(match, "freshness decision helper must exist");
  const shouldUseFreshBackup = new Function(match[0] + "; return shouldUseFreshBackup;")();
  const now = Date.parse("2026-12-30T19:00:00Z");
  const dbStale = [{ last_seen_at: "2026-12-30T14:00:00Z", is_stale: false }];
  const backupFresh = [{ last_seen_at: "2026-12-30T18:55:00Z", is_stale: false }];
  assert.equal(shouldUseFreshBackup(dbStale, backupFresh, "2026-12-30T18:56:00Z", now), true);
  const dbCurrent = [{ last_seen_at: "2026-12-30T18:55:00Z", is_stale: false }];
  assert.equal(shouldUseFreshBackup(dbCurrent, backupFresh, "2026-12-30T18:56:00Z", now), false);
  assert.equal(shouldUseFreshBackup(dbStale, [], "2026-12-30T18:56:00Z", now), false);
  assert.equal(shouldUseFreshBackup(dbStale, backupFresh, "2026-12-30T18:56:00Z", now, true), false);
  assert.equal(shouldUseFreshBackup([], backupFresh, "2026-12-30T18:56:00Z", now), true);
  const staleRows = [
    { last_seen_at: "2026-12-30T18:55:00Z", is_stale: true },
    { last_seen_at: "2026-12-30T18:55:00Z", is_stale: true },
    { last_seen_at: "2026-12-30T18:55:00Z", is_stale: false }
  ];
  assert.equal(shouldUseFreshBackup(staleRows, backupFresh, "2026-12-30T18:56:00Z", now), true);
});


test("obsolete backup snapshot requests cannot overwrite the active load metadata", () => {
  assert.match(source, /backupSnapshotGeneration=0/);
  assert.match(source, /const generation=backupSnapshotGeneration/);
  assert.match(source, /generation===backupSnapshotGeneration\)backupSnapshotPromise=null/);
  assert.match(source, /generation!==backupSnapshotGeneration/);
  assert.match(source, /backupSnapshotGeneration\+\+;backupSnapshotPromise=null;backupSnapshotMeta=null/);
});


test("backup snapshots with a failed category/day scope are not treated as fresh", () => {
  assert.match(source, /scopes_failed:Array\.isArray\(payload\.scopes_failed\)\?payload\.scopes_failed:\[\]/);
  assert.match(source, /scopeFailed=!categoryFilter\?failedScopes\.length>0/);
  assert.match(source, /shouldUseFreshBackup\(rows,backupRows,backupSnapshotMeta\?\.generated_at,Date\.now\(\),scopeFailed\)/);
});

test("Low Risk model label and accumulator caution do not overstate historical validation", () => {
  assert.match(source, /"elite-low-risk":"Elite Low Risk Model — Double Chance"/);
  assert.doesNotMatch(source, /30\/32 settled sample|0 wins from 23 settled coupons|Validated Low Risk/);
});


test("unverified historical scores are hidden and their outcomes are withheld pending verification", () => {
  const annotateSource = source.match(/function annotateReferenceScoreIntegrity\(rows,contextRows=rows\)\{[\s\S]*?\n\}/);
  const normalizeSource = source.match(/function normalizeFeedRow\(row\)\{[\s\S]*?\n\}/);
  const integritySource = source.match(/function scoreIntegrityMarkup\(row\)\{[\s\S]*?\n\}/);
  const outcomeSource = source.match(/function outcomeMarkup\(row\)\{[^\n]*\}/);
  assert.ok(annotateSource && normalizeSource && integritySource && outcomeSource);
  const annotate = new Function(annotateSource[0] + "; return annotateReferenceScoreIntegrity;")();
  const normalize = new Function("pendingStatus", "normalizeDate", "lagosToday", "settlement",
    normalizeSource[0] + "; return normalizeFeedRow;")(
      () => false, value => String(value || "").slice(0, 10), () => "2026-12-30", () => "won"
    );
  const outcome = new Function("escapeHtml", integritySource[0] + "\n" + outcomeSource[0] + "; return outcomeMarkup;")(value => String(value));
  const won = "https://bettingtips-api.azurewebsites.net/Media/MatchStatus/e3190eb4-3e86-4e9f-aac4-1c5825076a24.png";
  const football = { status: won, match_date: "2026-12-29", league: "Premier League", home: "A", away: "B", home_score: 0, away_score: 0 };
  const footballRow = normalize(annotate([football], [football])[0]);
  assert.equal(footballRow.score, "0 - 0");
  assert.match(outcome(footballRow), /FINAL · 0 - 0/);

  const conflictA = { ...football, league: "EuroLeague", home: "Real Madrid", away: "Barcelona", home_score: 89, away_score: 77 };
  const conflictB = { ...conflictA, api_category: "Other Category", home_score: 88, away_score: 77 };
  const conflictRow = normalize(annotate([conflictA], [conflictA, conflictB])[0]);
  assert.equal(conflictRow.result_status, "unresolved");
  assert.equal(conflictRow.result_label, "AWAITING VERIFIED RESULT");
  assert.equal(conflictRow.score, null);
  assert.match(outcome(conflictRow), /SCORE CONFLICT · HIDDEN/);

  const basketball = { ...football, league: "NBA", home: "Team A", away: "Team B", home_score: 0, away_score: 0 };
  const basketballRow = normalize(annotate([basketball], [basketball])[0]);
  assert.equal(basketballRow.result_status, "unresolved");
  assert.equal(basketballRow.result_label, "AWAITING VERIFIED RESULT");
  assert.equal(basketballRow.score, null);
  assert.match(outcome(basketballRow), /SCORE UNVERIFIED/);
});
