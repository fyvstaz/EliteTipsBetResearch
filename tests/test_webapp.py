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
