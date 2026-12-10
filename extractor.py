import hashlib
import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any

import requests

from database import Database
from decryptor import decrypt_aes_cbc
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
        normalized = {str(key).lower(): value for key, value in payload.items()}
        category_list = normalized.get("categorylist")
        if not isinstance(category_list, list):
            return None
        for category in category_list:
            if isinstance(category, dict):
                category_data = {str(key).lower(): value for key, value in category.items()}
                has_next = category_data.get("hasnextpage")
                if isinstance(has_next, bool):
                    return has_next
        return None

    @staticmethod
    def _category_list(payload: Any):
        if not isinstance(payload, dict):
            return None
        normalized = {str(key).lower(): value for key, value in payload.items()}
        category_list = normalized.get("categorylist")
        return category_list if isinstance(category_list, list) else None

    @staticmethod
    def _identity_text(value: Any) -> str:
        if value is None:
            return ""
        plaintext, decrypted = decrypt_aes_cbc(value)
        if decrypted:
            return plaintext.strip()
        return str(value).strip()

    def _validate_category_identity(self, payload: Any, category: str) -> str:
        expected_ids = self.config.get("category_ids")
        expected_id = expected_ids.get(category) if isinstance(expected_ids, dict) else None
        if expected_id is None or str(expected_id).strip() == "":
            return f"No verified source category ID is configured for {category}."

        categories = self._category_list(payload)
        if not categories:
            return "The upstream response did not include category identity."
        if len(categories) != 1 or not isinstance(categories[0], dict):
            return "The upstream response contained an unexpected category set."

        category_data = {
            str(key).lower(): value for key, value in categories[0].items()
        }
        actual_id = self._identity_text(
            category_data.get("id", category_data.get("categoryid"))
        )
        if actual_id != str(expected_id).strip():
            return "The upstream response category ID did not match the configured category."

        source_names = self.config.get("category_source_names", {})
        expected_name = (
            source_names.get(category, category)
            if isinstance(source_names, dict)
            else category
        )
        actual_name = self._identity_text(
            category_data.get("name", category_data.get("categoryname"))
        )
        if actual_name.casefold() != str(expected_name).strip().casefold():
            return "The upstream response category name did not match the configured category."
        return ""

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
            if not error and result["payload"] is not None:
                error = self._validate_category_identity(result["payload"], category)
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

            parsed = parse_payload(result["payload"], category, page, day, raw_ref)
            self.db.insert_predictions(parsed, retrieved_at)
            records += len(parsed)
            has_next = self._has_next_page(result["payload"])
            if has_next is False or (not parsed and has_next is not True):
                pages_reached_end = True
                break
            time.sleep(self.config.get("request_interval", 1.0))
        else:
            error = "The configured page limit was reached before pagination ended."
            logging.error("Refresh incomplete for %s day=%s: %s", category, day, error)
            return {
                "category": category,
                "day": day,
                "pages": pages,
                "records": records,
                "pages_reached_end": False,
                "success": False,
                "error": error,
            }
        return {
            "category": category,
            "day": day,
            "pages": pages,
            "records": records,
            "pages_reached_end": pages_reached_end,
            "success": True,
            "error": "",
        }
