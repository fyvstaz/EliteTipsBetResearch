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
