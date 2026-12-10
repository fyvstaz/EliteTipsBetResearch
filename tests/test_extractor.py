import json
import base64
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.padding import PKCS7

from database import Database
from decryptor import AES_KEY_UUID
from extractor import Extractor


def encrypt(value):
    key = AES_KEY_UUID.encode("utf-8")[:16]
    padder = PKCS7(128).padder()
    padded = padder.update(value.encode("utf-8")) + padder.finalize()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(key)).encryptor()
    encrypted = encryptor.update(padded) + encryptor.finalize()
    return base64.b64encode(encrypted).decode("ascii")


def category_page(coupons=None, has_next_page=False, category_id="658",
                  category_name="Just Football"):
    return {
        "HasError": False,
        "CategoryList": [{
            "Id": encrypt(category_id),
            "Name": encrypt(category_name),
            "HasNextPage": has_next_page,
            "CouponList": [] if coupons is None else coupons,
        }],
    }


def make_extractor(tmp_path):
    config = {
        "base_url": "https://example.invalid",
        "app_id": "test",
        "max_retries": 1,
        "request_interval": 0,
        "category_ids": {"Football": "658", "Popular Bets": "659"},
        "category_source_names": {
            "Football": "Just Football",
            "Popular Bets": "Popular Bets",
        },
    }
    db = Database(tmp_path / "research.sqlite")
    extractor = Extractor(config, db, tmp_path / "raw", tmp_path / "logs")
    return extractor, db


def test_extractor_stops_when_api_says_no_next_page(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = category_page([{
        "Id": 1,
        "Name": "Coupon",
        "MatchList": [{"PublicRow": 123, "Home": "Home", "Visitor": "Away"}],
    }])
    requests_seen = []

    def fetch_page(category, day, page):
        requests_seen.append(page)
        return {
            "payload": payload,
            "text": json.dumps(payload),
            "status": 200,
            "elapsed": 1,
            "error": "",
        }

    monkeypatch.setattr(extractor, "fetch_page", fetch_page)
    result = extractor.extract_category("Football", True, max_pages=5)

    assert result["success"] is True
    assert result["pages_reached_end"] is True
    assert result["pages"] == 1
    assert result["records"] == 1
    assert requests_seen == [0]
    assert len(db.rows("predictions")) == 1
    assert db.rows("predictions")[0]["api_category_id"] == "658"
    assert db.rows("predictions")[0]["category"] == "Just Football"
    db.close()


def test_extractor_stops_on_a_repeated_page_without_duplicate_rows(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = category_page([{
        "Id": 1,
        "Name": "Coupon",
        "MatchList": [{"PublicRow": 123, "Home": "Home", "Visitor": "Away"}],
    }], has_next_page=True)
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=5)

    assert result["pages"] == 2
    assert result["pages_reached_end"] is True
    assert len(db.rows("predictions")) == 1
    db.close()


def test_extractor_continues_after_empty_page_when_api_has_more_pages(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    pages = [
        category_page([], has_next_page=True),
        category_page([{
            "Id": 1,
            "Name": "Coupon",
            "MatchList": [{"PublicRow": 123, "Home": "Home", "Visitor": "Away"}],
        }], has_next_page=False),
    ]
    requests_seen = []

    def fetch_page(category, day, page):
        requests_seen.append(page)
        payload = pages[page]
        return {
            "payload": payload,
            "text": json.dumps(payload),
            "status": 200,
            "elapsed": 1,
            "error": "",
        }

    monkeypatch.setattr(extractor, "fetch_page", fetch_page)
    result = extractor.extract_category("Football", True, max_pages=5)

    assert result["success"] is True
    assert result["pages"] == 2
    assert result["records"] == 1
    assert requests_seen == [0, 1]
    assert len(db.rows("predictions")) == 1
    db.close()


def test_category_id_and_name_mismatch_is_isolated_without_inserting_records(
    tmp_path, monkeypatch
):
    extractor, db = make_extractor(tmp_path)
    db.insert_predictions([{
        "api_category": "Football",
        "api_category_id": "658",
        "api_day": False,
        "api_page": 0,
        "coupon_id": "historical-coupon",
        "match_id": "historical-match",
        "home": "Historical Home",
        "original": {"archived": True},
    }], "2026-01-01T00:00:00Z")
    payload = category_page([{
        "Id": 1,
        "Name": "Coupon",
        "MatchList": [{"PublicRow": 123, "Home": "Home", "Visitor": "Away"}],
    }], category_id="872", category_name="Combo Tips")
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["success"] is False
    assert "category ID did not match" in result["error"]
    rows = db.rows("predictions")
    assert len(rows) == 1
    assert rows[0]["match_id"] == "historical-match"
    assert db.rows("raw_responses")[0]["error"] == result["error"]
    db.close()


def test_category_name_mismatch_is_rejected_when_id_matches(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = category_page([], category_name="Combo Tips")
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["success"] is False
    assert "category name did not match" in result["error"]
    assert db.rows("predictions") == []
    db.close()


def test_category_identity_parser_decrypts_stable_id_and_source_name():
    from parser import parse_payload

    payload = category_page([{
        "Id": 1,
        "Name": "Coupon",
        "MatchList": [{"PublicRow": 123, "Home": "Home", "Visitor": "Away"}],
    }])
    record = parse_payload(payload, "Football", 0, True, "raw.json")[0]

    assert record["api_category_id"] == "658"
    assert record["category"] == "Just Football"


def test_failed_fetch_is_not_reported_as_empty_success(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": None,
        "text": "",
        "status": 0,
        "elapsed": 1,
        "error": "The upstream request failed (Timeout).",
    })

    result = extractor.extract_category("Football", True, max_pages=2)

    assert result["success"] is False
    assert result["pages_reached_end"] is False
    assert "Timeout" in result["error"]
    assert db.rows("predictions") == []
    assert db.rows("raw_responses")[0]["error"] == result["error"]
    db.close()


def test_failed_refresh_does_not_replace_last_successful_raw_response(tmp_path):
    _, db = make_extractor(tmp_path)
    db.save_raw("Football", True, 0, "2026-01-01T00:00:00Z", 200, 1, "old", '{"ok":true}')
    db.save_raw("Football", True, 0, "2026-01-02T00:00:00Z", 0, 1, "new", "",
                "The upstream request failed.")

    raw = db.rows("raw_responses")[0]
    assert raw["retrieved_at"] == "2026-01-01T00:00:00Z"
    assert raw["http_status"] == 200
    assert raw["json_text"] == '{"ok":true}'
    db.close()


def test_invalid_json_response_is_reported_as_an_error(tmp_path):
    extractor, db = make_extractor(tmp_path)

    class Response:
        status_code = 200
        text = "not-json"

        def raise_for_status(self):
            return None

        def json(self):
            raise ValueError("invalid JSON")

    class Session:
        def get(self, *args, **kwargs):
            return Response()

    extractor.session = Session()
    result = extractor.fetch_page("Football", True, 0)

    assert result["payload"] is None
    assert result["status"] == 200
    assert "invalid JSON" in result["error"]
    db.close()


def test_unexpected_json_shape_is_not_reported_as_empty_success(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = {"unexpected": []}
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["success"] is False
    assert "unexpected response shape" in result["error"]
    db.close()


def test_malformed_nested_category_data_is_not_treated_as_empty(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = {"HasError": False, "CategoryList": [{"CouponList": None}]}
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["success"] is False
    assert "unexpected response shape" in result["error"]
    db.close()


def test_api_error_payload_is_not_treated_as_an_empty_category(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = {"HasError": True, "ErrorMessage": "Feed unavailable"}
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["success"] is False
    assert result["error"] == "Feed unavailable"
    db.close()


def test_empty_valid_category_is_successful(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = category_page([], category_id="659", category_name="Popular Bets")
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Popular Bets", True, max_pages=2)

    assert result["success"] is True
    assert result["records"] == 0
    assert result["pages_reached_end"] is True
    db.close()


def test_page_limit_is_reported_as_incomplete_when_api_has_more_pages(tmp_path, monkeypatch):
    extractor, db = make_extractor(tmp_path)
    payload = category_page([], has_next_page=True)
    monkeypatch.setattr(extractor, "fetch_page", lambda *_: {
        "payload": payload,
        "text": json.dumps(payload),
        "status": 200,
        "elapsed": 1,
        "error": "",
    })

    result = extractor.extract_category("Football", True, max_pages=1)

    assert result["success"] is False
    assert result["pages_reached_end"] is False
    assert "page limit" in result["error"]
    db.close()
