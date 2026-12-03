from database import Database


def test_raw_response_history_is_append_only_while_latest_table_updates(tmp_path):
    db = Database(tmp_path / "history.sqlite")
    db.save_raw("Football", True, 0, "2026-12-03T07:00:00+00:00", 200, 10.0,
                "hash-one", '{"page":1}', "")
    db.save_raw("Football", True, 0, "2026-12-03T07:01:00+00:00", 200, 12.0,
                "hash-two", '{"page":2}', "")

    history = db.rows("raw_response_history")
    latest = db.rows("raw_responses")

    assert len(history) == 2
    assert [row["sha256"] for row in history] == ["hash-one", "hash-two"]
    assert [row["json_text"] for row in history] == ['{"page":1}', '{"page":2}']
    assert len(latest) == 1
    assert latest[0]["sha256"] == "hash-two"
    assert latest[0]["json_text"] == '{"page":2}'
    db.close()


def test_old_capture_error_does_not_overwrite_newer_latest_capture(tmp_path):
    db = Database(tmp_path / "history-race.sqlite")
    first_id = db.save_raw("Football", True, 0, "2026-12-03T07:00:00+00:00",
                           200, 10.0, "old-hash", '{"old":true}', "")
    db.save_raw("Football", True, 0, "2026-12-03T07:01:00+00:00",
                200, 12.0, "new-hash", '{"new":true}', "")

    db.mark_raw_error(first_id, "Football", True, 0, "old parser diagnostic")

    history = db.rows("raw_response_history")
    latest = db.rows("raw_responses")[0]
    assert history[0]["error"] == "old parser diagnostic"
    assert history[1]["error"] == ""
    assert latest["sha256"] == "new-hash"
    assert latest["error"] == ""
    db.close()


def test_stable_prediction_ids_deduplicate_across_page_shifts(tmp_path):
    db = Database(tmp_path / "page-shift.sqlite")
    first = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": "coupon-1", "match_id": "match-9",
        "coupon_name": "Daily", "home": "A", "away": "B",
        "league": "League", "match_date": "2026-12-03", "match_time": "18:00",
        "selection": "Over 2.5", "odds": "1.90", "status": "pending",
        "original": {"Rate": "1.90"},
    }
    db.insert_predictions([first], "2026-12-03T08:00:00+00:00")
    moved = dict(first, api_page=1, odds="2.05", original={"Rate": "2.05"})
    db.insert_predictions([moved], "2026-12-03T08:05:00+00:00")

    rows = db.rows("predictions")
    assert len(rows) == 1
    assert rows[0]["odds"] == "2.05"
    assert rows[0]["retrieved_at"] == "2026-12-03T08:05:00+00:00"
    db.close()
