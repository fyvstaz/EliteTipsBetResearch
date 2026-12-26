import { createStore } from "./platform/core/store.js";
import { createEventBus } from "./platform/core/event-bus.js";
import { createReferenceFeedAdapter } from "./platform/domains/reference-feed.js";
import { ENGINE_WORKSPACE } from "./platform/domains/our-engine.js";
import { createRouteBoundary } from "./platform/core/route-boundary.js";

const store = createStore({ route: "overview" });
const bus = createEventBus();
const referenceFeed = createReferenceFeedAdapter();
const routeBoundary = createRouteBoundary({ onError: (route, error) => {
  let panel = main?.querySelector("[data-platform-route-error]");
  if (!panel && main) {
    panel = document.createElement("div");
    panel.dataset.platformRouteError = "true";
    panel.className = "platform-route-error";
    panel.setAttribute("role", "alert");
    panel.setAttribute("aria-live", "assertive");
    main.prepend(panel);
  }
  if (panel) { panel.hidden = false; panel.textContent = `The ${route} workspace could not be displayed. Your saved predictions have not been changed. Please try another workspace or reload the page.`; }
  console.error("Platform route failed:", route, error);
} });
const main = document.querySelector("#mainContent");
const sidebar = document.querySelector(".sidebar");
const nav = document.createElement("nav");
nav.className = "platform-primary-nav";
nav.setAttribute("aria-label", "Platform workspace");
nav.innerHTML = `
  <div class="platform-nav-label">WORKSPACE</div>
  <button type="button" data-route="overview" class="platform-nav-item is-active"><span>◫</span> Overview</button>
  <button type="button" data-route="predictions" class="platform-nav-item"><span>▤</span> Predictions</button>
  <button type="button" data-route="engine" class="platform-nav-item"><span>⌁</span> Our Engine</button>
  <button type="button" data-route="analytics" class="platform-nav-item"><span>▥</span> Analytics</button>
  <div class="platform-nav-divider"></div>
  <div class="platform-nav-label">REFERENCE FEED</div>
`;
sidebar?.insertBefore(nav, sidebar.querySelector(".nav-caption"));
const categoryLabel = sidebar?.querySelector(".nav-caption");
if (categoryLabel) categoryLabel.textContent = "CATEGORIES · REFERENCE FEED";

const overview = document.createElement("section");
overview.id = "platformOverview";
overview.className = "platform-page";
overview.innerHTML = `
  <div class="platform-welcome"><div><span class="platform-kicker">ELITETIPS INTELLIGENCE / OVERVIEW</span><h1>Good football decisions start with better evidence.</h1><p>Your prediction workspace, model operations and verified results in one place.</p></div><div class="platform-live"><i></i> WORKSPACE READY</div></div>
  <div class="platform-overview-grid">
    <article class="platform-panel platform-main-panel"><div class="panel-eyebrow">REFERENCE FEED · CURRENT SNAPSHOT</div><h2>Prediction performance</h2><p class="panel-copy">Current figures shown for the selected Reference Feed category. This view does not alter its source data or settlement logic.</p>
      <div class="platform-kpis">
        <div><span>AVAILABLE PICKS</span><strong data-kpi="picks">—</strong></div><div><span>FIXTURES</span><strong data-kpi="fixtures">—</strong></div><div><span>WON</span><strong data-kpi="wins">—</strong></div><div><span>LOST</span><strong data-kpi="losses">—</strong></div><div><span>HIT RATE</span><strong data-kpi="hitRate">—</strong></div>
      </div><button class="platform-primary-action" data-route="predictions">Open prediction centre <span>→</span></button>
    </article>
    <article class="platform-panel platform-engine-panel"><div class="panel-eyebrow">OUR ENGINE · MODEL OPERATIONS</div><h2>Independent prediction engine</h2><p class="panel-copy">A separate model workspace with versioned forecasts, market-level routing and validation controls.</p><div class="engine-status-row"><span>Candidate architecture</span><strong>V2 · SHADOW CANDIDATE</strong></div><div class="engine-status-row"><span>Production model</span><strong>V1 · UNCHANGED</strong></div><button class="platform-secondary-action" data-route="engine">Open Engine workspace <span>→</span></button></article>
  </div>
  <div class="platform-section-heading"><div><span class="platform-kicker">SYSTEM BOUNDARIES</span><h2>Two distinct prediction domains</h2></div><p>Separate sources, separate responsibilities. No cross-contamination.</p></div>
  <div class="platform-domain-grid"><article><span class="domain-index">01</span><h3>Reference Feed</h3><p>Existing third-party feed, category registry, refresh and settlement behaviour preserved.</p><span class="domain-tag">ISOLATED LEGACY DOMAIN</span></article><article><span class="domain-index">02</span><h3>Our Engine</h3><p>Independent fixture ingestion, team history, feature snapshots, model versions and validation.</p><span class="domain-tag domain-tag-accent">INDEPENDENT MODEL DOMAIN</span></article><article><span class="domain-index">03</span><h3>Platform Core</h3><p>Shared navigation, presentation components, state and user experience. Domain data remains separated.</p><span class="domain-tag">SHARED EXPERIENCE LAYER</span></article></div>
`;
const enginePage = document.createElement("section");
enginePage.id = "engineWorkspace";
enginePage.className = "platform-page";
enginePage.innerHTML = `
  <div class="platform-welcome"><div><span class="platform-kicker">MODEL OPERATIONS / OUR ENGINE</span><h1>Our Engine workspace</h1><p>Independent model pipeline, market routing and validation status. Candidate models are not automatically production models.</p></div><div class="engine-candidate-pill">CANDIDATE · NOT PROMOTED</div></div>
  <div class="engine-architecture-grid">
    <article class="platform-panel"><div class="panel-eyebrow">MODEL PIPELINE</div><h2>Forecast lifecycle</h2><ol class="engine-pipeline"><li><b>01</b><span><strong>Fixture ingestion</strong><small>ESPN fixtures, date validation and source checks</small></span></li><li><b>02</b><span><strong>Team history</strong><small>Recent results, home/away context and sample sufficiency</small></span></li><li><b>03</b><span><strong>Feature snapshot</strong><small>Versioned, reproducible model inputs</small></span></li><li><b>04</b><span><strong>Model registry</strong><small>Frozen V1 baseline and V2 candidate</small></span></li><li><b>05</b><span><strong>Market routing</strong><small>Per-market model selection and provenance</small></span></li><li><b>06</b><span><strong>Archive & validation</strong><small>Immutable prediction records and outcome evaluation</small></span></li></ol></article>
    <article class="platform-panel"><div class="panel-eyebrow">MARKET ROUTER</div><h2>Current candidate policy</h2><div id="engineMarketRoutes" class="engine-market-routes"></div><div class="engine-note"><strong>Promotion gate</strong><p>V2 remains a candidate. Production promotion requires clean forward-shadow evidence, stable calibration and verified data persistence. No live routing change is implied here.</p></div><button class="platform-primary-action" id="openEnginePredictions">Open live Engine predictions <span>→</span></button></article>
  </div>
  <div class="platform-panel platform-boundary-note"><strong>Reference Feed protection</strong><p>This workspace reads and displays Our Engine metadata only. It does not modify the Reference Feed source, scorer, refresh pipeline or settlement records.</p></div>
`;
const analyticsPage = document.createElement("section");
analyticsPage.id = "analyticsWorkspace";
analyticsPage.className = "platform-page";
analyticsPage.innerHTML = `
  <div class="platform-welcome"><div><span class="platform-kicker">PERFORMANCE / ANALYTICS</span><h1>Evidence before conclusions.</h1><p>A read-only view of the currently selected Reference Feed category. Figures are taken directly from the existing prediction centre.</p></div><div class="analytics-readonly-pill">READ ONLY · LIVE COUNTERS</div></div>
  <article class="platform-panel analytics-panel">
    <div class="analytics-heading"><div><div class="panel-eyebrow">REFERENCE FEED · CURRENT CATEGORY</div><h2 data-analytics="category">—</h2></div><span class="analytics-source">Existing settled outcomes only</span></div>
    <div class="analytics-kpis">
      <div><span>AVAILABLE PICKS</span><strong data-analytics="picks">—</strong><small>As shown in prediction centre</small></div>
      <div><span>UNIQUE FIXTURES</span><strong data-analytics="fixtures">—</strong><small>As shown in prediction centre</small></div>
      <div><span>WON</span><strong data-analytics="wins">—</strong><small>Settled wins</small></div>
      <div><span>LOST</span><strong data-analytics="losses">—</strong><small>Settled losses</small></div>
      <div><span>SETTLED SAMPLE</span><strong data-analytics="settled">—</strong><small>Wins + losses only</small></div>
      <div><span>SETTLED HIT RATE</span><strong data-analytics="hitRate">—</strong><small>Existing platform calculation</small></div>
    </div>
    <div class="analytics-integrity"><strong>How to read these figures</strong><p>These are current category counters, not an all-time portfolio report. Pending, void and unresolved picks are not added to the settled sample. No historical records are reprocessed and no model probabilities are recalculated here.</p></div>
    <button class="platform-primary-action" data-route="predictions">Open prediction centre <span>→</span></button>
  </article>
`;
main?.insertBefore(overview, main.querySelector(".page-heading"));
main?.insertBefore(enginePage, main.querySelector(".page-heading"));
main?.insertBefore(analyticsPage, main.querySelector(".page-heading"));
const workbench = [...main.children].filter(node => ["page-heading","toolbar","period-switch-row","stats-row","section-head","prediction-list","footer-note"].some(cls => node.classList?.contains(cls)) || node.id === "predictionList");
const updateOverview = () => {
  const snapshot = referenceFeed.snapshot();
  Object.entries(snapshot).forEach(([key,value]) => { const node = overview.querySelector('[data-kpi="'+key+'"]'); if(node) node.textContent = value; });
};
function parseCounter(value) {
  const normalized = String(value ?? "").replace(/,/g, "").trim();
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}
const updateAnalytics = () => {
  const snapshot = referenceFeed.snapshot();
  const values = { ...snapshot, category: snapshot.category || "Selected category" };
  const wins = parseCounter(snapshot.wins);
  const losses = parseCounter(snapshot.losses);
  values.settled = Number.isFinite(wins) && Number.isFinite(losses) ? String(wins + losses) : "—";
  Object.entries(values).forEach(([key,value]) => {
    const node = analyticsPage.querySelector('[data-analytics="'+key+'"]');
    if (node) node.textContent = value;
  });
};
const updateSummaryViews = () => routeBoundary.run("summary-refresh", () => { updateOverview(); updateAnalytics(); });
function renderRoute(route) {
  return routeBoundary.run(route, () => {
  if (!["overview", "predictions", "engine", "analytics"].includes(route)) throw new Error("Unknown workspace route");
  const errorPanel = main?.querySelector("[data-platform-route-error]");
  if (errorPanel) errorPanel.hidden = true;
  store.setState({ route });
  const isPredictions = route === "predictions";
  ["syncAllBtn","refreshBtn"].forEach(id => { const button = document.getElementById(id); if(button) button.hidden = !isPredictions; });
  const topbarMeta = document.querySelector(".topbar-meta");
  if(topbarMeta) topbarMeta.innerHTML = isPredictions ? 'PREDICTION CENTRE' : "ELITETIPS · PLATFORM WORKSPACE";
  overview.hidden = route !== "overview";
  enginePage.hidden = route !== "engine";
  analyticsPage.hidden = route !== "analytics";
  workbench.forEach(node => { node.hidden = route !== "predictions"; });
  const categories = sidebar?.querySelector("#categoryNav");
  if (categories) categories.hidden = route !== "predictions";
  if (categoryLabel) categoryLabel.hidden = route !== "predictions";
  nav.querySelectorAll("[data-route]").forEach(button => {
    const active = button.dataset.route === route;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-current", active ? "page" : "false");
  });
  if (route === "predictions") bus.emit("workspace:predictions");
  if (route === "overview") updateOverview();
  if (route === "analytics") updateAnalytics();
  });
}
nav.addEventListener("click", event => {
  const button = event.target.closest("[data-route]");
  if (!button) return;
  if (button.dataset.route === "engine") document.querySelector('[data-source="engine"]')?.click();
  if (button.dataset.route === "predictions") referenceFeed.activate();
  renderRoute(button.dataset.route);
});
overview.addEventListener("click", event => { const button = event.target.closest("[data-route]"); if(button) nav.querySelector('[data-route="'+button.dataset.route+'"]')?.click(); });
analyticsPage.addEventListener("click", event => { const button = event.target.closest("[data-route]"); if(button) nav.querySelector('[data-route="'+button.dataset.route+'"]')?.click(); });
enginePage.querySelector("#openEnginePredictions")?.addEventListener("click", () => { document.querySelector('[data-source="engine"]')?.click(); renderRoute("predictions"); });
enginePage.querySelector("#engineMarketRoutes").innerHTML = ENGINE_WORKSPACE.marketRouting.map(item => `<div class="engine-route-row"><span><strong>${item.market}</strong><small>${item.model}</small></span><em>${item.state}</em></div>`).join("");
document.querySelectorAll(".source-btn").forEach(button => button.addEventListener("click", () => {
  if (button.dataset.source === "engine" && store.getState().route === "overview") renderRoute("engine");
}));
const observer = new MutationObserver(updateSummaryViews);
["pickCount","fixtureCount","winsCount","lossesCount","hitRateCount","feedStatus"].forEach(id => {
  const node = document.getElementById(id); if(node) observer.observe(node,{childList:true,subtree:true,characterData:true});
});
bus.on("workspace:predictions", updateSummaryViews);
renderRoute("overview");
