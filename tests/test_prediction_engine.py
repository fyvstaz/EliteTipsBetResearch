import pytest

from prediction_engine import estimate_expected_goals, predict_match


HISTORY = [
    {"date": "2026-01-01", "home": "Alpha", "away": "Beta", "home_score": 2, "away_score": 0},
    {"date": "2026-01-02", "home": "Gamma", "away": "Alpha", "home_score": 1, "away_score": 1},
    {"date": "2026-01-03", "home": "Alpha", "away": "Delta", "home_score": 3, "away_score": 1},
    {"date": "2026-01-04", "home": "Beta", "away": "Alpha", "home_score": 0, "away_score": 2},
    {"date": "2026-01-05", "home": "Alpha", "away": "Gamma", "home_score": 1, "away_score": 0},
    {"date": "2026-01-06", "home": "Delta", "away": "Beta", "home_score": 2, "away_score": 2},
    {"date": "2026-01-07", "home": "Gamma", "away": "Beta", "home_score": 0, "away_score": 1},
    {"date": "2026-01-08", "home": "Beta", "away": "Delta", "home_score": 1, "away_score": 0},
    {"date": "2026-01-09", "home": "Alpha", "away": "Beta", "home_score": 2, "away_score": 1},
    {"date": "2026-01-10", "home": "Delta", "away": "Alpha", "home_score": 0, "away_score": 1},
]


def test_estimator_returns_bounded_expected_goals_and_samples():
    result = estimate_expected_goals(HISTORY, "Alpha", "Beta")
    assert 0.05 <= result["expected_home_goals"] <= 5.0
    assert 0.05 <= result["expected_away_goals"] <= 5.0
    assert result["home_sample"] > 0
    assert result["away_sample"] > 0
    assert "Poisson" in result["model"]


def test_prediction_has_valid_probability_markets_and_fair_odds():
    result = predict_match(HISTORY, "Alpha", "Beta")
    by_market_selection = {(m["market"], m["selection"]): m for m in result["markets"]}
    assert set(("1X2", "Double Chance", "Goals", "BTTS", "Correct Score")) <= {
        m["market"] for m in result["markets"]
    }
    for market in result["markets"]:
        assert 0 <= market["probability"] <= 1
        assert 0 <= market["confidence_percent"] <= 100
        if market["probability"] > 0:
            assert market["fair_odds"] == pytest.approx(1 / market["probability"], abs=0.002)
    assert by_market_selection[("Double Chance", "1X")]["probability"] >= by_market_selection[("1X2", "Home")]["probability"]
    assert result["top_probability_market"] == result["markets"][0]


def test_empty_history_uses_documented_league_prior_and_low_sample_quality():
    result = predict_match([], "Home FC", "Away FC")
    assert result["home_sample"] == 0
    assert result["away_sample"] == 0
    assert result["sample_quality"] == "insufficient"
    assert result["markets"]


@pytest.mark.parametrize("home,away", [("", "Away"), ("Home", ""), ("Home", "Home")])
def test_invalid_team_pair_is_rejected(home, away):
    with pytest.raises(ValueError):
        predict_match(HISTORY, home, away)


def test_invalid_lookback_is_rejected():
    with pytest.raises(ValueError):
        estimate_expected_goals(HISTORY, "Alpha", "Beta", lookback=0)
