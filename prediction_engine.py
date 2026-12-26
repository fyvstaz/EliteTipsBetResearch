"""Independent football prediction baseline (Poisson goals model).

This module does not consume Elite Tips picks. It derives probabilities from
historical fixture scores supplied by the caller. It is a transparent baseline,
not a claim to reproduce Elite's proprietary algorithm or validated performance.
"""
from __future__ import annotations

from collections import defaultdict
from math import exp, factorial, sqrt
from typing import Any, Iterable


def _number(value: Any) -> float | None:
    try:
        n = float(value)
        return n if n >= 0 else None
    except (TypeError, ValueError):
        return None


def _poisson(lam: float, max_goals: int = 10) -> list[float]:
    lam = max(0.01, min(float(lam), 8.0))
    probs = [exp(-lam)]
    for k in range(1, max_goals + 1):
        probs.append(probs[-1] * lam / k)
    # Tail beyond max_goals is folded into the last bucket for a normalized grid.
    probs[-1] += max(0.0, 1.0 - sum(probs))
    return probs


def _mean(values: list[float], default: float) -> float:
    return sum(values) / len(values) if values else default


def _weighted_mean(values: list[float], default: float, decay: float = 0.90) -> float:
    if not values:
        return default
    weights = [decay ** i for i in range(len(values))]
    return sum(v * w for v, w in zip(values, weights)) / sum(weights)


def estimate_expected_goals(
    historical_matches: Iterable[dict[str, Any]],
    home_team: str,
    away_team: str,
    *,
    lookback: int = 12,
    decay: float = 0.90,
    shrinkage_matches: float = 5.0,
) -> dict[str, Any]:
    """Estimate expected goals using home/away split form and opponent defense.

    Historical rows require home, away, home_score, away_score. Optional date
    strings are sorted lexically (ISO-8601 recommended) before selecting the
    latest observations. Future/current fixtures and invalid score rows should
    be excluded by the caller.
    """
    if not home_team.strip() or not away_team.strip():
        raise ValueError("Team names must be non-empty")
    if home_team.casefold() == away_team.casefold():
        raise ValueError("Home and away teams must be different")
    if lookback < 1 or shrinkage_matches < 0:
        raise ValueError("lookback must be positive and shrinkage_matches non-negative")

    matches = []
    for row in historical_matches:
        hs, aw = _number(row.get("home_score")), _number(row.get("away_score"))
        home, away = row.get("home"), row.get("away")
        if hs is None or aw is None or not home or not away:
            continue
        matches.append({**row, "home_score": hs, "away_score": aw,
                        "home": str(home), "away": str(away)})
    matches.sort(key=lambda row: str(row.get("date") or row.get("match_date") or ""))

    league_home = _mean([m["home_score"] for m in matches], 1.45)
    league_away = _mean([m["away_score"] for m in matches], 1.15)
    league_home = max(0.2, league_home)
    league_away = max(0.2, league_away)

    def team_rows(team: str, venue: str) -> list[dict[str, Any]]:
        rows = [m for m in matches if (
            (m["home"].casefold() == team.casefold() if venue == "home"
             else m["away"].casefold() == team.casefold())
        )]
        return rows[-lookback:]

    home_rows = team_rows(home_team, "home")
    away_rows = team_rows(away_team, "away")

    # Empirical rates are shrunk towards league rates to limit tiny-sample extremes.
    def shrunk(rows: list[dict[str, Any]], key: str, base: float) -> float:
        sample = _weighted_mean([m[key] for m in rows], base, decay)
        n = len(rows)
        return (sample * n + base * shrinkage_matches) / (n + shrinkage_matches)

    home_attack = shrunk(home_rows, "home_score", league_home) / league_home
    home_defense = shrunk(home_rows, "away_score", league_away) / league_away
    away_attack = shrunk(away_rows, "away_score", league_away) / league_away
    away_defense = shrunk(away_rows, "home_score", league_home) / league_home

    expected_home = league_home * home_attack * away_defense
    expected_away = league_away * away_attack * home_defense
    return {
        "home_team": home_team,
        "away_team": away_team,
        "expected_home_goals": round(max(0.05, min(expected_home, 5.0)), 4),
        "expected_away_goals": round(max(0.05, min(expected_away, 5.0)), 4),
        "home_sample": len(home_rows),
        "away_sample": len(away_rows),
        "league_home_goal_mean": round(league_home, 4),
        "league_away_goal_mean": round(league_away, 4),
        "model": "venue-split weighted Poisson with league shrinkage",
    }


def predict_match(
    historical_matches: Iterable[dict[str, Any]],
    home_team: str,
    away_team: str,
    *,
    lookback: int = 12,
    decay: float = 0.90,
    shrinkage_matches: float = 5.0,
    max_goals: int = 10,
) -> dict[str, Any]:
    """Return independently computed outcome and market probabilities."""
    estimates = estimate_expected_goals(
        historical_matches, home_team, away_team, lookback=lookback,
        decay=decay, shrinkage_matches=shrinkage_matches,
    )
    ph = _poisson(estimates["expected_home_goals"], max_goals)
    pa = _poisson(estimates["expected_away_goals"], max_goals)
    grid = [[ph[h] * pa[a] for a in range(max_goals + 1)]
            for h in range(max_goals + 1)]

    home_win = sum(grid[h][a] for h in range(max_goals + 1)
                   for a in range(max_goals + 1) if h > a)
    draw = sum(grid[h][a] for h in range(max_goals + 1)
               for a in range(max_goals + 1) if h == a)
    away_win = max(0.0, 1.0 - home_win - draw)
    btts_yes = sum(grid[h][a] for h in range(1, max_goals + 1)
                   for a in range(1, max_goals + 1))
    total_over_25 = sum(grid[h][a] for h in range(max_goals + 1)
                        for a in range(max_goals + 1) if h + a >= 3)
    score = max(((grid[h][a], h, a) for h in range(max_goals + 1)
                 for a in range(max_goals + 1)), key=lambda item: item[0])

    markets = [
        {"market": "1X2", "selection": "Home", "probability": home_win},
        {"market": "1X2", "selection": "Draw", "probability": draw},
        {"market": "1X2", "selection": "Away", "probability": away_win},
        {"market": "Double Chance", "selection": "1X", "probability": home_win + draw},
        {"market": "Double Chance", "selection": "X2", "probability": away_win + draw},
        {"market": "Double Chance", "selection": "12", "probability": home_win + away_win},
        {"market": "Goals", "selection": "Over 2.5", "probability": total_over_25},
        {"market": "Goals", "selection": "Under 2.5", "probability": 1.0 - total_over_25},
        {"market": "BTTS", "selection": "Yes", "probability": btts_yes},
        {"market": "BTTS", "selection": "No", "probability": 1.0 - btts_yes},
        {"market": "Correct Score", "selection": f"{score[1]}-{score[2]}",
         "probability": score[0]},
    ]
    for item in markets:
        item["probability"] = round(max(0.0, min(1.0, item["probability"])), 6)
        item["fair_odds"] = round(1.0 / item["probability"], 3) if item["probability"] > 0 else None
        item["confidence_percent"] = round(item["probability"] * 100, 2)
    markets.sort(key=lambda item: item["probability"], reverse=True)

    sample_count = min(estimates["home_sample"], estimates["away_sample"])
    sample_quality = "insufficient" if sample_count < 3 else ("limited" if sample_count < 6 else "usable")
    return {
        **estimates,
        "sample_quality": sample_quality,
        "markets": markets,
        "top_probability_market": markets[0],
        "warning": "Model probabilities are estimates, not guarantees; validate by time-ordered backtesting before use.",
    }
