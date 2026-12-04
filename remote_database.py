import os
import requests


class RemoteDatabase:
    """Server-side adapter for the private EliteTips Supabase storage bridge."""

    def __init__(self):
        self.url = os.environ["ELITE_STORAGE_BRIDGE_URL"].rstrip("/")
        self.token = os.environ["ELITE_STORAGE_TOKEN"]
        self.session = requests.Session()

    def _call(self, action, **payload):
        response = self.session.post(
            self.url,
            json={"action": action, **payload},
            headers={"x-elite-token": self.token, "Accept": "application/json"},
            timeout=90,
        )
        if not response.ok:
            try:
                detail = response.json()
            except ValueError:
                detail = response.text[:500]
            raise RuntimeError(f"Supabase storage bridge {response.status_code}: {detail}")
        result = response.json()
        if "error" in result:
            raise RuntimeError(result["error"])
        return result

    def health(self):
        return self._call("health")

    def close(self):
        self.session.close()

    def save_raw(self, category, day, page, retrieved_at, http_status,
                 response_time_ms, sha256, json_text, error=""):
        result = self._call(
            "save_raw", category=category, day=bool(day), page=page,
            retrieved_at=retrieved_at, http_status=http_status,
            response_time_ms=response_time_ms, sha256=sha256,
            json_text=json_text, error=error,
        )
        return result["history_id"]

    def insert_predictions(self, records, retrieved_at, seen_at=None):
        return self._call(
            "insert_predictions", records=list(records),
            retrieved_at=retrieved_at, seen_at=seen_at or retrieved_at,
        )

    def reconcile_predictions(self, category, day, started_at):
        result = self._call(
            "reconcile_predictions", category=category,
            day=bool(day), started_at=started_at,
        )
        return int(result.get("stale_marked", 0))

    def mark_raw_error(self, history_id, category, day, page, error):
        return self._call(
            "mark_raw_error", history_id=history_id, category=category,
            day=bool(day), page=page, error=error,
        )

    def latest_successful_raw_retrieval(self, category, day):
        result = self._call(
            "latest_successful_raw_retrieval", category=category, day=bool(day)
        )
        return result.get("latest")

    def rows(self, table):
        result = self._call("rows", table=table)
        return result.get("rows", [])
