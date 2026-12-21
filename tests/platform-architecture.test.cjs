const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("platform shell loads as a separate ES module and keeps legacy runtime intact", () => {
  const html = read("docs/index.html");
  assert.match(html, /type="module" src="static\/platform-shell\.js\?v=20261221-04"/);
  assert.match(html, /static\/app\.js\?v=20261221-04/);
  assert.match(html, /static\/categories\.js\?v=20261221-04/);
  const app = read("docs/static/app.js");
  assert.match(app, /async function loadPredictions/);
  assert.match(app, /fetchBackupRows/);
  assert.match(app, /engine-fixtures/);
});

test("platform architecture has separate core and domain adapters", () => {
  const shell = read("docs/static/platform-shell.js");
  assert.match(shell, /from "\.\/platform\/core\/store\.js"/);
  assert.match(shell, /from "\.\/platform\/core\/event-bus\.js"/);
  assert.match(shell, /from "\.\/platform\/domains\/reference-feed\.js"/);
  assert.match(shell, /from "\.\/platform\/domains\/our-engine\.js"/);
  assert.match(read("docs/static/platform/core/store.js"), /Object\.freeze/);
  assert.match(read("docs/static/platform/core/event-bus.js"), /emit\(type/);
});

test("Reference Feed adapter is read-only and delegates to the existing UI", () => {
  const adapter = read("docs/static/platform/domains/reference-feed.js");
  assert.match(adapter, /querySelector\('\[data-source="elite"\]'\)/);
  assert.match(adapter, /snapshot\(\)/);
  assert.doesNotMatch(adapter, /fetch\(|\.insert\(|\.update\(|\.delete\(/);
});

test("Our Engine workspace explicitly separates candidate and production status", () => {
  const engine = read("docs/static/platform/domains/our-engine.js");
  assert.match(engine, /deployment: "candidate-only"/);
  assert.match(engine, /productionRouting: "unchanged"/);
  for (const market of ["Double Chance", "1X2", "Goals O/U", "BTTS", "Correct Score"]) assert.ok(engine.includes(market));
});

test("new platform routes preserve the Reference Feed category navigation", () => {
  const shell = read("docs/static/platform-shell.js");
  assert.match(shell, /data-route="overview"/);
  assert.match(shell, /data-route="predictions"/);
  assert.match(shell, /data-route="engine"/);
  assert.match(shell, /categoryNav/);
  assert.match(shell, /referenceFeed\.activate\(\)/);
});
