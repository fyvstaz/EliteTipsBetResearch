const test = require("node:test");
const assert = require("node:assert/strict");

test("unchanged snapshot preserves first-seen but advances last-seen", async () => {
  const { mergeSnapshotRecord } = await import("../scripts/backup-snapshot-merge.mjs");
  const prior = { match_id: "fixture-1", selection: "Home wins", retrieved_at: "2026-12-01T00:00:00.000Z", last_seen_at: "2026-12-01T00:00:00.000Z" };
  const current = { match_id: "fixture-1", selection: "Home wins", retrieved_at: "2026-12-27T00:00:00.000Z", last_seen_at: "2026-12-27T00:00:00.001Z" };
  const merged = mergeSnapshotRecord(prior, current);
  assert.equal(merged.retrieved_at, prior.retrieved_at);
  assert.equal(merged.last_seen_at, current.last_seen_at);
  assert.equal(prior.last_seen_at, "2026-12-01T00:00:00.000Z");
});

test("changed records keep their new first-seen and last-seen timestamps", async () => {
  const { mergeSnapshotRecord } = await import("../scripts/backup-snapshot-merge.mjs");
  const prior = { match_id: "fixture-1", selection: "Home wins", retrieved_at: "2026-12-01T00:00:00.000Z", last_seen_at: "2026-12-01T00:00:00.000Z" };
  const current = { match_id: "fixture-1", selection: "Draw", retrieved_at: "2026-12-27T00:00:00.000Z", last_seen_at: "2026-12-27T00:00:00.001Z" };
  assert.deepEqual(mergeSnapshotRecord(prior, current), current);
});

test("new records pass through unchanged", async () => {
  const { mergeSnapshotRecord } = await import("../scripts/backup-snapshot-merge.mjs");
  const current = { match_id: "fixture-2", retrieved_at: "2026-12-27T00:00:00.000Z", last_seen_at: "2026-12-27T00:00:00.001Z" };
  assert.equal(mergeSnapshotRecord(null, current), current);
});
