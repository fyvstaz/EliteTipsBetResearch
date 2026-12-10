import json
import os
import threading
from pathlib import Path
from flask import Flask, jsonify, render_template, request

from database import Database
from extractor import Extractor

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = Path(os.environ.get("ELITE_CONFIG", ROOT / "config.json"))
DATA_DIR = Path(os.environ.get("ELITE_DATA_DIR", ROOT / "data")).expanduser()
if not DATA_DIR.is_absolute():
    DATA_DIR = ROOT / DATA_DIR
REFRESH_LOCK = threading.Lock()


def load_config():
    if CONFIG_PATH.exists():
        config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    else:
        example = json.loads((ROOT / "config.example.json").read_text(encoding="utf-8"))
        config = {
            **example,
            "base_url": os.environ.get("ELITE_API_BASE_URL", example["base_url"]),
            "app_id": os.environ.get("ELITE_APP_ID", example["app_id"]),
        }
    return config


def get_db():
    return Database(DATA_DIR / "database" / "research.sqlite")


def create_app():
    app = Flask(__name__)
    config = load_config()

    @app.after_request
    def disable_api_caching(response):
        if request.path in ("/api/predictions", "/api/refresh"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/")
    def home():
        return render_template("index.html", categories=config["categories"])

    @app.get("/api/categories")
    def categories():
        return jsonify({"categories": config["categories"]})

    @app.get("/api/predictions")
    def predictions():
        category = request.args.get("category", config["categories"][0])
        day_value = request.args.get("day", "true").lower()
        if category not in config["categories"]:
            return jsonify({"error": "Unknown category"}), 400
        if day_value not in ("true", "false"):
            return jsonify({"error": "day must be true or false"}), 400
        day = day_value == "true"
        db = get_db()
        try:
            rows = db.rows("predictions")
            raw_rows = db.rows("raw_responses")
        finally:
            db.close()
        selected = [
            row for row in rows
            if row.get("api_category") == category and bool(row.get("api_day")) == day
        ]
        selected.sort(key=lambda row: (str(row.get("match_date") or ""), str(row.get("match_time") or "")))
        fields = (
            "category", "api_category", "coupon_id", "coupon_name", "coupon_date",
            "coupon_information",
            "match_id", "home", "away", "league", "match_date", "match_time",
            "selection", "odds", "status", "home_score", "away_score", "retrieved_at"
        )
        clean = [{key: row.get(key) for key in fields} for row in selected]
        successful_retrievals = [
            str(row.get("retrieved_at") or "")
            for row in raw_rows
            if row.get("category") == category
            and bool(row.get("day")) == day
            and 200 <= int(row.get("http_status") or 0) < 300
            and not row.get("error")
        ]
        latest = max(successful_retrievals, default=None)
        if latest is None:
            latest = max((str(row.get("retrieved_at") or "") for row in selected), default=None)
        return jsonify({"category": category, "day": day, "count": len(clean), "updated_at": latest, "predictions": clean})

    @app.post("/api/refresh")
    def refresh():
        payload = request.get_json(silent=True)
        if payload is None:
            payload = {}
        if not isinstance(payload, dict):
            return jsonify({"error": "Refresh request must be a JSON object"}), 400
        category = payload.get("category", config["categories"][0])
        day_value = payload.get("day", True)
        if isinstance(day_value, bool):
            day = day_value
        elif isinstance(day_value, str) and day_value.lower() in ("true", "false"):
            day = day_value.lower() == "true"
        else:
            return jsonify({"error": "day must be true or false"}), 400
        if category not in config["categories"]:
            return jsonify({"error": "Unknown category"}), 400
        if not REFRESH_LOCK.acquire(blocking=False):
            return jsonify({"error": "A feed refresh is already in progress"}), 409
        db = None
        try:
            db = get_db()
            extractor = Extractor(config, db, DATA_DIR / "raw", DATA_DIR / "logs")
            result = extractor.extract_category(category, day, max_pages=min(int(config.get("web_max_pages", 3)), 5))
            if not result.get("success", True):
                return jsonify({"error": result.get("error") or "Feed refresh failed", "result": result}), 502
            return jsonify({"message": "Refresh completed", "result": result})
        except Exception as exc:
            app.logger.exception("Prediction refresh failed")
            return jsonify({"error": "Refresh failed due to a server error"}), 502
        finally:
            try:
                if db is not None:
                    db.close()
            finally:
                REFRESH_LOCK.release()

    @app.get("/health")
    def health():
        return jsonify({"status": "ok"})

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "5000")), debug=False)
