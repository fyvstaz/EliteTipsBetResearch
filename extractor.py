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
        last_response = None
        elapsed = 0.0
        for attempt in range(1, self.config.get("max_retries", 3) + 1):
            start = time.monotonic()
            response = None
            try:
                response = self.session.get(
                    url,
                    params=params,
                    timeout=self.config.get("request_timeout", 30),
                    headers={"Accept": "application/json", "User-Agent": "EliteTipsBetResearch/1.0"},
                )
                last_response = response
                elapsed = (time.monotonic() - start) * 1000
                content = response.text
                response.raise_for_status()
                try:
                    payload = response.json()
                except ValueError:
                    return {
                        "payload": None,
                        "text": content,
                        "status": response.status_code,
                        "elapsed": elapsed,
                        "error": "The upstream API returned invalid JSON.",
                    }
                return {
                    "payload": payload,
                    "text": content,
                    "status": response.status_code,
                    "elapsed": elapsed,
                    "error": "",
                }
            except requests.RequestException as exc:
                elapsed = (time.monotonic() - start) * 1000
                last_response = getattr(exc, "response", None) or response
                if last_response is not None and last_response.status_code >= 400:
                    last_error = f"The upstream API returned HTTP {last_response.status_code}."
                else:
                    last_error = f"The upstream request failed ({type(exc).__name__})."
                logging.warning("Attempt %d failed: %s", attempt, last_error)
                if attempt < self.config.get("max_retries", 3):
                    time.sleep(2 ** (attempt - 1))
        return {
            "payload": None,
            "text": last_response.text if last_response is not None else "",
            "status": last_response.status_code if last_response is not None else 0,
            "elapsed": elapsed,
            "error": last_error or "The upstream request failed.",
        }

    @staticmethod
    def _api_error(payload: Any) -> str:
        if isinstance(payload, dict) and payload.get("HasError") is True:
            return str(payload.get("ErrorMessage") or "The upstream API reported an error.")
        if isinstance(payload, list):
            return ""
        if isinstance(payload, dict):
            normalized = {str(key).lower(): value for key, value in payload.items()}
            for key in ("categorylist", "categories", "categorieslist", "couponlist", "coupons"):
                if key in normalized:
                    if isinstance(normalized[key], list):
                        if key == "categorylist":
                            for category in normalized[key]:
                                if not isinstance(category, dict):
                                    return "The upstream API returned an unexpected response shape."
                                category_data = {
                                    str(name).lower(): value for name, value in category.items()
                                }
                                coupon_key = next(
                                    (name for name in ("couponlist", "coupons") if name in category_data),
                                    None,
                                )
                                coupons = category_data.get(coupon_key) if coupon_key else []
                                if coupon_key and not isinstance(coupons, list):
                                    return "The upstream API returned an unexpected response shape."
                                for coupon in coupons or []:
                                    if not isinstance(coupon, dict):
                                        return "The upstream API returned an unexpected response shape."
                                    coupon_data = {
                                        str(name).lower(): value for name, value in coupon.items()
                                    }
                                    match_key = next(
                                        (name for name in ("matchlist", "matches", "match") if name in coupon_data),
                                        None,
                                    )
                                    matches = coupon_data.get(match_key) if match_key else []
                                    if match_key and not isinstance(matches, (list, dict)):
                                        return "The upstream API returned an unexpected response shape."
                        return ""
                    return "The upstream API returned an unexpected response shape."
            for key in ("appresult", "result", "data"):
                if key in normalized:
                    if isinstance(normalized[key], (dict, list)):
                        return ""
                    return "The upstream API returned an unexpected response shape."
        return "The upstream API returned an unexpected response shape."

    @staticmethod
    def _has_next_page(payload: Any):
        if not isinstance(payload, dict):
            return None
        category_list = payload.get("CategoryList")
        if not isinstance(category_list, list):
            return None
        for category in category_list:
            if isinstance(category, dict) and isinstance(category.get("HasNextPage"), bool):
                return category["HasNextPage"]
        return None

    def extract_category(self, category: str, day: bool, max_pages: int = 500) -> Dict[str, Any]:
        if max_pages < 1:
            raise ValueError("max_pages must be at least 1")
        seen_page_signatures = set()
        pages_reached_end = False
        pages = 0
        records = 0
        for page in range(max_pages):
            result = self.fetch_page(category, day, page)
            pages += 1
            retrieved_at = datetime.now(timezone.utc).isoformat()
            text = result["text"]
            digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
            safe_category = "".join(c if c.isalnum() else "_" for c in category)
            raw_path = self.raw_dir / safe_category / ("true" if day else "false") / f"page_{page}.json"
            if text:
                raw_path.parent.mkdir(parents=True, exist_ok=True)
                raw_path.write_text(text, encoding="utf-8")
            raw_ref = str(raw_path)
            error = result["error"]
            if not error and result["payload"] is not None:
                error = self._api_error(result["payload"])
            self.db.save_raw(category, day, page, retrieved_at, result["status"],
                             result["elapsed"], digest, text, error)
            if error or result["payload"] is None:
                logging.error("Refresh failed for %s day=%s page=%d: %s", category, day, page, error)
                return {
                    "category": category,
                    "day": day,
                    "pages": pages,
                    "records": records,
                    "pages_reached_end": False,
                    "success": False,
                    "error": error or "The upstream API returned no usable response.",
                }

            signature = hashlib.sha256(
                json.dumps(result["payload"], sort_keys=True, ensure_ascii=False).encode("utf-8")
            ).hexdigest()
            if signature in seen_page_signatures:
                logging.info("Repeated page for %s day=%s page=%d", category, day, page)
                pages_reached_end = True
                break
            seen_page_signatures.add(signature)

            if result["payload"] is not None:
                parsed = parse_payload(result["payload"], category, page, day, raw_ref)
                self.db.insert_predictions(parsed, retrieved_at)
                records += len(parsed)
                if not parsed:
                    pages_reached_end = True
                    break
                if self._has_next_page(result["payload"]) is False:
                    pages_reached_end = True
                    break
            else:
                pages_reached_end = True
                break
            time.sleep(self.config.get("request_interval", 1.0))
        return {
            "category": category,
            "day": day,
            "pages": pages,
            "records": records,
            "pages_reached_end": pages_reached_end,
            "success": True,
            "error": "",
        }
