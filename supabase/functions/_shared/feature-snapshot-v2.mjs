/**
 * Sanitises the V2 model-input payload before it is written to the immutable
 * engine_prediction_versions.feature_snapshot JSONB column.
 */
const optionalNumber = value => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const stringMap = value => value && typeof value === "object"
  ? Object.fromEntries(Object.entries(value).map(([key, item]) => [String(key), optionalNumber(item)]).filter(([, item]) => item !== null))
  : {};
const stringMapValues = value => value && typeof value === "object"
  ? Object.fromEntries(Object.entries(value).map(([key, item]) => [String(key), String(item ?? "")]))
  : {};

export function normalizeV2ModelInputs(value) {
  if (!value || typeof value !== "object" || value.schema !== "xkp-football-opp-adjusted-poisson-v2") return null;
  const target = value.target_fixture && typeof value.target_fixture === "object" ? value.target_fixture : {};
  const parameters = value.parameters && typeof value.parameters === "object" ? value.parameters : {};
  return {
    schema: "xkp-football-opp-adjusted-poisson-v2",
    as_of_date_exclusive: String(value.as_of_date_exclusive ?? "").slice(0, 10),
    history_source: String(value.history_source ?? "ESPN"),
    history_match_count: optionalNumber(value.history_match_count),
    history_fingerprint: String(value.history_fingerprint ?? "").slice(0, 64),
    target_fixture: {
      id: String(target.id ?? ""),
      league: String(target.league ?? ""),
      home: String(target.home ?? ""),
      away: String(target.away ?? ""),
      date: String(target.date ?? "").slice(0, 10)
    },
    mu_home: optionalNumber(value.mu_home),
    mu_away: optionalNumber(value.mu_away),
    attack: stringMap(value.attack),
    defence: stringMap(value.defence),
    appearances: stringMap(value.appearances),
    parameters: {
      half_life_days: optionalNumber(parameters.halfLifeDays),
      ridge: optionalNumber(parameters.ridge),
      iterations: optionalNumber(parameters.iterations),
      step: optionalNumber(parameters.step),
      intercept_ridge: optionalNumber(parameters.interceptRidge),
      prior_home_goals: optionalNumber(parameters.priorHomeGoals),
      prior_away_goals: optionalNumber(parameters.priorAwayGoals)
    },
    v1_model_version: String(value.v1_model_version ?? ""),
    v2_model_version: String(value.v2_model_version ?? ""),
    market_router_version: String(value.market_router_version ?? ""),
    market_routing_policy: stringMapValues(value.market_routing_policy),
    market_model_versions: stringMapValues(value.market_model_versions)
  };
}
