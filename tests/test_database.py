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


def test_reconciliation_marks_only_unseen_rows_in_the_requested_scope(tmp_path):
    db = Database(tmp_path / "reconcile.sqlite")
    old = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": "old-coupon", "match_id": "old-match",
        "home": "Old A", "away": "Old B", "selection": "Over 2.5",
    }
    other_scope = dict(old, api_category="Football", api_day=False,
                       coupon_id="other-coupon", match_id="other-match")
    db.insert_predictions([old, other_scope], "2026-12-01T08:00:00+00:00")

    marked = db.reconcile_predictions("Football", True, "2026-12-03T08:00:00+00:00")

    rows = db.rows("predictions")
    assert marked == 1
    assert next(row for row in rows if row["api_day"] == 1)["is_stale"] == 1
    assert next(row for row in rows if row["api_day"] == 0)["is_stale"] == 0

    # A subsequent sighting revives the same prediction.
    db.insert_predictions([old], "2026-12-03T08:05:00+00:00")
    revived = next(row for row in db.rows("predictions") if row["api_day"] == 1)
    assert revived["is_stale"] == 0
    db.close()


def test_older_refresh_cannot_mark_a_newer_seen_record_stale(tmp_path):
    db = Database(tmp_path / "overlap.sqlite")
    record = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": "coupon", "match_id": "match",
        "home": "A", "away": "B", "selection": "BTTS",
    }
    db.insert_predictions([record], "2026-12-03T08:05:00+00:00")

    marked = db.reconcile_predictions("Football", True, "2026-12-03T08:00:00+00:00")

    assert marked == 0
    assert db.rows("predictions")[0]["is_stale"] == 0
    db.close()


def test_late_write_from_older_refresh_does_not_hide_missing_record(tmp_path):
    db = Database(tmp_path / "late-overlap.sqlite")
    record = {
        "api_category": "Football", "api_day": True, "api_page": 0,
        "coupon_id": "coupon", "match_id": "match",
        "home": "A", "away": "B", "selection": "BTTS",
    }
    # An older run started first but its page write arrived after a newer run began.
    db.insert_predictions(
        [record],
        "2026-12-03T08:03:00+00:00",
        seen_at="2026-12-03T08:00:00+00:00",
    )

    marked = db.reconcile_predictions("Football", True, "2026-12-03T08:02:00+00:00")

    assert marked == 1
    assert db.rows("predictions")[0]["is_stale"] == 1
    db.close()


def test_existing_database_is_migrated_without_losing_predictions(tmp_path):
    import sqlite3

    path = tmp_path / "pre-reconciliation.sqlite"
    conn = sqlite3.connect(path)
    conn.execute(
        """CREATE TABLE predictions (
            id INTEGER PRIMARY KEY, category TEXT, api_category TEXT,
            coupon_id TEXT, coupon_name TEXT, coupon_date TEXT,
            coupon_information TEXT, match_id TEXT, home TEXT, away TEXT,
            league TEXT, match_date TEXT, match_time TEXT, selection TEXT,
            odds TEXT, status TEXT, home_score TEXT, away_score TEXT,
            api_page INTEGER, api_day INTEGER, raw_ref TEXT, original_json TEXT,
            retrieved_at TEXT NOT NULL,
            UNIQUE(api_category, api_day, api_page, coupon_id, match_id)
        )"""
    )
    conn.execute(
        """INSERT INTO predictions
           (category,api_category,coupon_id,match_id,home,away,retrieved_at)
           VALUES ('Football','Football','c1','m1','A','B','2026-12-01T08:00:00+00:00')"""
    )
    conn.commit()
    conn.close()

    db = Database(path)
    row = db.rows("predictions")[0]
    assert row["home"] == "A"
    assert row["is_stale"] == 0
    assert row["last_seen_at"] == "2026-12-01T08:00:00+00:00"
    db.close()
