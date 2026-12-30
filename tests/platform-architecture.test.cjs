const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("platform shell loads the versioned app and platform modules", () => {
  const html = read("docs/index.html");
  assert.match(html, /static\/platform-shell\.js\?v=20261230-11/);
  assert.match(html, /static\/app\.js\?v=20261230-11/);
  assert.match(html, /static\/categories\.js\?v=20261230-11/);
  assert.match(html, /static\/styles\.css\?v=20261230-11/);
});

test("platform architecture retains separate core and domain adapters", () => {
  const shell = read("docs/static/platform-shell.js");
  assert.match(shell, /platform\/core\/store\.js/);
  assert.match(shell, /platform\/core\/event-bus\.js/);
  assert.match(shell, /platform\/core\/route-boundary\.js/);
  assert.match(shell, /platform\/domains\/reference-feed\.js/);
  assert.match(shell, /platform\/domains\/our-engine\.js/);
  assert.match(read("docs/static/platform/core/store.js"), /Object\.freeze/);
  assert.match(read("docs/static/platform/core/event-bus.js"), /emit\(type/);
});

test("Reference Feed adapter remains read-only and exposes existing counters only", () => {
  const adapter = read("docs/static/platform/domains/reference-feed.js");
  assert.match(adapter, /querySelector\('\[data-source="elite"\]'\)/);
  assert.match(adapter, /crumbCategory/);
  assert.match(adapter, /snapshot\(\)/);
  assert.doesNotMatch(adapter, /fetch\(|\.insert\(|\.update\(|\.delete\(|localStorage|sessionStorage/);
});

test("analytics route reads current Reference Feed counters without changing records", () => {
  const shell = read("docs/static/platform-shell.js");
  assert.match(shell, /data-route="analytics"/);
  assert.match(shell, /id = "analyticsWorkspace"/);
  assert.match(shell, /referenceFeed\.snapshot\(\)/);
  assert.match(shell, /wins \+ losses/);
  assert.match(shell, /READ ONLY · LIVE COUNTERS/);
  assert.match(shell, /Pending, void and unresolved picks are not added/);
  assert.doesNotMatch(shell, /\.insert\(|\.update\(|\.delete\(|fetch\(/);
});

test("route boundary contains rendering failures and keeps error reporting isolated", () => {
  const source = read("docs/static/platform/core/route-boundary.js");
  const { createRouteBoundary } = new Function(source.replace("export function", "function") + "; return {createRouteBoundary};")();
  const reported = [];
  const boundary = createRouteBoundary({onError:(route,error)=>reported.push([route,error.message])});
  assert.deepEqual(boundary.run("overview",()=>42),{ok:true,value:42});
  const failed = boundary.run("analytics",()=>{throw new Error("render failed")});
  assert.equal(failed.ok,false);
  assert.equal(failed.error.message,"render failed");
  assert.deepEqual(reported,[["analytics","render failed"]]);
  const resilient = createRouteBoundary({onError:()=>{throw new Error("reporter failed")}});
  assert.equal(resilient.run("engine",()=>{throw new Error("contained")}).ok,false);
});

test("Our Engine candidate and production routing declarations remain unchanged", () => {
  const engine = read("docs/static/platform/domains/our-engine.js");
  assert.match(engine, /deployment: "candidate-only"/);
  assert.match(engine, /productionRouting: "unchanged"/);
  for (const market of ["Double Chance", "1X2", "Goals O/U", "BTTS", "Correct Score"]) assert.ok(engine.includes(market));
});

test("legacy prediction runtime and Reference Feed navigation remain connected", () => {
  const shell = read("docs/static/platform-shell.js");
  const app = read("docs/static/app.js");
  assert.match(shell, /data-route="predictions"/);
  assert.match(shell, /referenceFeed\.activate\(\)/);
  assert.match(app, /async function loadPredictions/);
  assert.match(app, /fetchBackupRows/);
  assert.match(app, /engine-fixtures/);
});


test("analytics parses locale-formatted counters without truncating thousands", () => {
  const shell = read("docs/static/platform-shell.js");
  const match = shell.match(/function parseCounter\(value\) \{[\s\S]*?\n\}/);
  assert.ok(match, "analytics counter parser must exist");
  const parseCounter = new Function(match[0] + "; return parseCounter;")();
  assert.equal(parseCounter("1,234"), 1234);
  assert.equal(parseCounter("56"), 56);
  assert.ok(Number.isNaN(parseCounter("—")));
  assert.match(shell, /PREDICTION CENTRE/);
  assert.doesNotMatch(shell, /LIVE PREDICTIONS/);
});


test("overview status labels describe a current snapshot rather than claiming live feed connectivity", () => {
  const shell = read("docs/static/platform-shell.js");
  assert.match(shell, /REFERENCE FEED · CURRENT SNAPSHOT/);
  assert.match(shell, /WORKSPACE READY/);
  assert.doesNotMatch(shell, /LIVE SNAPSHOT|PLATFORM ONLINE|Live figures from/);
});


test("published visual theme remains baby-blue and uses light browser controls", () => {
  const html = read("docs/index.html");
  const css = read("docs/static/styles.css");
  assert.match(html, /theme-color" content="#b9ddf3"/);
  assert.match(css, /FINAL PRODUCTION THEME — baby blue \/ sky blue/);
  assert.match(css, /color-scheme:light!important/);
  assert.match(css, /linear-gradient\(135deg,#9acced 0%,#b4dcf4 48%,#d7efff 100%\)/);
  assert.match(css, /\.sidebar\{[\s\S]*?background:linear-gradient\(180deg,#a6d7f5/);
});


test("public product identity is Prediction Research Platform, not the source feed brand", () => {
  const html = read("docs/index.html");
  assert.match(html, /<title>Prediction Research Platform \| Football Intelligence<\/title>/);
  assert.match(html, /<strong>PREDICTION RESEARCH<\/strong>/);
  assert.match(html, /<span class="brand-mark">PR<\/span>/);
  assert.doesNotMatch(html, /ELITE TIPS|EliteTips/);
});


test("every public category maps to an accepted backend feed category", () => {
  const registry = read("docs/static/categories.js");
  const refresh = read("supabase/functions/elite-tips-feed-refresh/index.ts");
  const feedCategories = [...registry.matchAll(/feedCategory:\s*"([^"]+)"/g)].map(match => match[1]);
  const allowedBlock = refresh.match(/const CATEGORIES = \[([\s\S]*?)\];/);
  assert.ok(allowedBlock, "feed refresh must declare its accepted category list");
  const allowed = [...allowedBlock[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(feedCategories).size, feedCategories.length, "feed categories must be unique");
  assert.deepEqual(feedCategories.filter(category => !allowed.includes(category)), []);
  assert.doesNotMatch(registry, /label:\s*"Correct Score VIP"/);
});


test("retired Correct Score VIP is excluded from active feed and backup category registries", () => {
  const feed = read("supabase/functions/elite-tips-feed-refresh/index.ts").toString("utf8");
  const backup = read("scripts/refresh-elite-backup.mjs").toString("utf8");
  assert.doesNotMatch(feed, /"Correct Score VIP"/);
  assert.doesNotMatch(backup, /"Correct Score VIP"/);
  assert.match(backup, /if \(!CATEGORIES\.includes\(row\.api_category\)\) continue;/);
});
