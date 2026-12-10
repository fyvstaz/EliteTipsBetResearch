import argparse
import json
from pathlib import Path

from configuration import load_config as load_merged_config
from database import Database
from extractor import Extractor
from performance import generate_reports


ROOT = Path(__file__).resolve().parent


def load_config(path: Path) -> dict:
    return load_merged_config(path, ROOT / "config.example.json", require_runtime=True)


def main():
    parser = argparse.ArgumentParser(description="Elite Tips Bet public-data research extractor")
    parser.add_argument("--config", default=ROOT / "config.json", type=Path)
    parser.add_argument("--category", action="append", help="Category to extract; repeatable")
    parser.add_argument("--day", choices=("true", "false", "both"), default="both")
    parser.add_argument("--max-pages", type=int)
    parser.add_argument("--report-only", action="store_true")
    args = parser.parse_args()

    config = load_config(args.config)
    data_dir = ROOT / "data"
    db = Database(data_dir / "database" / "research.sqlite")
    results = []
    if not args.report_only:
        extractor = Extractor(config, db, data_dir / "raw", ROOT / "logs")
        categories = args.category or config["categories"]
        days = (True, False) if args.day == "both" else (args.day == "true",)
        max_pages = args.max_pages or config.get("max_pages", 500)
        for category in categories:
            for day in days:
                result = extractor.extract_category(category, day, max_pages)
                results.append(result)
                print(json.dumps(result, ensure_ascii=False))
    overall = generate_reports(db, ROOT / "reports")
    db.close()
    print(json.dumps({"overall": overall, "extraction": results}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
