import requests
from pathlib import Path
from unittest.mock import Mock

from database import Database
from extractor import Extractor


def test_malformed_json_is_a_recorded_refresh_failure(tmp_path):
    db = Database(tmp_path / "research.sqlite")
    extractor = Extractor(
        {"base_url": "https://example.invalid", "app_id": "test", "max_retries": 1},
        db,
        tmp_path / "raw",
        tmp_path / "logs",
    )
    response = Mock()
    response.status_code = 200
    response.text = "<html>not json</html>"
    response.raise_for_status.return_value = None
    response.json.side_effect = requests.JSONDecodeError("invalid json", response.text, 0)
    extractor.session.get = Mock(return_value=response)

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["failed_pages"] == 1
    assert result["records"] == 0
    assert result["pages_reached_end"] is False
    raw = db.rows("raw_responses")[0]
    assert raw["http_status"] == 200
    assert raw["json_text"] == response.text
    assert "Invalid JSON response" in raw["error"]
    db.close()


def test_transport_failure_is_not_reported_as_clean_end(tmp_path):
    db = Database(tmp_path / "research.sqlite")
    extractor = Extractor(
        {"base_url": "https://example.invalid", "app_id": "test", "max_retries": 1},
        db,
        tmp_path / "raw",
        tmp_path / "logs",
    )
    extractor.session.get = Mock(side_effect=requests.Timeout("upstream timed out"))

    result = extractor.extract_category("Football", False, max_pages=1)

    assert result["failed_pages"] == 1
    assert "Timeout" in result["errors"][0]["error"]
    assert result["pages_reached_end"] is False
    db.close()


def test_valid_json_with_unknown_schema_is_failed_and_captured_once(tmp_path):
    db = Database(tmp_path / "research.sqlite")
    extractor = Extractor(
        {"base_url": "https://example.invalid", "app_id": "test", "max_retries": 1},
        db,
        tmp_path / "raw",
        tmp_path / "logs",
    )
    response = Mock()
    response.status_code = 200
    response.text = '{"unexpected":"schema"}'
    response.raise_for_status.return_value = None
    response.json.return_value = {"unexpected": "schema"}
    extractor.session.get = Mock(return_value=response)

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["failed_pages"] == 1
    assert result["pages_reached_end"] is False
    assert "Unsupported API JSON shape" in result["errors"][0]["error"]
    history = db.rows("raw_response_history")
    assert len(history) == 1
    assert "Unsupported API JSON shape" in history[0]["error"]
    assert len(db.rows("raw_responses")) == 1
    db.close()


def _valid_page(home="Current A"):
    return [{
        "Coupons": [{
            "Id": "coupon-current",
            "Matches": [{
                "Id": "match-current", "Home": home, "Visitor": "Current B",
                "Bet": "Over 2.5", "Rate": "1.90",
            }],
        }],
    }]


def _page_result(payload):
    import json
    return {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1.0,
        "error": "",
        "json_received": True,
    }


def test_completed_refresh_soft_marks_missing_predictions_stale(tmp_path, monkeypatch):
    db = Database(tmp_path / "complete-reconcile.sqlite")
    old = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": "old-coupon", "match_id": "old-match",
        "home": "Old A", "away": "Old B", "selection": "Over 1.5",
    }
    db.insert_predictions([old], "2026-12-01T08:00:00+00:00")
    extractor = Extractor(
        {"base_url": "https://example.invalid", "app_id": "test", "request_interval": 0},
        db, tmp_path / "raw", tmp_path / "logs",
    )
    pages = [_page_result(_valid_page()), _page_result([])]
    monkeypatch.setattr(extractor, "fetch_page", lambda *args: pages.pop(0))

    result = extractor.extract_category("Football", True, max_pages=5)

    rows = db.rows("predictions")
    old_row = next(row for row in rows if row["coupon_id"] == "old-coupon")
    current_row = next(row for row in rows if row["coupon_id"] == "coupon-current")
    assert result["completed"] is True
    assert result["stale_marked"] == 1
    assert old_row["is_stale"] == 1
    assert current_row["is_stale"] == 0
    db.close()


def test_page_limit_does_not_reconcile_unseen_predictions(tmp_path, monkeypatch):
    db = Database(tmp_path / "truncated-reconcile.sqlite")
    old = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": "old-coupon", "match_id": "old-match",
        "home": "Old A", "away": "Old B", "selection": "Over 1.5",
    }
    db.insert_predictions([old], "2026-12-01T08:00:00+00:00")
    extractor = Extractor(
        {"base_url": "https://example.invalid", "app_id": "test", "request_interval": 0},
        db, tmp_path / "raw", tmp_path / "logs",
    )
    monkeypatch.setattr(extractor, "fetch_page", lambda *args: _page_result(_valid_page()))

    result = extractor.extract_category("Football", True, max_pages=1)

    old_row = next(row for row in db.rows("predictions") if row["coupon_id"] == "old-coupon")
    assert result["pages_reached_end"] is False
    assert result["completed"] is False
    assert result["stale_marked"] == 0
    assert old_row["is_stale"] == 0
    db.close()


def test_json_null_is_malformed_not_a_successful_empty_feed(tmp_path, monkeypatch):
    db = Database(tmp_path / "null-payload.sqlite")
    extractor = Extractor(
        {"base_url": "https://example.invalid", "app_id": "test"},
        db, tmp_path / "raw", tmp_path / "logs",
    )
    monkeypatch.setattr(extractor, "fetch_page", lambda *args: _page_result(None))

    result = extractor.extract_category("Football", True, max_pages=2)

    assert result["completed"] is False
    assert result["failed_pages"] == 1
    assert result["stale_marked"] == 0
    db.close()
