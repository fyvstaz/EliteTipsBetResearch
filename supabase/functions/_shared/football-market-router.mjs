/**
 * Shadow-only market router for Our Engine.
 * Routes markets to the model with stronger chronological evidence.
 * Never import into the Reference Feed or production archive.
 */
export const MARKET_ROUTER_VERSION = "market-router-v1-candidate";

const DEFAULT_ROUTING = Object.freeze({
  "1X2": "v2",
  "Double Chance": "v2",
  Goals: "v1",
  BTTS: "v1",
  "Correct Score": "v1"
});

export function routeFootballMarkets(v1Prediction, v2Prediction, options = {}) {
  if (!v1Prediction?.markets || !v2Prediction?.markets) return null;
  const markets = {};
  const marketModelVersions = {};
  const selectedRouting = {};
  const league = String(options.league ?? "");
  const policy = options.routingPolicy ?? {};
  for (const [market, defaultSource] of Object.entries(DEFAULT_ROUTING)) {
    const configured = policy[league]?.[market] ?? policy.default?.[market];
    const source = configured === "v2" || configured === "v1" ? configured : defaultSource;
    const prediction = source === "v2" ? v2Prediction : v1Prediction;
    if (!prediction.markets[market]) return null;
    markets[market] = prediction.markets[market];
    marketModelVersions[market] = prediction.modelVersion;
    selectedRouting[market] = source;
  }
  return {
    modelVersion: MARKET_ROUTER_VERSION,
    markets,
    marketModelVersions,
    routingPolicy: selectedRouting
  };
}
