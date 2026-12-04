from webapp import create_app


def test_web_health_and_categories():
    app = create_app()
    client = app.test_client()
    health = client.get("/health")
    assert health.status_code == 200
    assert health.get_json()["status"] == "ok"

    response = client.get("/api/categories")
    assert response.status_code == 200
    categories = response.get_json()["categories"]
    assert len(categories) == 8
    assert "Football" in categories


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


def test_refresh_reports_upstream_failure_as_502(tmp_path, monkeypatch):
    import webapp
    from database import Database

    class FailedExtractor:
        def __init__(self, *args, **kwargs):
            pass

        def extract_category(self, category, day, max_pages):
            return {
                "category": category,
                "day": day,
                "pages": 1,
                "records": 0,
                "pages_reached_end": False,
                "failed_pages": 1,
                "errors": [{"page": 0, "error": "Invalid JSON response", "http_status": 200}],
            }

    monkeypatch.setattr(webapp, "Extractor", FailedExtractor)
    monkeypatch.setattr(webapp, "get_db", lambda: Database(tmp_path / "test.sqlite"))
    client = webapp.create_app().test_client()

    response = client.post("/api/refresh", json={"category": "Football", "day": True})

    assert response.status_code == 502
    assert "not reconciled" in response.get_json()["error"]
    assert response.get_json()["result"]["failed_pages"] == 1


def test_refresh_rejects_invalid_day_value():
    client = create_app().test_client()
    response = client.post("/api/refresh", json={"category": "Football", "day": "maybe"})
    assert response.status_code == 400
    assert response.get_json()["error"] == "day must be true or false"


def test_empty_feed_reports_last_successful_sync_and_ignores_failed_attempt(tmp_path, monkeypatch):
    from database import Database
    import webapp

    db_path = tmp_path / "freshness.sqlite"
    seed = Database(db_path)
    seed.save_raw("Football", True, 0, "2026-12-03T08:00:00+00:00", 200, 15.0,
                  "success-hash", "[]", "")
    seed.save_raw("Football", True, 0, "2026-12-03T08:05:00+00:00", 0, 0.0,
                  "failure-hash", "", "Timeout: upstream")
    seed.close()
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))

    response = create_app().test_client().get("/api/predictions?category=Football&day=true")
    body = response.get_json()

    assert response.status_code == 200
    assert body["count"] == 0
    assert body["predictions"] == []
    assert body["updated_at"] == "2026-12-03T08:00:00+00:00"


def test_refresh_rejects_non_object_json_without_starting_extractor():
    client = create_app().test_client()
    for body in (None, [], ["Football"], "Football"):
        if body is None:
            response = client.post("/api/refresh", data="not-json", content_type="application/json")
        else:
            response = client.post("/api/refresh", json=body)
        assert response.status_code == 400
        assert response.get_json()["error"] == "A JSON object is required"


def test_refresh_page_limit_is_not_reported_as_success(tmp_path, monkeypatch):
    import webapp
    from database import Database

    class TruncatedExtractor:
        def __init__(self, *args, **kwargs):
            pass

        def extract_category(self, category, day, max_pages):
            return {
                "category": category, "day": day, "pages": max_pages,
                "records": 4, "pages_reached_end": False, "completed": False,
                "stale_marked": 0, "failed_pages": 0, "errors": [],
            }

    monkeypatch.setattr(webapp, "Extractor", TruncatedExtractor)
    monkeypatch.setattr(webapp, "get_db", lambda: Database(tmp_path / "truncated.sqlite"))
    response = webapp.create_app().test_client().post(
        "/api/refresh", json={"category": "Football", "day": True}
    )

    assert response.status_code == 502
    assert "not reconciled" in response.get_json()["error"]


def test_prediction_api_exposes_result_colors_and_coupon_date_fallback(tmp_path, monkeypatch):
    import webapp
    from database import Database

    db_path = tmp_path / "display-results.sqlite"
    db = Database(db_path)
    db.insert_predictions([
        {
            "category": "Football", "api_category": "Football", "api_day": False,
            "api_page": 0, "coupon_id": "c1", "match_id": "m1",
            "home": "Home Winners", "away": "Away Side", "selection": "Over 2.5",
            "status": "pending", "home_score": "2", "away_score": "1",
            "match_date": None, "coupon_date": "2026-12-02",
        },
        {
            "category": "Football", "api_category": "Football", "api_day": False,
            "api_page": 0, "coupon_id": "c2", "match_id": "m2",
            "home": "Home Losers", "away": "Away Side", "selection": "BTTS Yes",
            "status": "pending", "home_score": "1", "away_score": "0",
            "match_date": "2026-12-01", "coupon_date": "2026-12-01",
        },
        {
            "category": "Football", "api_category": "Football", "api_day": False,
            "api_page": 0, "coupon_id": "c3", "match_id": "m3",
            "home": "Not Settled", "away": "Away Side", "selection": "1X",
            "status": "pending", "home_score": None, "away_score": None,
            "match_date": "2026-11-30",
        },
    ], "2026-12-03T08:00:00+00:00")
    db.close()
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))
    from datetime import date
    monkeypatch.setattr(webapp, "_lagos_today", lambda: date(2026, 12, 3))

    response = webapp.create_app().test_client().get(
        "/api/predictions?category=Football&day=false"
    )
    rows = {row["match_id"]: row for row in response.get_json()["predictions"]}

    assert rows["m1"]["display_date"] == "2026-12-02"
    assert rows["m1"]["result_status"] == "won"
    assert rows["m1"]["result_label"] == "WON"
    assert rows["m1"]["score"] == "2 - 1"
    assert rows["m2"]["result_status"] == "lost"
    assert rows["m2"]["result_label"] == "LOST"
    assert rows["m3"]["display_date"] == "2026-11-30"
    assert rows["m3"]["result_label"] == "PENDING"


def test_home_page_exposes_three_prediction_views():
    response = create_app().test_client().get("/")
    page = response.get_data(as_text=True)

    assert response.status_code == 200
    assert 'data-view="card"' in page
    assert 'data-view="list"' in page
    assert 'data-view="detail"' in page
    assert 'aria-label="Choose prediction layout"' in page
    assert '▤ Detailed' in page

def test_frontend_uses_stable_date_and_fixture_fallbacks():
    from pathlib import Path

    source = (Path(__file__).resolve().parents[1] / "static" / "app.js").read_text(encoding="utf-8")

    assert 'r.display_date||r.match_date||r.coupon_date' in source
    assert 'r.match_id?"id:"+r.match_id' in source
    assert 'new Date(Number(dateOnly[1])' in source
    assert 'row.coupon_date,row.result_label' in source

def test_period_switch_has_accessible_selected_state():
    from pathlib import Path

    app = create_app()
    page = app.test_client().get("/").get_data(as_text=True)
    script = (Path(__file__).resolve().parents[1] / "static" / "app.js").read_text(encoding="utf-8")

    assert 'data-day="true" aria-pressed="true"' in page
    assert 'data-day="false" aria-pressed="false"' in page
    assert 'item.setAttribute("aria-pressed",String(active))' in script



def test_predictions_api_enforces_actual_today_and_previous_date_windows(tmp_path, monkeypatch):
    import webapp
    from datetime import date
    from database import Database

    db_path = tmp_path / "period-filter.sqlite"
    db = Database(db_path)
    db.insert_predictions([
        {
            "category": "Football", "api_category": "Football", "api_day": True,
            "api_page": 0, "coupon_id": "c-today", "match_id": "m-today",
            "home": "Today Home", "away": "Today Away", "selection": "Home",
            "status": "pending", "match_date": "03/12/2026", "coupon_date": "03/12/2026",
        },
        {
            "category": "Football", "api_category": "Football", "api_day": True,
            "api_page": 0, "coupon_id": "c-old-in-today", "match_id": "m-old-in-today",
            "home": "Old Home", "away": "Old Away", "selection": "Home",
            "status": "won", "match_date": "02/12/2026", "coupon_date": "02/12/2026",
        },
        {
            "category": "Football", "api_category": "Football", "api_day": False,
            "api_page": 0, "coupon_id": "c-previous", "match_id": "m-previous",
            "home": "Previous Home", "away": "Previous Away", "selection": "Home",
            "status": "lost", "match_date": "02/12/2026", "coupon_date": "02/12/2026",
        },
        {
            "category": "Football", "api_category": "Football", "api_day": False,
            "api_page": 0, "coupon_id": "c-future-in-previous", "match_id": "m-future-in-previous",
            "home": "Future Home", "away": "Future Away", "selection": "Home",
            "status": "pending", "match_date": "04/12/2026", "coupon_date": "04/12/2026",
        },
    ], "2026-12-03T08:00:00+00:00")
    db.close()
    monkeypatch.setattr(webapp, "_lagos_today", lambda: date(2026, 12, 3))
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))
    client = webapp.create_app().test_client()

    today = client.get("/api/predictions?category=Football&day=true").get_json()["predictions"]
    previous = client.get("/api/predictions?category=Football&day=false").get_json()["predictions"]

    assert [row["match_id"] for row in today] == ["m-today"]
    assert [row["match_id"] for row in previous] == ["m-previous"]
    assert today[0]["display_date"] == "03/12/2026"
    assert previous[0]["result_label"] == "LOST"


def test_frontend_shows_won_lost_counters_and_status_badges():
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    page = (root / "templates" / "index.html").read_text(encoding="utf-8")
    script = (root / "static" / "app.js").read_text(encoding="utf-8")
    css = (root / "static" / "styles.css").read_text(encoding="utf-8")

    assert 'id="winsCount"' in page
    assert 'id="lossesCount"' in page
    assert 'row.result_status==="won"' in script
    assert 'row.result_status==="lost"' in script
    assert 'outcome-' in script and 'row.result_status||"unresolved"' in script
    assert '.outcome-won{color:#42e0a5' in css
    assert '.outcome-lost{color:#ff7885' in css


def test_our_engine_generates_predictions_from_pending_fixture_placeholders(tmp_path, monkeypatch):
    import webapp
    from datetime import date
    from database import Database

    db_path = tmp_path / "our-engine.sqlite"
    db = Database(db_path)
    pending_marker = "https://bettingtips-api.azurewebsites.net/Media/MatchStatus/dca7ade1-99e5-4ac4-8e74-f4cffe2b387b.png"
    completed_marker = "https://bettingtips-api.azurewebsites.net/Media/MatchStatus/e3190eb4-3e86-4e9f-aac4-1c5825076a24.png"
    db.insert_predictions([
        {
            "category": "Football", "api_category": "Low Risk Tips", "api_day": False,
            "api_page": 0, "coupon_id": "hist-home", "match_id": "hist-home-1",
            "home": "Alpha Home", "away": "Opponent One", "league": "Turkey League",
            "home_score": "2", "away_score": "1", "status": completed_marker,
            "match_date": "2026-11-20",
        },
        {
            "category": "Football", "api_category": "Low Risk Tips", "api_day": False,
            "api_page": 0, "coupon_id": "hist-away", "match_id": "hist-away-1",
            "home": "Opponent Two", "away": "Beta Away", "league": "Turkey League",
            "home_score": "0", "away_score": "1", "status": completed_marker,
            "match_date": "2026-11-21",
        },
        {
            "category": "Football", "api_category": "Low Risk Tips", "api_day": True,
            "api_page": 0, "coupon_id": "tomorrow-coupon", "match_id": "future-target",
            "home": "Alpha Home", "away": "Beta Away", "league": "Turkey League",
            "home_score": "0", "away_score": "0", "status": pending_marker,
            "match_date": "2026-12-04", "coupon_date": "05.12.2026",
            "match_time": "20:00", "selection": "Home", "odds": "1.80",
        },
    ], "2026-12-04T12:00:00+00:00")
    db.close()
    monkeypatch.setattr(webapp, "_lagos_today", lambda: date(2026, 12, 4))
    monkeypatch.setattr(webapp, "get_db", lambda: Database(db_path))

    response = webapp.create_app().test_client().get(
        "/api/our-predictions?category=Low%20Risk%20Tips&day=true"
    )
    body = response.get_json()

    assert response.status_code == 200
    assert body["count"] == 1
    prediction = body["predictions"][0]
    assert prediction["match_id"] == "future-target"
    assert prediction["status"] == "MODEL_ESTIMATE"
    assert prediction["home_sample"] >= 1
    assert prediction["away_sample"] >= 1
    assert prediction["model_selection"]


def test_refresh_button_remains_available_and_relabels_for_our_engine():
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    page = (root / "templates" / "index.html").read_text(encoding="utf-8")
    script = (root / "static" / "app.js").read_text(encoding="utf-8")

    assert 'id="refreshBtn"' in page
    assert 'function refreshButtonText(){return state.source==="engine"?"Refresh engine":"Refresh feed"}' in script
    assert '$("refreshBtn").hidden=false' in script
    assert 'source==="engine"?"Our Engine recalculated from Supabase-refreshed fixtures' in script


def test_engine_source_auto_refreshes_empty_current_slate():
    from pathlib import Path

    script = (Path(__file__).resolve().parents[1] / "static" / "app.js").read_text(encoding="utf-8")

    assert 'if(!state.rows.length&&autoRefresh&&state.day){await refreshFeed(false)}' in script
    assert 'state.source==="engine"?"No eligible upcoming fixtures or completed-score history' in script
