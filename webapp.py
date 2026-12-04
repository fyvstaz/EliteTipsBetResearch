import json
import os
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from flask import Flask, jsonify, render_template, request

from database import Database
from extractor import Extractor
from performance import classify_status, market_settlement
from prediction_engine import predict_match

ROOT = Path(__file__).resolve().parent

LAGOS_TZ = ZoneInfo("Africa/Lagos")


def _lagos_today():
    return datetime.now(LAGOS_TZ).date()


def _normalize_feed_date(value):
    text_value = str(value or "").strip()
    if not text_value:
        return None
    # ISO datetime/date values are common; try the date prefix first.
    candidates = [text_value[:10], text_value]
    # Nigerian feed dates are interpreted day-first before US month-first.
    formats = ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%m/%d/%Y", "%d-%m-%Y",
               "%m-%d-%Y", "%Y/%m/%d", "%d %b %Y", "%d %B %Y")
    for candidate in candidates:
        for date_format in formats:
            try:
                return datetime.strptime(candidate, date_format).date()
            except ValueError:
                pass
    return None

def _is_pending_feed_status(value):
    """Recognize Elite's verified pending marker and ordinary textual statuses.

    In the stored feed, the dca7... image status corresponds to upcoming rows
    whose 0-0 score fields are placeholders. Completed status-image rows carry
    real final scores and remain eligible for historical training.
    """
    status = str(value or "").strip().lower()
    if "dca7ade1-99e5-4ac4-8e74-f4cffe2b387b" in status:
        return True
    return any(token in status for token in ("pending", "upcoming", "not settled", "in progress", "live"))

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
    if os.environ.get("ELITE_STORAGE_BRIDGE_URL") and os.environ.get("ELITE_STORAGE_TOKEN"):
        from remote_database import RemoteDatabase
        return RemoteDatabase()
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
        today = _lagos_today()
        selected = []
        for row in rows:
            if row.get("api_category") != category or bool(row.get("api_day")) != day:
                continue
            fixture_date = _normalize_feed_date(row.get("match_date") or row.get("coupon_date"))
            coupon_date = _normalize_feed_date(row.get("coupon_date"))
            # Elite's "day" flag identifies the coupon/feed date, not necessarily
            # the fixture date. Some same-day coupons contain fixtures dated
            # yesterday (or a future day). Filter the current feed by coupon date
            # while retaining the real fixture date for display.
            if day:
                if coupon_date != today:
                    continue
            else:
                # Historical view is bounded by actual fixture date; missing dates
                # are excluded rather than surfaced as untrustworthy records.
                if fixture_date is None or fixture_date >= today:
                    continue
            selected.append(row)
        selected.sort(key=lambda row: (_normalize_feed_date(row.get("match_date") or row.get("coupon_date")) or date.min, str(row.get("match_time") or "")))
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

    @app.get("/api/our-predictions")
    def our_predictions():
        category = request.args.get("category", config["categories"][0])
        day_value = request.args.get("day", "true").lower()
        if category not in config["categories"]:
            return jsonify({"error": "Unknown category"}), 400
        if day_value not in ("true", "false"):
            return jsonify({"error": "day must be true or false"}), 400
        if day_value == "false":
            return jsonify({"source": "Our Engine", "category": category, "day": False, "count": 0, "updated_at": None, "predictions": [], "notice": "Historical model predictions are not yet archived; no retroactive picks are generated."})
        if category in ("Basketball Tips", "Tennis Tips"):
            return jsonify({"source": "Our Engine", "category": category, "day": True, "count": 0, "updated_at": None, "predictions": [], "notice": "The current independent model is football-only."})
        db = get_db()
        try:
            rows = db.rows("predictions")
            latest = db.latest_successful_raw_retrieval(category, True)
        finally:
            db.close()
        def parse_day(value):
            parsed = _normalize_feed_date(value)
            return parsed.isoformat() if parsed else ""
        history, seen_history = [], set()
        for row in rows:
            # Train only on the historical feed, never on current-coupon rows.
            if bool(row.get("api_day")) or row.get("api_category") in ("Basketball Tips", "Tennis Tips"):
                continue
            hs, aw = row.get("home_score"), row.get("away_score")
            date_value = parse_day(row.get("match_date") or row.get("coupon_date"))
            if hs in (None, "") or aw in (None, "") or not date_value or _is_pending_feed_status(row.get("status")):
                continue
            try:
                float(hs); float(aw)
            except (TypeError, ValueError):
                continue
            key = (str(row.get("league") or "").casefold(), str(row.get("home") or "").casefold(), str(row.get("away") or "").casefold(), date_value, str(hs), str(aw))
            if key in seen_history:
                continue
            seen_history.add(key)
            history.append({"home": row.get("home"), "away": row.get("away"), "league": row.get("league"), "home_score": hs, "away_score": aw, "date": date_value})
        # Fixture date, not coupon date, defines the engine's upcoming slate.
        # Elite marks unplayed fixtures with a status-image URL and placeholder 0-0
        # scores; treating those placeholders as final scores erased every candidate.
        targets = [
            row for row in rows
            if row.get("api_category") == category
            and bool(row.get("api_day"))
            and (_normalize_feed_date(row.get("match_date") or row.get("coupon_date")) or date.min) >= _lagos_today()
            and row.get("home") and row.get("away")
            and not row.get("is_stale")
            and _is_pending_feed_status(row.get("status"))
        ]
        targets.sort(key=lambda row: (parse_day(row.get("match_date") or row.get("coupon_date")), str(row.get("match_time") or "")))
        clean, seen_targets = [], set()
        for row in targets:
            target_date = parse_day(row.get("match_date") or row.get("coupon_date"))
            if not target_date:
                continue
            key = (str(row.get("home")).casefold(), str(row.get("away")).casefold(), target_date, str(row.get("match_time") or ""))
            if key in seen_targets:
                continue
            seen_targets.add(key)
            target_league = str(row.get("league") or "").strip().casefold()
            eligible = [match for match in history if match["date"] < target_date and (not target_league or str(match.get("league") or "").strip().casefold() == target_league)]
            try:
                prediction = predict_match(eligible, str(row["home"]), str(row["away"]))
            except (ValueError, TypeError):
                continue
            best = prediction["top_probability_market"]
            clean.append({
                "category": category, "api_category": category, "match_id": row.get("match_id"), "home": row.get("home"), "away": row.get("away"), "league": row.get("league"),
                "match_date": row.get("match_date"), "coupon_date": row.get("coupon_date"), "display_date": row.get("match_date") or row.get("coupon_date"), "match_time": row.get("match_time"),
                "selection": f'{best["market"]}: {best["selection"]}', "odds": str(best.get("fair_odds") or "—"), "status": "MODEL_ESTIMATE", "result_status": "pending",
                "result_label": f'MODEL · {best["confidence_percent"]:.1f}%', "score": None, "is_stale": False, "coupon_name": None,
                "model_market": best["market"], "model_selection": best["selection"], "probability": best["probability"], "confidence_percent": best["confidence_percent"], "fair_odds": best.get("fair_odds"),
                "sample_quality": prediction["sample_quality"], "home_sample": prediction["home_sample"], "away_sample": prediction["away_sample"], "expected_home_goals": prediction["expected_home_goals"], "expected_away_goals": prediction["expected_away_goals"],
                "model": prediction["model"], "warning": prediction["warning"],
            })
        return jsonify({"source": "Our Engine", "category": category, "day": True, "count": len(clean), "updated_at": latest, "predictions": clean, "notice": "Experimental independent model. Fixture candidates come from the current feed; picks are estimates, not guarantees."})

    @app.post("/api/refresh-scheduled")
    def refresh_scheduled():
        # Private scheduler endpoint: never expose the feed refresh token to the browser.
        expected = os.environ.get("ELITE_REFRESH_TOKEN", "")
        supplied = request.headers.get("X-Refresh-Token", "")
        import hmac
        if not expected or not supplied or not hmac.compare_digest(expected, supplied):
            return jsonify({"error": "Unauthorized"}), 401
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify({"error": "A JSON object is required"}), 400
        category = payload.get("category")
        day = payload.get("day")
        if category not in config["categories"] or not isinstance(day, bool):
            return jsonify({"error": "A configured category and boolean day are required"}), 400
        db = get_db()
        try:
            extractor = Extractor(config, db, ROOT / "data" / "raw", ROOT / "logs")
            # Scheduled full-feed collection gets a deeper page budget than a UI refresh.
            result = extractor.extract_category(category, day, max_pages=min(int(config.get("scheduled_max_pages", 20)), 50))
        except Exception as exc:
            app.logger.exception("Scheduled prediction refresh failed")
            return jsonify({"error": f"Refresh failed: {type(exc).__name__}: {exc}"}), 502
        finally:
            db.close()
        if result.get("failed_pages") or not result.get("completed"):
            return jsonify({"error": "Scheduled upstream refresh incomplete; no reconciliation performed.", "result": result}), 502
        return jsonify({"message": "Scheduled refresh completed", "result": result})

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
        if os.environ.get("ELITE_STORAGE_BRIDGE_URL") and os.environ.get("ELITE_STORAGE_TOKEN"):
            db = get_db()
            try:
                return jsonify(db.health())
            except Exception as exc:
                app.logger.exception("Supabase storage health check failed")
                return jsonify({"status": "degraded", "storage": "unavailable",
                                "error": type(exc).__name__}), 503
            finally:
                db.close()
        return jsonify({"status": "ok", "storage": "local"})

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "5000")), debug=False)
