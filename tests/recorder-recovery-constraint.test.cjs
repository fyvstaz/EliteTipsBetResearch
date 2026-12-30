const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "elite-tips-probability-recorder", "index.ts"), "utf8");

test("archive recovery writes only database-approved provenance values", () => {
  assert.match(source, /timestamp_quality:"legacy_estimated",version_origin:"legacy_archive_backfill"/);
  assert.doesNotMatch(source, /timestamp_quality:"recovered_from_archive"/);
  assert.doesNotMatch(source, /version_origin:"partial_input_recovery"/);
});
