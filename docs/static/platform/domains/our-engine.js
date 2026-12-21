// Our Engine workspace metadata. Prediction execution remains owned by the existing engine API.
export const ENGINE_WORKSPACE = Object.freeze({
  domain: "our-engine",
  modelLine: "V1 baseline + V2 candidate",
  deployment: "candidate-only",
  productionRouting: "unchanged",
  marketRouting: Object.freeze([
    { market: "Double Chance", model: "V2 candidate", state: "shadow / candidate" },
    { market: "1X2", model: "V2 candidate", state: "shadow / candidate" },
    { market: "Goals O/U", model: "V1 baseline", state: "retained" },
    { market: "BTTS", model: "V1 baseline", state: "retained" },
    { market: "Correct Score", model: "V1 baseline", state: "retained" }
  ])
});
