from database import Database
import webapp


def _record(category, day, match_id, home, away, date, home_score=None, away_score=None, league="Test League"):
    return {
        "category": category, "api_category": category, "api_day": day, "api_page": 0,
        "coupon_id": f"coupon-{match_id}", "match_id": match_id,
        "home": home, "away": away, "league": league,
        "match_date": date, "coupon_date": date, "match_time": "15:00",
        "selection": "Home", "odds": "1.5", "status": "finished",
        "home_score": home_score, "away_score": away_score,
    }


def test_our_engine_uses_only_pre_fixture_scores(tmp_path, monkeypatch):
    db_path = tmp_path / "engine.sqlite"
    db = Database(db_path)
    db.insert_predictions([
        # Eligible venue split samples before the target fixture.
        _record("Football", False, "h-before", "Alpha", "Gamma", "09/12/2026", "2", "0"),
        _record("Football", False, "a-before", "Delta", "Beta", "09/12/2026", "0", "1"),
        # Pre-fixture scores in a different league must not contaminate the rates.
        _record("Football", False, "h-other-league", "Alpha", "Delta", "08/12/2026", "5", "0", league="Other League"),
        _record("Football", False, "a-other-league", "Delta", "Beta", "08/12/2026", "0", "4", league="Other League"),
        # Future-dated scores must not leak into the model sample.
        _record("Football", False, "h-after", "Alpha", "Delta", "11/12/2026", "4", "0"),
        _record("Football", False, "a-after", "Gamma", "Beta", "11/12/2026", "0", "3"),
        {
            **_record("Football", True, "target", "Alpha", "Beta", "10/12/2026"),
            "status": "https://bettingtips-api.azurewebsites.net/Media/MatchStatus/dca7ade1-99e5-4ac4-8e74-f4cffe2b387b.png",
        },
    ], "2026-12-03T08:00:00+00:00")
    db.close()
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))
    from datetime import date
    monkeypatch.setattr(webapp, "_lagos_today", lambda: date(2026, 12, 10))

    response = webapp.create_app().test_client().get(
        "/api/our-predictions?category=Football&day=true"
    )
    body = response.get_json()

    assert response.status_code == 200
    assert body["source"] == "Our Engine"
    assert body["count"] == 1
    prediction = body["predictions"][0]
    assert prediction["home"] == "Alpha"
    assert prediction["away"] == "Beta"
    assert prediction["home_sample"] == 1
    assert prediction["away_sample"] == 1
    assert 0 <= prediction["probability"] <= 1
    assert prediction["result_label"].startswith("MODEL · ")
    assert prediction["result_status"] == "pending"
    assert "Experimental independent model" in body["notice"]


def test_our_engine_does_not_create_retroactive_model_archive():
    response = webapp.create_app().test_client().get(
        "/api/our-predictions?category=Football&day=false"
    )
    body = response.get_json()

    assert response.status_code == 200
    assert body["predictions"] == []
    assert "no retroactive picks" in body["notice"]


def test_our_engine_rejects_invalid_category_and_period():
    client = webapp.create_app().test_client()
    assert client.get("/api/our-predictions?category=unknown").status_code == 400
    assert client.get("/api/our-predictions?category=Football&day=maybe").status_code == 400


def test_home_page_exposes_separate_prediction_sources():
    page = webapp.create_app().test_client().get("/").get_data(as_text=True)
    script = __import__("pathlib").Path(__file__).resolve().parents[1] / "static" / "app.js"
    js = script.read_text(encoding="utf-8")

    assert 'data-source="elite"' in page
    assert 'data-source="engine"' in page
    assert 'aria-label="Prediction source"' in page
    assert 'SUPABASE_URL+"/rest/v1/elite_tips_public_predictions?' in js
    assert 'SUPABASE_URL+"/functions/v1/elite-tips-feed-refresh"' in js
    assert 'state.source==="elite"' in js


def test_engine_card_and_detail_views_disclose_model_metrics():
    from pathlib import Path

    js = (Path(__file__).resolve().parents[1] / "static" / "app.js").read_text(encoding="utf-8")
    assert "Experimental · sample " in js
    assert "FAIR ODDS" in js
    assert "EXPECTED GOALS (xG)" in js
    assert "MODEL OUTPUT · EXPERIMENTAL" in js
