/**
 * Shadow-only market router for Our Engine.
 * Routes markets to the model with stronger chronological evidence.
 * Never import into the Reference Feed or production archive.
 */
export const MARKET_ROUTER_VERSION = "market-router-v1-candidate";

const ROUTING = Object.freeze({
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
  for (const [market, source] of Object.entries(ROUTING)) {
    const prediction = source === "v2" ? v2Prediction : v1Prediction;
    if (!prediction.markets[market]) return null;
    markets[market] = prediction.markets[market];
    marketModelVersions[market] = prediction.modelVersion;
  }
  return {
    modelVersion: MARKET_ROUTER_VERSION,
    markets,
    marketModelVersions,
    routingPolicy: ROUTING
  };
}
