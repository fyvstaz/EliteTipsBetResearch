import json
from pathlib import Path

from database import Database
from extractor import Extractor


def test_repeated_page_is_saved_before_pagination_stops(tmp_path: Path, monkeypatch):
    db = Database(tmp_path / "research.sqlite")
    extractor = Extractor(
        {"request_interval": 0},
        db,
        tmp_path / "raw",
        tmp_path / "logs",
    )
    payload = {"same": "page"}
    response_text = json.dumps(payload)
    monkeypatch.setattr(
        extractor,
        "fetch_page",
        lambda category, day, page: {
            "payload": payload,
            "text": response_text,
            "status": 200,
            "elapsed": 1.0,
            "error": "",
        },
    )
    monkeypatch.setattr(
        "extractor.parse_payload",
        lambda payload, category, page, day, raw_ref: [
            {
                "category": category,
                "api_category": category,
                "coupon_id": "coupon-1",
                "match_id": "match-1",
                "api_page": page,
                "api_day": day,
                "original": {"page": page},
            }
        ],
    )

    try:
        result = extractor.extract_category("Football", True, max_pages=4)

        assert result["pages"] == 2
        assert result["records"] == 1
        assert result["pages_reached_end"] is True
        raw_rows = db.rows("raw_responses")
        assert len(raw_rows) == 2
        assert [row["page"] for row in raw_rows] == [0, 1]
        assert all(row["http_status"] == 200 for row in raw_rows)
        assert all(row["json_text"] == response_text for row in raw_rows)
    finally:
        db.close()
