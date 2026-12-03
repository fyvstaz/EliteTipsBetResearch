from pathlib import Path

from database import Database


def _record(**overrides):
    record = {
        "category": "Football",
        "api_category": "Football",
        "coupon_id": "coupon-1",
        "coupon_name": "Original coupon",
        "coupon_date": "2026-12-02",
        "coupon_information": "Original info",
        "match_id": "match-1",
        "home": "Team A",
        "away": "Team B",
        "league": "League One",
        "match_date": "2026-12-02",
        "match_time": "18:00",
        "selection": "Home wins",
        "odds": "1.40",
        "status": "pending",
        "home_score": None,
        "away_score": None,
        "api_page": 0,
        "api_day": True,
        "raw_ref": "raw/page_0.json",
        "original": {"Rate": "1.40"},
    }
    record.update(overrides)
    return record


def test_prediction_upsert_refreshes_all_mutable_fields(tmp_path: Path):
    db = Database(tmp_path / "research.sqlite")
    try:
        db.insert_predictions([_record()], "2026-12-02T10:00:00+00:00")
        db.insert_predictions(
            [
                _record(
                    category="Football Updated",
                    coupon_name="Updated coupon",
                    coupon_date="2026-12-03",
                    coupon_information="Updated info",
                    home="Team A Revised",
                    away="Team B Revised",
                    league="League Two",
                    match_date="2026-12-03",
                    match_time="19:30",
                    selection="Away wins",
                    odds="1.85",
                    status="won",
                    home_score="2",
                    away_score="1",
                    raw_ref="raw/page_0_new.json",
                    original={"Rate": "1.85", "Status": "won"},
                )
            ],
            "2026-12-03T10:00:00+00:00",
        )

        rows = db.rows("predictions")
        assert len(rows) == 1
        row = rows[0]
        assert row["category"] == "Football Updated"
        assert row["coupon_name"] == "Updated coupon"
        assert row["coupon_date"] == "2026-12-03"
        assert row["coupon_information"] == "Updated info"
        assert row["home"] == "Team A Revised"
        assert row["away"] == "Team B Revised"
        assert row["league"] == "League Two"
        assert row["match_date"] == "2026-12-03"
        assert row["match_time"] == "19:30"
        assert row["selection"] == "Away wins"
        assert row["odds"] == "1.85"
        assert row["status"] == "won"
        assert row["home_score"] == "2"
        assert row["away_score"] == "1"
        assert row["raw_ref"] == "raw/page_0_new.json"
        assert row["original_json"] == '{"Rate": "1.85", "Status": "won"}'
        assert row["retrieved_at"] == "2026-12-03T10:00:00+00:00"

        # Preserve the observation history while updating the single current row.
        assert len(db.rows("snapshots")) == 2
    finally:
        db.close()
