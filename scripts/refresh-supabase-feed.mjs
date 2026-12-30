import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { setTimeout as delay } from "node:timers/promises";

const app = await readFile("docs/static/app.js", "utf8");
const url = app.match(/const SUPABASE_URL="([^"]+)"/)?.[1];
const key = app.match(/const SUPABASE_PUBLIC_KEY="([^"]+)"/)?.[1];
if (!url || !key || !key.startsWith("sb_publishable_")) {
  throw new Error("Could not read the public Supabase endpoint/key from the checked-in frontend.");
}

const registrySource = await readFile("docs/static/categories.js", "utf8");
const context = { window: {} };
runInNewContext(registrySource, context);
const categories = context.window.ELITE_CATEGORY_REGISTRY;
if (!Array.isArray(categories) || categories.length !== 17) {
  throw new Error("Expected the 17-category public registry; found " + (categories?.length ?? "none"));
}

const endpoint = url + "/functions/v1/elite-tips-feed-refresh";
const failures = [];
let totalCaptured = 0;
let totalRepaired = 0;
let totalSkipped = 0;
let totalIneligible = 0;
let totalRetryable = 0;

for (let index = 0; index < categories.length; index++) {
  const category = categories[index];
  const payload = { action: "refresh_category", category: category.feedCategory, day: true };
  let response, data = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: key,
        authorization: "Bearer " + key,
        origin: "https://fyvstaz.github.io",
        "content-type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90000)
    });
    data = await response.json().catch(() => ({}));
    if (response.status === 429 && attempt < 2) {
      await delay(13000);
      continue;
    }
    break;
  }

  const result = data.result || {};
  const fallback = result.all_feed_fallback || {};
  const recorder = result.probability_recorder || {};
  const integrity = result.integrity || {};
  const ok = Boolean(response?.ok && result.completed === true && fallback.completed === true && recorder.ok === true && integrity.ok === true);
  totalCaptured += Number(recorder.probabilities_captured || 0);
  totalRepaired += Number(recorder.versions_repaired || 0);
  totalSkipped += Number(recorder.already_recorded_or_skipped || 0);
  totalIneligible += Number(recorder.ineligible_records_written || 0);
  totalRetryable += Number(recorder.retryable_waiting || 0);
  const report = {
    label: category.label,
    feed_category: category.feedCategory,
    http_status: response?.status ?? null,
    daily_complete: result.completed === true,
    all_feed_complete: fallback.completed === true,
    recorder_ok: recorder.ok === true,
    source_rows: Number(recorder.source_rows || 0),
    upcoming_distinct_selections: Number(recorder.upcoming_distinct_selections || 0),
    fixtures_considered: Number(recorder.fixtures_considered || 0),
    versions_repaired: Number(recorder.versions_repaired || 0),
    probabilities_captured: Number(recorder.probabilities_captured || 0),
    already_recorded_or_skipped: Number(recorder.already_recorded_or_skipped || 0),
    retryable_waiting: Number(recorder.retryable_waiting || 0),
    ineligible_records_written: Number(recorder.ineligible_records_written || 0),
    settlement: recorder.settlement || null,
    integrity,
    error: data.error || recorder.error || null
  };
  console.log(JSON.stringify(report));
  if (!ok) failures.push(report);
  if (index < categories.length - 1) await delay(13000);
}

console.log(JSON.stringify({
  categories_attempted: categories.length,
  categories_failed: failures.length,
  probabilities_captured: totalCaptured,
  versions_repaired: totalRepaired,
  already_recorded_or_skipped: totalSkipped,
  retryable_waiting: totalRetryable,
  ineligible_records_written: totalIneligible,
  failures
}, null, 2));

if (failures.length) {
  throw new Error(failures.length + " category refresh(es) or probability-recorder runs failed.");
}
