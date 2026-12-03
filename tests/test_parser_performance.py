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


def test_duplicate_detection_is_keyed_by_ids():
    from database import Database
    import tempfile
    from pathlib import Path
    db = Database(Path(tempfile.gettempdir()) / "elite_tips_test.sqlite")
    record = {"api_category": "Football", "api_day": True, "api_page": 0,
              "coupon_id": "1", "match_id": "2", "status": "won",
              "home": "A", "away": "B", "odds": "2.0", "original": {}}
    db.insert_predictions([record, record], "2026-01-01T00:00:00Z")
    assert len(db.rows("predictions")) == 1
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


def test_integer_goal_lines_push_and_quarter_lines_stay_unresolved():
    assert market_settlement("Over 2.0", "1", "1") == "void"
    assert market_settlement("Under 2.0", "1", "1") == "void"
    assert market_settlement("Over 2.0", "2", "1") == "won"
    assert market_settlement("Under 2.0", "2", "1") == "lost"
    assert market_settlement("Over 2.25", "1", "1") == "unresolved"
    assert market_settlement("Under 2.75", "1", "1") == "unresolved"
