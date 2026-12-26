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
CREATE TABLE IF NOT EXISTS raw_response_history (
    id INTEGER PRIMARY KEY,
    category TEXT NOT NULL,
    day INTEGER NOT NULL,
    page INTEGER NOT NULL,
    retrieved_at TEXT NOT NULL,
    http_status INTEGER,
    response_time_ms REAL,
    sha256 TEXT,
    json_text TEXT,
    error TEXT
);
CREATE INDEX IF NOT EXISTS idx_raw_history_lookup
    ON raw_response_history(category, day, page, retrieved_at);
CREATE TABLE IF NOT EXISTS predictions (
    id INTEGER PRIMARY KEY,
    category TEXT,
    api_category TEXT,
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
    last_seen_at TEXT NOT NULL,
    is_stale INTEGER NOT NULL DEFAULT 0,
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
        # CREATE TABLE IF NOT EXISTS does not add columns to existing databases.
        prediction_columns = {
            row["name"] for row in self.conn.execute("PRAGMA table_info(predictions)")
        }
        if "is_stale" not in prediction_columns:
            self.conn.execute(
                "ALTER TABLE predictions ADD COLUMN is_stale INTEGER NOT NULL DEFAULT 0"
            )
        if "last_seen_at" not in prediction_columns:
            self.conn.execute("ALTER TABLE predictions ADD COLUMN last_seen_at TEXT")
            self.conn.execute(
                "UPDATE predictions SET last_seen_at=retrieved_at WHERE last_seen_at IS NULL"
            )
        self.conn.commit()

    def close(self):
        self.conn.close()

    def save_raw(self, category: str, day: bool, page: int, retrieved_at: str,
                  http_status: int, response_time_ms: float, sha256: str,
                  json_text: str, error: str = "") -> int:
        history_cur = self.conn.execute(
            """INSERT INTO raw_response_history
               (category,day,page,retrieved_at,http_status,response_time_ms,sha256,json_text,error)
            VALUES (?,?,?,?,?,?,?,?,?)""",
            (category, int(day), page, retrieved_at, http_status, response_time_ms,
             sha256, json_text, error)
        )
        cur = self.conn.execute(
            """INSERT INTO raw_responses
               (category,day,page,retrieved_at,http_status,response_time_ms,sha256,json_text,error)
            VALUES (?,?,?,?,?,?,?,?,?)
               ON CONFLICT(category,day,page) DO UPDATE SET
               retrieved_at=excluded.retrieved_at,http_status=excluded.http_status,
               response_time_ms=excluded.response_time_ms,sha256=excluded.sha256,
               json_text=excluded.json_text,error=excluded.error""",
            (category, int(day), page, retrieved_at, http_status, response_time_ms,
             sha256, json_text, error)
        )
        self.conn.commit()
        return history_cur.lastrowid

    def insert_predictions(self, records: Iterable[Dict[str, Any]], retrieved_at: str, seen_at: str = None):
        seen_at = seen_at or retrieved_at
        for record in records:
            values = (
                record.get("category"), record.get("api_category"), record.get("coupon_id"),
                record.get("coupon_name"), record.get("coupon_date"),
                record.get("coupon_information"), record.get("match_id"), record.get("home"),
                record.get("away"), record.get("league"), record.get("match_date"),
                record.get("match_time"), record.get("selection"), record.get("odds"),
                record.get("status"), record.get("home_score"), record.get("away_score"),
                record.get("api_page"), int(record.get("api_day", False)),
                record.get("raw_ref"), json.dumps(record.get("original"), ensure_ascii=False),
                retrieved_at, seen_at
            )
            missing_identifier = record.get("coupon_id") is None or record.get("match_id") is None
            existing = None
            if not missing_identifier:
                # Page boundaries can shift between refreshes. Stable upstream
                # IDs must deduplicate across pages, not just within one page.
                existing = self.conn.execute(
                    """SELECT id FROM predictions
                       WHERE api_category IS ? AND api_day=?
                         AND coupon_id=? AND match_id=?
                       ORDER BY id LIMIT 1""",
                    (
                        record.get("api_category"), int(record.get("api_day", False)),
                        record.get("coupon_id"), record.get("match_id"),
                    ),
                ).fetchone()
            else:
                # SQLite UNIQUE constraints treat NULL values as distinct. Use
                # stable visible fields as a fallback when upstream IDs are absent.
                existing = self.conn.execute(
                    """SELECT id FROM predictions
                       WHERE api_category IS ? AND api_day=? AND api_page IS ?
                         AND coupon_id IS ? AND match_id IS ?
                         AND coupon_name IS ? AND home IS ? AND away IS ?
                         AND league IS ? AND match_date IS ? AND match_time IS ?
                         AND selection IS ?""",
                    (
                        record.get("api_category"), int(record.get("api_day", False)),
                        record.get("api_page"), record.get("coupon_id"), record.get("match_id"),
                        record.get("coupon_name"), record.get("home"), record.get("away"),
                        record.get("league"), record.get("match_date"), record.get("match_time"),
                        record.get("selection"),
                    ),
                ).fetchone()
            if existing:
                cur = self.conn.execute(
                    """UPDATE predictions SET
                       category=?,coupon_name=?,coupon_date=?,coupon_information=?,
                       home=?,away=?,league=?,match_date=?,match_time=?,selection=?,
                       odds=?,status=?,home_score=?,away_score=?,raw_ref=?,
                       original_json=?,retrieved_at=?,last_seen_at=?,is_stale=0
                       WHERE id=?""",
                    (
                        record.get("category"), record.get("coupon_name"), record.get("coupon_date"),
                        record.get("coupon_information"), record.get("home"), record.get("away"),
                        record.get("league"), record.get("match_date"), record.get("match_time"),
                        record.get("selection"), record.get("odds"), record.get("status"),
                        record.get("home_score"), record.get("away_score"), record.get("raw_ref"),
                        json.dumps(record.get("original"), ensure_ascii=False),
                        retrieved_at, seen_at, existing["id"],
                    ),
                )
            else:
                cur = self.conn.execute(
                    """INSERT INTO predictions
                       (category,api_category,coupon_id,coupon_name,coupon_date,coupon_information,
                        match_id,home,away,league,match_date,match_time,selection,odds,status,
                        home_score,away_score,api_page,api_day,raw_ref,original_json,retrieved_at,last_seen_at,is_stale)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)
                       ON CONFLICT(api_category,api_day,api_page,coupon_id,match_id) DO UPDATE SET
                       category=excluded.category,
                       coupon_name=excluded.coupon_name,
                       coupon_date=excluded.coupon_date,
                       coupon_information=excluded.coupon_information,
                       home=excluded.home,
                       away=excluded.away,
                       league=excluded.league,
                       match_date=excluded.match_date,
                       match_time=excluded.match_time,
                       selection=excluded.selection,
                       odds=excluded.odds,
                       status=excluded.status,
                       home_score=excluded.home_score,
                       away_score=excluded.away_score,
                       raw_ref=excluded.raw_ref,
                       original_json=excluded.original_json,
                       retrieved_at=excluded.retrieved_at,
                       last_seen_at=excluded.last_seen_at,
                       is_stale=0""",
                    values
                )
            if cur.rowcount:
                key = "|".join(str(v) for v in (
                    record.get("api_category"), record.get("api_day"),
                    record.get("coupon_id"), record.get("match_id")
                ))
                self.conn.execute(
                    "INSERT INTO snapshots(prediction_key,snapshot_json,retrieved_at) VALUES(?,?,?)",
                    (key, json.dumps(record, ensure_ascii=False, default=str), retrieved_at)
                )
        self.conn.commit()

    def reconcile_predictions(self, category: str, day: bool, started_at: str) -> int:
        """Soft-mark records not seen since this refresh began.

        The start-time guard makes overlapping refreshes safe: an older refresh
        cannot stale a record that a newer refresh has already updated.
        Call only after every upstream page was parsed and pagination ended.
        """
        cur = self.conn.execute(
            """UPDATE predictions SET is_stale=1
               WHERE api_category=? AND api_day=? AND last_seen_at < ?
                 AND is_stale=0""",
            (category, int(day), started_at),
        )
        self.conn.commit()
        return cur.rowcount

    def mark_raw_error(self, history_id: int, category: str, day: bool,
                       page: int, error: str):
        """Attach a parser/schema diagnostic to the already stored capture."""
        self.conn.execute(
            "UPDATE raw_response_history SET error=? WHERE id=?",
            (error, history_id),
        )
        self.conn.execute(
            """UPDATE raw_responses SET error=?
               WHERE category=? AND day=? AND page=?
                 AND retrieved_at=(SELECT retrieved_at FROM raw_response_history WHERE id=?)
                 AND sha256=(SELECT sha256 FROM raw_response_history WHERE id=?)""",
            (error, category, int(day), page, history_id, history_id),
        )
        self.conn.commit()

    def latest_successful_raw_retrieval(self, category: str, day: bool):
        row = self.conn.execute(
            """SELECT MAX(retrieved_at) AS latest
               FROM raw_response_history
               WHERE category=? AND day=? AND http_status=200 AND COALESCE(error, '')=''""",
            (category, int(day)),
        ).fetchone()
        return row["latest"] if row else None

    def rows(self, table: str):
        if table not in ("predictions", "raw_responses", "raw_response_history", "snapshots"):
            raise ValueError("Invalid table")
        return [dict(r) for r in self.conn.execute(f"SELECT * FROM {table}")]

