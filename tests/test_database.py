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
