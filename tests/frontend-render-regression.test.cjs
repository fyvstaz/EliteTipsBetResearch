const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appPath = path.join(__dirname, "..", "docs", "static", "app.js");
const htmlPath = path.join(__dirname, "..", "docs", "index.html");
const source = fs.readFileSync(appPath, "utf8");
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
    rendererBlock + "; return { renderCard, renderListRow, renderDetail };");
  return factory(state, escapeHtml, () => "07 Dec 2026", () => "<span>WON</span>");
}

const fixture = {
  home: "Team <A>", away: "Team B", league: "Premier League",
  display_date: "2026-12-07", match_date: "2026-12-07", match_time: "18:00",
  selection: "1X2: Home", odds: "1.52", result_status: "pending", model: true,
  model_market: "1X2", model_selection: "Home", price_requirement: "Real entry quote required",
  prediction_version_id: "version-test-1", match_id: "fixture-test-1",
  home_sample: 8, away_sample: 8, expected_home_goals: 1.5, expected_away_goals: 0.8
};

test("renderer evaluates price gate and capture markup, never leaks template source", () => {
  for (const view of ["card", "list", "detail"]) {
    const renderers = makeRenderers(view);
    const output = view === "card" ? renderers.renderCard(fixture)
      : view === "list" ? renderers.renderListRow(fixture)
      : renderers.renderDetail(fixture, 0);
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
  assert.equal(refs.length, 2, "expected one versioned JS and one versioned CSS asset");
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
