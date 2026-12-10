from parser import parse_payload
from performance import summarize, classify_status, market_settlement, odds_range


def test_parse_missing_fields():
    assert parse_payload({}, "Football", 0, True, "raw.json") == []


def test_parse_category_coupon_match():
    payload = [{
        "Name": "VGVzdCBDYXRlZ29yeQ==",
        "Coupons": [{"Name": "Coupon", "Matches": [{"Home": "A", "Visitor": "B"}]}],
    }]
    records = parse_payload(payload, "Football", 0, True, "raw.json")
    assert len(records) == 1
    assert records[0]["category"] == "Football"


def test_duplicate_detection_is_keyed_by_ids(tmp_path):
    from database import Database
    db = Database(tmp_path / "research.sqlite")
    record = {"api_category": "Football", "api_day": True, "api_page": 0,
              "coupon_id": "1", "match_id": "2", "status": "won",
              "home": "A", "away": "B", "odds": "2.0", "original": {}}
    db.insert_predictions([record, record], "2026-01-01T00:00:00Z")
    assert len(db.rows("predictions")) == 1
    db.close()


def test_existing_prediction_refresh_updates_all_fixture_fields(tmp_path):
    import json
    from database import Database

    db = Database(tmp_path / "research.sqlite")
    old = {
        "category": "Football",
        "api_category": "Football",
        "api_day": True,
        "api_page": 0,
        "coupon_id": "1",
        "coupon_name": "Old coupon",
        "coupon_date": "2026-01-01",
        "coupon_information": "Old information",
        "match_id": "2",
        "home": "Old home",
        "away": "Old away",
        "league": "Old league",
        "match_date": "2026-01-01",
        "match_time": "12:00",
        "selection": "Old selection",
        "odds": "1.50",
        "status": "pending",
        "home_score": None,
        "away_score": None,
        "raw_ref": "old.json",
        "original": {"version": "old"},
    }
    new = {
        **old,
        "category": "Football refreshed",
        "coupon_name": "New coupon",
        "coupon_date": "2026-02-02",
        "coupon_information": "New information",
        "home": "New home",
        "away": "New away",
        "league": "New league",
        "match_date": "2026-02-02",
        "match_time": "20:30",
        "selection": "New selection",
        "odds": "2.75",
        "status": "won",
        "home_score": "3",
        "away_score": "1",
        "raw_ref": "new.json",
        "original": {"version": "new"},
    }
    db.insert_predictions([old], "2026-01-01T00:00:00Z")
    db.insert_predictions([new], "2026-02-02T00:00:00Z")

    rows = db.rows("predictions")
    assert len(rows) == 1
    saved = rows[0]
    for field in (
        "category", "coupon_name", "coupon_date", "coupon_information",
        "home", "away", "league", "match_date", "match_time", "selection",
        "odds", "status", "home_score", "away_score", "raw_ref", "retrieved_at",
    ):
        expected = "2026-02-02T00:00:00Z" if field == "retrieved_at" else new.get(field)
        assert saved[field] == expected
    assert json.loads(saved["original_json"]) == {"version": "new"}
    assert len(db.rows("snapshots")) == 2
    db.close()


def test_status_and_market_settlement():
    assert classify_status("Won") == "won"
    assert classify_status("cancelled") == "void"
    assert market_settlement("Over 2.5", "2", "1") == "won"
    assert market_settlement("Both Teams to Score", "1", "0") == "lost"
    assert market_settlement("Correct Score 2-1", "2", "1") == "won"
    assert summarize([{"status": "won", "odds": "2"}, {"status": "lost", "odds": "3"},
                      {"status": "void", "odds": "2"}])["win_percentage"] == 50.0
    assert odds_range("2.5") == "2.00-2.99"
