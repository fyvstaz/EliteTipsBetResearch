import json
import sqlite3
from pathlib import Path
from typing import Iterable, Dict, Any


SCHEMA = """
CREATE TABLE IF NOT EXISTS raw_responses (
    id INTEGER PRIMARY KEY,
    category TEXT NOT NULL,
    day INTEGER NOT NULL,
    page INTEGER NOT NULL,
    retrieved_at TEXT NOT NULL,
    http_status INTEGER,
    response_time_ms REAL,
    sha256 TEXT,
    json_text TEXT,
    error TEXT,
    UNIQUE(category, day, page)
);
CREATE TABLE IF NOT EXISTS predictions (
    id INTEGER PRIMARY KEY,
    category TEXT,
    api_category TEXT,
    api_category_id TEXT,
    coupon_id TEXT,
    coupon_name TEXT,
    coupon_date TEXT,
    coupon_information TEXT,
    match_id TEXT,
    home TEXT,
    away TEXT,
    league TEXT,
    match_date TEXT,
    match_time TEXT,
    selection TEXT,
    odds TEXT,
    status TEXT,
    home_score TEXT,
    away_score TEXT,
    api_page INTEGER,
    api_day INTEGER,
    raw_ref TEXT,
    original_json TEXT,
    retrieved_at TEXT NOT NULL,
    UNIQUE(api_category, api_day, api_page, coupon_id, match_id)
);
CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY,
    prediction_key TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    retrieved_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_predictions_category ON predictions(api_category);
CREATE INDEX IF NOT EXISTS idx_predictions_status ON predictions(status);
CREATE INDEX IF NOT EXISTS idx_predictions_match ON predictions(match_id);
"""


class Database:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(path)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(SCHEMA)
        columns = {
            row["name"] for row in self.conn.execute("PRAGMA table_info(predictions)")
        }
        if "api_category_id" not in columns:
            self.conn.execute("ALTER TABLE predictions ADD COLUMN api_category_id TEXT")
            self.conn.commit()

    def close(self):
        self.conn.close()

    def save_raw(self, category: str, day: bool, page: int, retrieved_at: str,
                  http_status: int, response_time_ms: float, sha256: str,
                  json_text: str, error: str = "") -> int:
        cur = self.conn.execute(
            """INSERT INTO raw_responses
               (category,day,page,retrieved_at,http_status,response_time_ms,sha256,json_text,error)
            VALUES (?,?,?,?,?,?,?,?,?)
               ON CONFLICT(category,day,page) DO UPDATE SET
               retrieved_at=excluded.retrieved_at,http_status=excluded.http_status,
               response_time_ms=excluded.response_time_ms,sha256=excluded.sha256,
               json_text=excluded.json_text,error=excluded.error
               WHERE COALESCE(raw_responses.error,'') != ''
                  OR COALESCE(excluded.error,'') = ''""",
            (category, int(day), page, retrieved_at, http_status, response_time_ms,
             sha256, json_text, error)
        )
        self.conn.commit()
        return cur.lastrowid

    def insert_predictions(self, records: Iterable[Dict[str, Any]], retrieved_at: str):
        for record in records:
            category_id = record.get("api_category_id")
            category = record.get("api_category")
            day = int(record.get("api_day", False))
            coupon_id = record.get("coupon_id")
            match_id = record.get("match_id")
            original = record.get("original")
            original_json = (
                json.dumps(original, ensure_ascii=False) if original is not None else None
            )
            columns = (
                "category", "api_category", "api_category_id", "coupon_id",
                "coupon_name", "coupon_date", "coupon_information", "match_id",
                "home", "away", "league", "match_date", "match_time", "selection",
                "odds", "status", "home_score", "away_score", "api_page", "api_day",
                "raw_ref", "original_json", "retrieved_at",
            )
            values = (
                record.get("category"), category, category_id, coupon_id,
                record.get("coupon_name"), record.get("coupon_date"),
                record.get("coupon_information"), match_id, record.get("home"),
                record.get("away"), record.get("league"), record.get("match_date"),
                record.get("match_time"), record.get("selection"), record.get("odds"),
                record.get("status"), record.get("home_score"), record.get("away_score"),
                record.get("api_page"), day, record.get("raw_ref"), original_json,
                retrieved_at,
            )

            existing = None
            if coupon_id is not None and match_id is not None:
                if category_id is not None:
                    existing = self.conn.execute(
                        """SELECT * FROM predictions
                           WHERE api_day=? AND coupon_id=? AND match_id=?
                             AND (api_category_id=? OR
                                  (api_category_id IS NULL AND api_category=?))
                           ORDER BY id LIMIT 1""",
                        (day, coupon_id, match_id, category_id, category),
                    ).fetchone()
                else:
                    existing = self.conn.execute(
                        """SELECT * FROM predictions
                           WHERE api_day=? AND api_category=? AND coupon_id=? AND match_id=?
                           ORDER BY id LIMIT 1""",
                        (day, category, coupon_id, match_id),
                    ).fetchone()

            if existing is not None:
                update_columns = [
                    name for name in columns
                    if name not in ("coupon_id", "match_id", "api_day", "api_page")
                ]
                updates = {}
                for name, value in zip(columns, values):
                    if name in update_columns:
                        updates[name] = (
                            existing[name] if value is None or value == "" else value
                        )
                updates["retrieved_at"] = retrieved_at
                assignments = ", ".join(f"{name}=?" for name in updates)
                self.conn.execute(
                    f"UPDATE predictions SET {assignments} WHERE id=?",
                    (*updates.values(), existing["id"]),
                )
            else:
                self.conn.execute(
                    f"""INSERT INTO predictions ({",".join(columns)})
                        VALUES ({",".join("?" for _ in columns)})
                        ON CONFLICT(api_category,api_day,api_page,coupon_id,match_id)
                        DO UPDATE SET
                        category=COALESCE(NULLIF(excluded.category,''),predictions.category),
                        api_category_id=COALESCE(excluded.api_category_id,predictions.api_category_id),
                        coupon_name=COALESCE(NULLIF(excluded.coupon_name,''),predictions.coupon_name),
                        coupon_date=COALESCE(NULLIF(excluded.coupon_date,''),predictions.coupon_date),
                        coupon_information=COALESCE(NULLIF(excluded.coupon_information,''),predictions.coupon_information),
                        home=COALESCE(NULLIF(excluded.home,''),predictions.home),
                        away=COALESCE(NULLIF(excluded.away,''),predictions.away),
                        league=COALESCE(NULLIF(excluded.league,''),predictions.league),
                        match_date=COALESCE(NULLIF(excluded.match_date,''),predictions.match_date),
                        match_time=COALESCE(NULLIF(excluded.match_time,''),predictions.match_time),
                        selection=COALESCE(NULLIF(excluded.selection,''),predictions.selection),
                        odds=COALESCE(NULLIF(excluded.odds,''),predictions.odds),
                        status=COALESCE(NULLIF(excluded.status,''),predictions.status),
                        home_score=COALESCE(NULLIF(excluded.home_score,''),predictions.home_score),
                        away_score=COALESCE(NULLIF(excluded.away_score,''),predictions.away_score),
                        raw_ref=COALESCE(NULLIF(excluded.raw_ref,''),predictions.raw_ref),
                        retrieved_at=excluded.retrieved_at,
                        original_json=COALESCE(excluded.original_json,predictions.original_json)""",
                    values,
                )

            key = "|".join(str(v) for v in (
                category_id or category, day, coupon_id, match_id
            ))
            self.conn.execute(
                "INSERT INTO snapshots(prediction_key,snapshot_json,retrieved_at) VALUES(?,?,?)",
                (key, json.dumps(record, ensure_ascii=False, default=str), retrieved_at),
            )
        self.conn.commit()

    def rows(self, table: str):
        if table not in ("predictions", "raw_responses", "snapshots"):
            raise ValueError("Invalid table")
        return [dict(r) for r in self.conn.execute(f"SELECT * FROM {table}")]

