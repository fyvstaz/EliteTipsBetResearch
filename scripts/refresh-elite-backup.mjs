import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const API_URL = "https://bettingtips-api.azurewebsites.net/Mobile/WithPage";
const APP_ID = "16A4C3A1-9EBC-4D31-8555-9B16C106CA27";
const AES_KEY = "1BBE0E5E-4DAE-4B83-BF9A-C4029077B0BE";
const CATEGORIES = [
  "Low Risk Tips","Football","Football VIP","Daily 10+ Odds","Correct Score VIP",
  "Big Risk Big Money","Basketball Tips","Tennis Tips","Combo Tips","Over-Under",
  "Popular Bets","Single Game","Elite VIP","Special VIP","Fixed VIP","HT-FT VIP",
  "Daily 50+Odds VIP","All Sports VIP"
];
const UPSTREAM = { Football: "Just Football" };
const OUTPUT = path.resolve("docs/data/elite-feed.json");
const now = new Date();
const lagosToday = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
}).format(now);

function first(obj, ...names) {
  if (!obj || typeof obj !== "object") return null;
  for (const name of names) if (Object.hasOwn(obj, name)) return obj[name];
  const lower = new Map(Object.entries(obj).map(([k,v]) => [k.toLowerCase(), v]));
  for (const name of names) if (lower.has(name.toLowerCase())) return lower.get(name.toLowerCase());
  return null;
}
function decrypt(value) {
  if (typeof value !== "string" || !value) return value == null ? "" : String(value);
  try {
    const bytes = Buffer.from(value, "base64");
    if (!bytes.length || bytes.length % 16 !== 0) return value;
    const key = Buffer.from(AES_KEY.slice(0,16), "utf8");
    const decipher = crypto.createDecipheriv("aes-128-cbc", key, key);
    return Buffer.concat([decipher.update(bytes), decipher.final()]).toString("utf8");
  } catch { return value; }
}
function normalizedDate(value) {
  const s = String(value ?? "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[1] + "-" + iso[2] + "-" + iso[3];
  const d = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!d) return "";
  const day = Number(d[1]), month = Number(d[2]), year = Number(d[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return "";
  return year + "-" + String(month).padStart(2,"0") + "-" + String(day).padStart(2,"0");
}
function pending(status) {
  const s = String(status ?? "").toLowerCase();
  return s.includes("dca7ade1-99e5-4ac4-8e74-f4cffe2b387b") ||
    ["pending","upcoming","not started","scheduled","not settled"].some(x => s.includes(x));
}
function parse(payload, category, page, day) {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const root = first(payload, "AppResult","Result","Data","Categories","CategoryList","CategoriesList");
    if (root && typeof root === "object") payload = root;
  }
  let cats;
  if (Array.isArray(payload)) cats = payload;
  else if (payload && typeof payload === "object") {
    const list = first(payload,"categories","Categories","CategoryList","Coupons","CouponList","AppResult");
    if (Array.isArray(list)) cats = list;
    else if (Object.keys(payload).length === 0) cats = [];
    else if (["Coupons","CouponList","Matches","MatchList","Coupon","Match"].some(n =>
      Object.keys(payload).some(k => k.toLowerCase() === n.toLowerCase()))) cats = [payload];
    else throw new Error("Unknown upstream JSON structure");
  } else throw new Error("Upstream JSON must be an object or array");
  const rows = [];
  for (const c of cats) {
    if (!c || typeof c !== "object" || Array.isArray(c)) throw new Error("Malformed category");
    if (!["coupons","couponlist","coupon","matches","matchlist","match"].some(n =>
      Object.keys(c).some(k => k.toLowerCase() === n))) throw new Error("Category lacks match list");
    const catName = first(c,"Name","CategoryName","name");
    const categoryName = catName == null ? category : (decrypt(catName) || category);
    let coupons = first(c,"Coupons","CouponList","coupons");
    if (coupons == null) coupons = first(c,"Coupon","coupon","Matches","matches") != null ? [c] : [];
    if (!Array.isArray(coupons)) throw new Error("Coupons is not an array");
    for (const coupon of coupons) {
      if (!coupon || typeof coupon !== "object" || Array.isArray(coupon)) throw new Error("Malformed coupon");
      const couponName = decrypt(first(coupon,"Name"));
      const couponDate = decrypt(first(coupon,"Date"));
      const couponId = first(coupon,"Id","ID","CouponId","couponId");
      let matches = first(coupon,"Matches","MatchList","matches","Match","match");
      if (matches && typeof matches === "object" && !Array.isArray(matches)) matches = [matches];
      if (matches != null && !Array.isArray(matches)) throw new Error("Matches is not an array or object");
      for (const m of (Array.isArray(matches) ? matches : [])) {
        if (!m || typeof m !== "object" || Array.isArray(m)) throw new Error("Malformed match");
        const v = {};
        for (const field of ["Home","Visitor","Bet","Rate","Status","Date","Time","League","HomeScore","VisitorScore"]) {
          v[field] = decrypt(first(m, field));
        }
        const matchId = first(m,"Id","ID","MatchId","matchId","PublicRow");
        const couponDay = normalizedDate(couponDate);
        rows.push({
          category: categoryName || category, api_category: category,
          coupon_id: couponId == null ? null : String(couponId),
          coupon_name: couponName, coupon_date: couponDate,
          match_id: matchId == null ? null : String(matchId),
          home: v.Home, away: v.Visitor, league: v.League,
          match_date: day && couponDay === lagosToday && pending(v.Status) ? couponDay : v.Date,
          match_time: v.Time, selection: v.Bet, odds: v.Rate, status: v.Status,
          home_score: v.HomeScore, away_score: v.VisitorScore,
          api_page: page, api_day: day, retrieved_at: new Date().toISOString(),
          last_seen_at: new Date().toISOString(), is_stale: false,
          raw_ref: "github-pages-backup://" + encodeURIComponent(category) + "/" + day + "/" + page
        });
      }
    }
  }
  return rows;
}
async function fetchScope(category, day) {
  const rows = [], seen = new Set();
  let nextPage = 0, completed = false, pages = 0;
  for (let request = 0; request < 20; request++) {
    const url = new URL(API_URL);
    url.searchParams.set("id", APP_ID);
    url.searchParams.set("cat", UPSTREAM[category] ?? category);
    url.searchParams.set("day", String(day));
    url.searchParams.set("page", String(nextPage));
    url.searchParams.set("_refresh", String(Date.now()));
    let response, payload, body;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await fetch(url, { headers: {
          accept: "application/json", "cache-control": "no-cache",
          "user-agent": "EliteTipsGitHubBackup/1.0"
        }, signal: AbortSignal.timeout(20000) });
        body = await response.text();
        if (!response.ok) throw new Error("Upstream HTTP " + response.status);
        payload = JSON.parse(body);
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)));
      }
    }
    pages++;
    const signature = crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
    if (seen.has(signature)) { completed = true; break; }
    seen.add(signature);
    const parsed = parse(payload, category, nextPage, day);
    rows.push(...parsed);
    const hasNext = first(payload, "HasNextPage", "hasNextPage");
    const advertised = Number(first(payload, "NextPage", "nextPage"));
    if (hasNext === false || (!parsed.length && hasNext !== true)) { completed = true; break; }
    if (hasNext === true) nextPage = Number.isInteger(advertised) && advertised > nextPage ? advertised : nextPage + 1;
    else if (parsed.length) nextPage++;
    else { completed = true; break; }
  }
  if (!completed) throw new Error("Pagination did not terminate within 20 pages; old snapshot retained");
  return { rows, pages, completed: true };
}

let previous = { predictions: [], scopes: [] };
try { previous = JSON.parse(await fs.readFile(OUTPUT, "utf8")); } catch {}
const records = new Map();
for (const row of (previous.predictions || [])) {
  records.set([row.api_category, String(row.api_day), row.api_page, row.coupon_id, row.match_id].join("|"), row);
}
const successful = [], failures = [];
for (const category of CATEGORIES) {
  for (const day of [true, false]) {
    const scope = category + "|" + day;
    try {
      const result = await fetchScope(category, day);
      const previousScope = new Map([...records].filter(([, row]) => row.api_category === category && row.api_day === day));
      for (const [key] of previousScope) records.delete(key);
      for (const row of result.rows) {
        const key = [row.api_category, String(row.api_day), row.api_page, row.coupon_id, row.match_id].join("|");
        const prior = previousScope.get(key);
        if (prior) {
          const comparable = value => {
            const copy = { ...value };
            delete copy.retrieved_at;
            delete copy.last_seen_at;
            return JSON.stringify(copy);
          };
          if (comparable(prior) === comparable(row)) {
            row.retrieved_at = prior.retrieved_at;
            row.last_seen_at = prior.last_seen_at;
          }
        }
        records.set(key, row);
      }
      successful.push({ scope, pages: result.pages, records: result.rows.length });
      console.log("OK", scope, "pages", result.pages, "records", result.rows.length);
    } catch (error) {
      failures.push({ scope, error: String(error?.message || error) });
      console.error("FAILED", scope, String(error?.message || error), "- previous snapshot preserved");
    }
    await new Promise(resolve => setTimeout(resolve, 350));
  }
}
if (!successful.length) throw new Error("No feed scope refreshed successfully; previous backup file left unchanged.");
const predictions = [...records.values()].sort((a,b) =>
  String(a.api_category).localeCompare(String(b.api_category)) ||
  Number(a.api_day) - Number(b.api_day) ||
  String(a.match_date).localeCompare(String(b.match_date))
);
const output = {
  schema: "xkp-elite-feed-backup-v1",
  generated_at: new Date().toISOString(),
  source: "Elite Tips upstream API via GitHub Actions; no Supabase dependency",
  lagos_date: lagosToday,
  categories: CATEGORIES,
  scopes_refreshed: successful,
  scopes_failed: failures,
  predictions
};
await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
await fs.writeFile(OUTPUT, JSON.stringify(output, null, 2) + "\n");
console.log("Backup written:", predictions.length, "rows;", successful.length, "scopes refreshed;", failures.length, "scopes retained from prior snapshot.");
