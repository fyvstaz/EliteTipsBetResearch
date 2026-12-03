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
