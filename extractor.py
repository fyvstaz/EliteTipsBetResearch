import hashlib
import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any

import requests

from database import Database
from parser import parse_payload


class Extractor:
    def __init__(self, config: Dict[str, Any], db: Database, raw_dir: Path,
                 log_dir: Path):
        self.config = config
        self.db = db
        self.raw_dir = raw_dir
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        log_dir.mkdir(parents=True, exist_ok=True)
        logging.basicConfig(
            filename=log_dir / "extractor.log",
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(message)s",
        )
        self.session = requests.Session()

    def fetch_page(self, category: str, day: bool, page: int) -> Dict[str, Any]:
        url = f"{self.config['base_url'].rstrip('/')}/Mobile/WithPage"
        params = {
            "id": self.config["app_id"],
            "cat": category,
            "day": str(day).lower(),
            "page": page,
        }
        last_error = ""
        for attempt in range(1, self.config.get("max_retries", 3) + 1):
            start = time.monotonic()
            try:
                response = self.session.get(
                    url,
                    params=params,
                    timeout=self.config.get("request_timeout", 30),
                    headers={"Accept": "application/json", "User-Agent": "EliteTipsBetResearch/1.0"},
                )
                elapsed = (time.monotonic() - start) * 1000
                content = response.text
                response.raise_for_status()
                try:
                    payload = response.json()
                    parse_error = ""
                except requests.JSONDecodeError as exc:
                    payload = None
                    parse_error = f"Invalid JSON response: {type(exc).__name__}"
                    logging.warning("Invalid JSON for %s page=%d: %s", category, page, parse_error)
                return {
                    "payload": payload,
                    "text": content,
                    "status": response.status_code,
                    "elapsed": elapsed,
                    "error": parse_error,
                    "json_received": not bool(parse_error),
                }
            except requests.RequestException as exc:
                elapsed = (time.monotonic() - start) * 1000
                last_error = f"{type(exc).__name__}: {exc}"
                logging.warning("Attempt %d failed: %s", attempt, last_error)
                if attempt < self.config.get("max_retries", 3):
                    time.sleep(2 ** (attempt - 1))
        return {"payload": None, "text": "", "status": 0, "elapsed": elapsed, "error": last_error, "json_received": False}

    def extract_category(self, category: str, day: bool, max_pages: int = 500) -> Dict[str, Any]:
        started_at = datetime.now(timezone.utc).isoformat()
        seen_page_signatures = set()
        pages_reached_end = False
        pages = 0
        records = 0
        errors = []
        for page in range(max_pages):
            result = self.fetch_page(category, day, page)
            pages += 1
            retrieved_at = datetime.now(timezone.utc).isoformat()
            text = result["text"]
            digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
            safe_category = "".join(c if c.isalnum() else "_" for c in category)
            capture_stamp = retrieved_at.replace(":", "").replace("-", "")
            raw_path = self.raw_dir / safe_category / ("true" if day else "false") / f"page_{page}_{capture_stamp}_{digest[:12]}.json"
            raw_path.parent.mkdir(parents=True, exist_ok=True)
            raw_path.write_text(text, encoding="utf-8")
            raw_ref = str(raw_path)
            # Persist every fetched page, including a repeated page that terminates
            # pagination, so the raw-response audit trail records what was received.
            raw_capture_id = self.db.save_raw(
                category, day, page, retrieved_at, result["status"],
                result["elapsed"], digest, text, result["error"]
            )

            if result["error"]:
                errors.append({"page": page, "error": result["error"], "http_status": result["status"]})
                logging.error("Refresh failed for %s day=%s page=%d: %s", category, day, page, result["error"])
                break

            if result.get("json_received", result["payload"] is not None):
                signature = hashlib.sha256(
                    json.dumps(result["payload"], sort_keys=True, ensure_ascii=False).encode("utf-8")
                ).hexdigest()
                if signature in seen_page_signatures:
                    logging.info("Repeated page for %s day=%s page=%d", category, day, page)
                    pages_reached_end = True
                    break
                seen_page_signatures.add(signature)
            if result.get("json_received", result["payload"] is not None):
                try:
                    parsed = parse_payload(result["payload"], category, page, day, raw_ref)
                except (TypeError, ValueError) as exc:
                    message = f"Invalid API payload shape: {exc}"
                    errors.append({"page": page, "error": message, "http_status": result["status"]})
                    logging.error("Refresh failed for %s day=%s page=%d: %s", category, day, page, message)
                    # The raw response is already preserved. Do not turn an
                    # unknown schema into a successful empty page.
                    self.db.mark_raw_error(raw_capture_id, category, day, page, message)
                    break
                self.db.insert_predictions(parsed, retrieved_at, seen_at=started_at)
                records += len(parsed)
                if not parsed:
                    pages_reached_end = True
                    break
            else:
                errors.append({"page": page, "error": "No valid JSON payload received", "http_status": result["status"]})
                break
            time.sleep(self.config.get("request_interval", 1.0))
        stale_marked = 0
        if pages_reached_end and not errors:
            stale_marked = self.db.reconcile_predictions(category, day, started_at)
        return {
            "category": category,
            "day": day,
            "pages": pages,
            "records": records,
            "pages_reached_end": pages_reached_end,
            "completed": pages_reached_end and not errors,
            "stale_marked": stale_marked,
            "failed_pages": len(errors),
            "errors": errors,
        }
