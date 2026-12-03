import json
import os
from pathlib import Path
from flask import Flask, jsonify, render_template, request

from database import Database
from extractor import Extractor
from performance import classify_status, market_settlement

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = Path(os.environ.get("ELITE_CONFIG", ROOT / "config.json"))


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
    return Database(ROOT / "data" / "database" / "research.sqlite")


def create_app():
    app = Flask(__name__)
    config = load_config()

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
            latest = db.latest_successful_raw_retrieval(category, day)
        finally:
            db.close()
        selected = [
            row for row in rows
            if row.get("api_category") == category and bool(row.get("api_day")) == day
        ]
        selected.sort(key=lambda row: (str(row.get("match_date") or ""), str(row.get("match_time") or "")))
        fields = (
            "category", "api_category", "coupon_id", "coupon_name", "coupon_date",
            "match_id", "home", "away", "league", "match_date", "match_time",
            "selection", "odds", "status", "home_score", "away_score", "retrieved_at", "is_stale"
        )
        clean = []
        for row in selected:
            item = {key: row.get(key) for key in fields}
            item["display_date"] = row.get("match_date") or row.get("coupon_date")
            outcome = classify_status(row.get("status"))
            has_score = row.get("home_score") not in (None, "") and row.get("away_score") not in (None, "")
            if outcome == "unresolved" or (outcome == "pending" and has_score):
                outcome = market_settlement(row.get("selection"), row.get("home_score"), row.get("away_score"))
            item["result_status"] = outcome
            item["result_label"] = {
                "won": "WON", "lost": "LOST", "void": "VOID",
                "pending": "PENDING", "unresolved": "RESULT UNAVAILABLE",
            }.get(outcome, "RESULT UNAVAILABLE")
            item["score"] = (
                f'{row.get("home_score")} - {row.get("away_score")}'
                if row.get("home_score") not in (None, "") and row.get("away_score") not in (None, "")
                else None
            )
            clean.append(item)
        return jsonify({"category": category, "day": day, "count": len(clean), "updated_at": latest, "predictions": clean})

    @app.post("/api/refresh")
    def refresh():
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify({"error": "A JSON object is required"}), 400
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
        db = get_db()
        try:
            extractor = Extractor(config, db, ROOT / "data" / "raw", ROOT / "logs")
            result = extractor.extract_category(category, day, max_pages=min(int(config.get("web_max_pages", 3)), 5))
        except Exception as exc:
            app.logger.exception("Prediction refresh failed")
            return jsonify({"error": f"Refresh failed: {type(exc).__name__}: {exc}"}), 502
        finally:
            db.close()
        if result.get("failed_pages") or not result.get("completed"):
            return jsonify({
                "error": "Upstream refresh was incomplete or failed; saved data was not reconciled.",
                "result": result,
            }), 502
        return jsonify({"message": "Refresh completed", "result": result})

    @app.get("/health")
    def health():
        return jsonify({"status": "ok"})

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "5000")), debug=False)
