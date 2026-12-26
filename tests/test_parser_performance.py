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


def test_missing_upstream_ids_do_not_duplicate_prediction_rows(tmp_path):
    from database import Database

    db = Database(tmp_path / "missing-ids.sqlite")
    record = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": None, "match_id": None, "coupon_name": "Daily",
        "home": "A", "away": "B", "league": "Test League",
        "match_date": "2026-12-03", "match_time": "18:00",
        "selection": "Over 2.5", "odds": "1.90", "status": "pending",
        "original": {"Home": "A", "Visitor": "B"},
    }

    db.insert_predictions([record], "2026-12-03T08:00:00Z")
    changed = dict(record, odds="2.00", original={"Home": "A", "Visitor": "B", "Rate": "2.00"})
    db.insert_predictions([changed], "2026-12-03T08:05:00Z")

    rows = db.rows("predictions")
    assert len(rows) == 1
    assert rows[0]["odds"] == "2.00"
    assert rows[0]["retrieved_at"] == "2026-12-03T08:05:00Z"
    db.close()


def test_btts_yes_and_no_settle_in_opposite_directions():
    assert market_settlement("Both Teams to Score - Yes", "1", "1") == "won"
    assert market_settlement("Both Teams to Score - No", "1", "1") == "lost"
    assert market_settlement("BTTS No", "1", "0") == "won"
    assert market_settlement("BTTS Yes", "1", "0") == "lost"
    assert market_settlement("NG", "0", "0") == "won"
    assert market_settlement("GG", "0", "0") == "lost"


def test_draw_no_bet_and_double_chance_settlement():
    assert market_settlement("Home Draw No Bet", "1", "1") == "void"
    assert market_settlement("Home Draw No Bet", "2", "1") == "won"
    assert market_settlement("Away Draw No Bet", "2", "1") == "lost"
    assert market_settlement("1X", "1", "1") == "won"
    assert market_settlement("X2", "2", "1") == "lost"
    assert market_settlement("12", "2", "1") == "won"
