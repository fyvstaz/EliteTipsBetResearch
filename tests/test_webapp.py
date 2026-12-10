import json
from pathlib import Path

from webapp import create_app
import webapp
from database import Database
from main import load_config as load_cli_config
from urllib.parse import urlencode


ROOT = Path(__file__).resolve().parents[1]


def test_web_health_and_categories():
    app = create_app()
    client = app.test_client()
    health = client.get("/health")
    assert health.status_code == 200
    assert health.get_json()["status"] == "ok"

    response = client.get("/api/categories")
    assert response.status_code == 200
    categories = response.get_json()["categories"]
    assert len(categories) == 18
    assert "Football" in categories
    assert "Combo Tips" in categories
    assert "Daily 50+Odds VIP" in categories


def test_all_verified_category_names_have_stable_source_ids():
    config = json.loads((ROOT / "config.example.json").read_text(encoding="utf-8"))
    expected_ids = {
        "Football VIP": "875",
        "Daily 10+ Odds": "661",
        "Low Risk Tips": "657",
        "Basketball Tips": "655",
        "Tennis Tips": "662",
        "Big Risk Big Money": "656",
        "Correct Score VIP": "652",
        "Football": "658",
        "Combo Tips": "872",
        "Over-Under": "660",
        "Popular Bets": "659",
        "Single Game": "871",
        "Elite VIP": "647",
        "Special VIP": "648",
        "Fixed VIP": "874",
        "HT-FT VIP": "653",
        "Daily 50+Odds VIP": "654",
        "All Sports VIP": "649",
    }

    assert config["category_ids"] == expected_ids
    assert set(config["categories"]) == set(expected_ids)
    assert set(config["category_source_names"]) == set(expected_ids)
    assert config["category_source_names"]["Football"] == "Just Football"


def test_runtime_config_merges_new_verified_categories_without_losing_custom_settings(
    tmp_path, monkeypatch
):
    config_path = tmp_path / "config.json"
    config_path.write_text(
        '{"categories":["Custom Category","Football"],"custom_setting":"kept"}',
        encoding="utf-8",
    )
    monkeypatch.setattr(webapp, "CONFIG_PATH", config_path)

    config = webapp.load_config()

    assert config["categories"][:2] == ["Custom Category", "Football"]
    assert "All Sports VIP" in config["categories"]
    assert config["category_ids"]["Combo Tips"] == "872"
    assert config["category_source_names"]["Football"] == "Just Football"
    assert config["custom_setting"] == "kept"
    assert load_cli_config(config_path)["categories"] == config["categories"]


def test_navigation_renders_every_verified_category():
    client = create_app().test_client()

    response = client.get("/")
    page = response.get_data(as_text=True)
    categories = client.get("/api/categories").get_json()["categories"]
    styles = (ROOT / "static" / "styles.css").read_text(encoding="utf-8")

    assert response.status_code == 200
    assert len(categories) == 18
    for category in categories:
        assert f'data-category="{category}"' in page
    assert ".category-nav{flex:1;min-height:0;overflow-y:auto}" in styles
    assert "@media(max-width:700px){.category-nav{overflow-y:hidden}}" in styles


def test_invalid_category_is_rejected_without_upstream_request():
    app = create_app()
    client = app.test_client()
    response = client.get("/api/predictions?category=not-a-category")
    assert response.status_code == 400


def test_invalid_day_is_rejected():
    app = create_app()
    client = app.test_client()
    response = client.get("/api/predictions?category=Football&day=maybe")
    assert response.status_code == 400


def test_invalid_refresh_day_is_rejected():
    app = create_app()
    response = app.test_client().post(
        "/api/refresh", json={"category": "Football", "day": "sometimes"}
    )
    assert response.status_code == 400


def test_concurrent_refresh_is_rejected(monkeypatch):
    monkeypatch.setattr(webapp, "get_db", lambda: None)
    assert webapp.REFRESH_LOCK.acquire(blocking=False)
    try:
        response = create_app().test_client().post(
            "/api/refresh", json={"category": "Football", "day": True}
        )
    finally:
        webapp.REFRESH_LOCK.release()

    assert response.status_code == 409


def test_predictions_separate_current_and_historical_records(tmp_path, monkeypatch):
    db_path = tmp_path / "research.sqlite"
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))
    categories = create_app().test_client().get("/api/categories").get_json()["categories"]
    db = Database(db_path)
    for category in categories:
        for day, suffix in ((True, "current"), (False, "historical")):
            db.insert_predictions([{
                "api_category": category,
                "api_day": day,
                "api_page": 0,
                "coupon_id": "1",
                "match_id": f"{category}-{suffix}",
                "home": f"{category} {suffix}",
                "original": {},
            }], "2026-01-01T00:00:00Z")
    db.close()

    client = create_app().test_client()
    for category in categories:
        current_query = urlencode({"category": category, "day": "true"})
        history_query = urlencode({"category": category, "day": "false"})
        current_response = client.get(f"/api/predictions?{current_query}")
        current = current_response.get_json()
        historical = client.get(f"/api/predictions?{history_query}").get_json()
        assert [row["home"] for row in current["predictions"]] == [f"{category} current"]
        assert [row["home"] for row in historical["predictions"]] == [f"{category} historical"]
        assert current.get("count") == 1
        assert current_response.headers["Cache-Control"] == "no-store"


def test_successful_refresh_returns_updated_predictions(tmp_path, monkeypatch):
    db_path = tmp_path / "research.sqlite"
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))
    db = Database(db_path)
    db.insert_predictions([{
        "api_category": "Football",
        "api_day": True,
        "api_page": 0,
        "coupon_id": "1",
        "match_id": "2",
        "home": "Old Home",
        "odds": "1.50",
        "original": {"version": "old"},
    }], "2026-01-01T00:00:00Z")
    db.close()

    class SuccessfulRefresh:
        def __init__(self, config, db, raw_dir, log_dir):
            self.db = db

        def extract_category(self, category, day, max_pages):
            self.db.insert_predictions([{
                "api_category": category,
                "api_day": day,
                "api_page": 0,
                "coupon_id": "1",
                "match_id": "2",
                "home": "Updated Home",
                "odds": "2.25",
                "original": {"version": "new"},
            }], "2026-01-02T00:00:00Z")
            return {"category": category, "day": day, "pages": 1, "records": 1}

    monkeypatch.setattr(webapp, "Extractor", SuccessfulRefresh)
    client = create_app().test_client()
    refreshed = client.post("/api/refresh", json={"category": "Football", "day": True})
    displayed = client.get("/api/predictions?category=Football&day=true").get_json()

    assert refreshed.status_code == 200
    assert displayed["count"] == 1
    assert displayed["predictions"][0]["home"] == "Updated Home"
    assert displayed["predictions"][0]["odds"] == "2.25"


def test_failed_refresh_is_returned_as_an_error(tmp_path, monkeypatch):
    db_path = tmp_path / "research.sqlite"
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))

    class FailedRefresh:
        def __init__(self, config, db, raw_dir, log_dir):
            pass

        def extract_category(self, category, day, max_pages):
            return {
                "category": category,
                "day": day,
                "pages": 1,
                "records": 0,
                "pages_reached_end": False,
                "success": False,
                "error": "The upstream API timed out.",
            }

    monkeypatch.setattr(webapp, "Extractor", FailedRefresh)
    response = create_app().test_client().post(
        "/api/refresh", json={"category": "Football", "day": True}
    )

    assert response.status_code == 502
    assert "timed out" in response.get_json()["error"]


def test_last_successful_refresh_time_is_available_for_empty_feed(tmp_path, monkeypatch):
    db_path = tmp_path / "research.sqlite"
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))
    db = Database(db_path)
    db.save_raw("Football", True, 0, "2026-01-01T00:00:00Z", 200, 1, "ok",
                '{"HasError":false,"CategoryList":[]}')
    db.save_raw("Football", True, 0, "2026-01-02T00:00:00Z", 0, 1, "failed", "",
                "Upstream timeout")
    db.close()

    response = create_app().test_client().get(
        "/api/predictions?category=Football&day=true"
    )
    data = response.get_json()

    assert data["count"] == 0
    assert data["updated_at"] == "2026-01-01T00:00:00Z"
