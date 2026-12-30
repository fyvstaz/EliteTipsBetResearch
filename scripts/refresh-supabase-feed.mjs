import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { setTimeout as delay } from "node:timers/promises";

const app = await readFile("docs/static/app.js", "utf8");
const url = app.match(/const SUPABASE_URL="([^"]+)"/)?.[1];
const key = app.match(/const SUPABASE_PUBLIC_KEY="([^"]+)"/)?.[1];
const jwt = app.match(/const SUPABASE_ANON_JWT="([^"]+)"/)?.[1];
if (!url || !key || !key.startsWith("sb_publishable_") || !jwt || !jwt.startsWith("eyJ")) {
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
let totalIneligible = 0;

for (let index = 0; index < categories.length; index++) {
  const category = categories[index];
  const payload = { action: "refresh_category", category: category.feedCategory, day: true };
  let response, data = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: key,
        authorization: "Bearer " + jwt,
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
  const ok = Boolean(response?.ok && result.completed === true && fallback.completed === true && recorder.ok === true);
  totalCaptured += Number(recorder.probabilities_captured || 0);
  totalIneligible += Number(recorder.ineligible_records_written || 0);
  const report = {
    label: category.label,
    feed_category: category.feedCategory,
    http_status: response?.status ?? null,
    daily_complete: result.completed === true,
    all_feed_complete: fallback.completed === true,
    recorder_ok: recorder.ok === true,
    probabilities_captured: Number(recorder.probabilities_captured || 0),
    ineligible_records_written: Number(recorder.ineligible_records_written || 0),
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
  ineligible_records_written: totalIneligible,
  failures
}, null, 2));

if (failures.length) {
  throw new Error(failures.length + " category refresh(es) or probability-recorder runs failed.");
}
