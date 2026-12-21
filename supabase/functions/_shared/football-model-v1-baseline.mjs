/**
 * Frozen copy of the current production Our Engine football model from docs/static/app.js.
 * This module exists only as a backtest comparator. Do not import it into production.
 */
const normalizeTeam = value => String(value ?? "").replace(/&amp;/gi, "&").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
const avg = (values, fallback) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : fallback;
const weighted = (values, fallback, decay = 0.90) => {
  if (!values.length) return fallback;
  const last = values.length - 1, weights = values.map((_, i) => Math.pow(decay, last - i));
  return values.reduce((sum, value, i) => sum + value * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
};
function estimateDixonColesRho(rows, leagueHome, leagueAway) {
  if (rows.length < 80) return 0;
  const low = rows.filter(m => m.home_score <= 1 && m.away_score <= 1);
  if (low.length < 15) return 0;
  const lh = Math.max(0.2, leagueHome), la = Math.max(0.2, leagueAway);
  let best = 0, bestScore = -Infinity;
  for (let step = -30; step <= 30; step++) {
    const rho = step * 0.005;
    let score = -40 * rho * rho;
    for (const match of low) {
      const h = match.home_score, a = match.away_score;
      const tau = h === 0 && a === 0 ? 1 - lh * la * rho :
        h === 0 && a === 1 ? 1 + lh * rho :
        h === 1 && a === 0 ? 1 + la * rho :
        h === 1 && a === 1 ? 1 - rho : 1;
      if (tau <= 0) { score = -Infinity; break; }
      score += Math.log(tau);
    }
    if (score > bestScore) { bestScore = score; best = rho; }
  }
  return best;
}

export function predictFootballMarketsV1Baseline(history, home, away, options = {}) {
  const valid = (Array.isArray(history) ? history : [])
    .filter(r => Number.isFinite(Number(r.home_score)) && Number.isFinite(Number(r.away_score)) && r.home && r.away)
    .map(r => ({ ...r, home_score: Number(r.home_score), away_score: Number(r.away_score) }))
    .sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
  const leagueHome = Math.max(0.2, avg(valid.map(m => m.home_score), 1.45));
  const leagueAway = Math.max(0.2, avg(valid.map(m => m.away_score), 1.15));
  function teamRows(team, venue) {
    const name = normalizeTeam(team);
    const all = valid.filter(m => normalizeTeam(m.home) === name || normalizeTeam(m.away) === name).map(m => {
      const isHome = normalizeTeam(m.home) === name;
      return { ...m, is_home: isHome, goals_for: isHome ? m.home_score : m.away_score,
        goals_against: isHome ? m.away_score : m.home_score };
    });
    const atVenue = all.filter(m => venue === "home" ? m.is_home : !m.is_home);
    const rows = (atVenue.length >= 6 ? atVenue : all).slice(-12);
    return { rows, venue_count: atVenue.length, venue_specific: atVenue.length >= 6 };
  }
  function shrunk(rows, key, base) {
    const sample = weighted(rows.map(m => m[key]), base, 0.90), n = rows.length;
    return (sample * n + base * 5) / (n + 5);
  }
  const homeInfo = teamRows(home, "home"), awayInfo = teamRows(away, "away");
  const hr = homeInfo.rows, ar = awayInfo.rows, leagueMean = (leagueHome + leagueAway) / 2;
  const homeAttackBase = homeInfo.venue_specific ? leagueHome : leagueMean;
  const homeDefenseBase = homeInfo.venue_specific ? leagueAway : leagueMean;
  const awayAttackBase = awayInfo.venue_specific ? leagueAway : leagueMean;
  const awayDefenseBase = awayInfo.venue_specific ? leagueHome : leagueMean;
  const homeAttack = shrunk(hr, "goals_for", homeAttackBase) / homeAttackBase;
  const homeDefense = shrunk(hr, "goals_against", homeDefenseBase) / homeDefenseBase;
  const awayAttack = shrunk(ar, "goals_for", awayAttackBase) / awayAttackBase;
  const awayDefense = shrunk(ar, "goals_against", awayDefenseBase) / awayDefenseBase;
  const expectedHomeGoals = Math.max(0.05, Math.min(5, leagueHome * homeAttack * awayDefense));
  const expectedAwayGoals = Math.max(0.05, Math.min(5, leagueAway * awayAttack * homeDefense));
  function poisson(lambda) {
    lambda = Math.max(0.01, Math.min(8, lambda));
    const p = [Math.exp(-lambda)];
    for (let k = 1; k <= 10; k++) p.push(p[k - 1] * lambda / k);
    p[10] += Math.max(0, 1 - p.reduce((a, b) => a + b, 0));
    return p;
  }
  const ph = poisson(expectedHomeGoals), pa = poisson(expectedAwayGoals);
  const rho = options.dixonColes ? estimateDixonColesRho(valid, leagueHome, leagueAway) : 0;
  const grid = ph.map(h => pa.map(a => h * a));
  if (rho !== 0) {
    for (let h = 0; h <= 1; h++) for (let a = 0; a <= 1; a++) {
      const tau = h === 0 && a === 0 ? 1 - expectedHomeGoals * expectedAwayGoals * rho :
        h === 0 && a === 1 ? 1 + expectedHomeGoals * rho :
        h === 1 && a === 0 ? 1 + expectedAwayGoals * rho : 1 - rho;
      grid[h][a] *= Math.max(0.000001, tau);
    }
    const total = grid.flat().reduce((sum, p) => sum + p, 0);
    for (let h = 0; h <= 10; h++) for (let a = 0; a <= 10; a++) grid[h][a] /= total;
  }
  let homeWin = 0, draw = 0, bttsYes = 0, over25 = 0, best = { probability: 0, homeGoals: 0, awayGoals: 0 };
  for (let h = 0; h <= 10; h++) for (let a = 0; a <= 10; a++) {
    const p = grid[h][a];
    if (h > a) homeWin += p; else if (h === a) draw += p;
    if (h > 0 && a > 0) bttsYes += p;
    if (h + a >= 3) over25 += p;
    if (p > best.probability) best = { probability: p, homeGoals: h, awayGoals: a };
  }
  const awayWin = Math.max(0, 1 - homeWin - draw);
  return {
    modelVersion: "venue-aware-weighted-poisson-v1-frozen-baseline",
    trainingMatchCount: valid.length, homeSample: hr.length, awaySample: ar.length,
    expectedHomeGoals, expectedAwayGoals,
    markets: {
      "1X2": { Home: homeWin, Draw: draw, Away: awayWin },
      "Double Chance": { "1X": homeWin + draw, "X2": awayWin + draw, "12": homeWin + awayWin },
      Goals: { "Over 2.5": over25, "Under 2.5": 1 - over25 },
      BTTS: { Yes: bttsYes, No: 1 - bttsYes },
      "Correct Score": { [best.homeGoals + "-" + best.awayGoals]: best.probability }
    }
  };
}
