import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Dict, Iterable, List


WIN_STATUS = {"won", "win", "winner", "successful", "yes", "1", "true"}
LOSS_STATUS = {"lost", "loss", "loser", "failed", "no", "0", "false"}
VOID_STATUS = {"void", "push", "draw no bet", "refunded", "cancelled", "canceled", "postponed"}
PENDING_STATUS = {"pending", "live", "in progress", "upcoming", "open", "not settled"}


def normalized(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "").strip().lower())


def classify_status(status: object) -> str:
    value = normalized(status)
    if not value:
        return "unresolved"
    if value in VOID_STATUS:
        return "void"
    if value in PENDING_STATUS:
        return "pending"
    if value in WIN_STATUS:
        return "won"
    if value in LOSS_STATUS:
        return "lost"
    if any(word in value for word in ("cancel", "postpone", "void", "refund")):
        return "void"
    return "unresolved"


def market_settlement(selection: object, home_score: object, away_score: object) -> str:
    try:
        home = int(str(home_score).strip())
        away = int(str(away_score).strip())
    except (ValueError, TypeError):
        return "unresolved"
    market = normalized(selection)
    if not market:
        return "unresolved"
    if "over " in market or re.match(r"^over\s*[.0-9]", market):
        match = re.search(r"(\d+(?:\.\d+)?)", market)
        if not match:
            return "unresolved"
        threshold = float(match.group(1))
        # Quarter-goal Asian lines split the stake across two outcomes; this
        # binary ledger cannot represent half wins/losses, so leave them
        # unresolved rather than reporting a false full result.
        if (threshold * 2) % 1:
            return "unresolved"
        total = home + away
        if total == threshold and threshold.is_integer():
            return "void"
        return "won" if total > threshold else "lost"
    if "under " in market or re.match(r"^under\s*[.0-9]", market):
        match = re.search(r"(\d+(?:\.\d+)?)", market)
        if not match:
            return "unresolved"
        threshold = float(match.group(1))
        if (threshold * 2) % 1:
            return "unresolved"
        total = home + away
        if total == threshold and threshold.is_integer():
            return "void"
        return "won" if total < threshold else "lost"
    if "draw no bet" in market:
        # A draw refunds a draw-no-bet stake; otherwise only the named side wins.
        if home == away:
            return "void"
        if "away" in market or market.startswith("2 "):
            return "won" if away > home else "lost"
        if "home" in market or market.startswith("1 "):
            return "won" if home > away else "lost"
        return "unresolved"
    if "double chance" in market or market in ("1x", "x2", "12"):
        if "1x" in market:
            return "won" if home >= away else "lost"
        if "x2" in market:
            return "won" if away >= home else "lost"
        if "12" in market:
            return "won" if home != away else "lost"
        if "home or draw" in market:
            return "won" if home >= away else "lost"
        if "draw or away" in market:
            return "won" if away >= home else "lost"
        if "home or away" in market:
            return "won" if home != away else "lost"
        return "unresolved"
    if "both teams" in market or "both team" in market or "btts" in market or market in ("gg", "ng"):
        both_scored = home > 0 and away > 0
        is_no = (
            market in ("ng", "btts no", "btts - no", "btts: no")
            or re.search(r"\\b(no|not)\\b", market) is not None
        )
        predicted_yes = not is_no
        return "won" if both_scored == predicted_yes else "lost"
    if market in ("1", "home", "home win") or market.startswith("1 ") or "home win" in market:
        return "won" if home > away else "lost"
    if market in ("2", "away", "away win") or market.startswith("2 ") or "away win" in market:
        return "won" if away > home else "lost"
    if market in ("x", "draw") or "draw" in market:
        return "won" if home == away else "lost"
    if "correct score" in market:
        match = re.search(r"(\d+)\s*[-:]\s*(\d+)", market)
        if match:
            return "won" if (home, away) == (int(match.group(1)), int(match.group(2))) else "lost"
    return "unresolved"


def odds_number(value: object):
    try:
        number = float(str(value).replace(",", "."))
        return number if number > 0 else None
    except (ValueError, TypeError):
        return None


def odds_range(value: object) -> str:
    odds = odds_number(value)
    if odds is None:
        return "Unknown"
    if odds < 1.5:
        return "<1.50"
    if odds < 2:
        return "1.50-1.99"
    if odds < 3:
        return "2.00-2.99"
    if odds < 5:
        return "3.00-4.99"
    return "5.00+"


def summarize(rows: Iterable[Dict]) -> Dict:
    rows = list(rows)
    counts = defaultdict(int)
    odds = []
    for row in rows:
        status_result = classify_status(row.get("status"))
        if status_result == "unresolved":
            status_result = market_settlement(
                row.get("selection"),
                row.get("home_score"),
                row.get("away_score"),
            )
        counts[status_result] += 1
        value = odds_number(row.get("odds"))
        if value is not None:
            odds.append(value)
    wins = counts["won"]
    losses = counts["lost"]
    denominator = wins + losses
    return {
        "total": len(rows),
        "settled": sum(counts[k] for k in ("won", "lost", "void")),
        "wins": wins,
        "losses": losses,
        "voids": counts["void"],
        "pending": counts["pending"],
        "unresolved": counts["unresolved"],
        "win_percentage": round(wins / denominator * 100, 2) if denominator else None,
        "loss_percentage": round(losses / denominator * 100, 2) if denominator else None,
        "average_odds": round(sum(odds) / len(odds), 3) if odds else None,
    }


def write_csv(path: Path, fieldnames: List[str], rows: Iterable[Dict]):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def generate_reports(db, report_dir: Path):
    report_dir.mkdir(parents=True, exist_ok=True)
    rows = db.rows("predictions")
    overall = summarize(rows)
    (report_dir / "overall.json").write_text(json.dumps(overall, indent=2), encoding="utf-8")

    groups = ("api_category", "selection")
    for key in groups:
        grouped = defaultdict(list)
        for row in rows:
            grouped[str(row.get(key) or "Unknown")].append(row)
        report = {name: summarize(group) for name, group in grouped.items()}
        (report_dir / f"by_{key}.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    odds_groups = defaultdict(list)
    recent = []
    for row in rows:
        odds_groups[odds_range(row.get("odds"))].append(row)
        date = str(row.get("match_date") or row.get("coupon_date") or "")
        if re.match(r"\d{4}-", date):
            recent.append(row)
    (report_dir / "by_odds_range.json").write_text(
        json.dumps({name: summarize(group) for name, group in odds_groups.items()}, indent=2),
        encoding="utf-8",
    )
    (report_dir / "recent.json").write_text(json.dumps(summarize(recent), indent=2), encoding="utf-8")

    unresolved = [r for r in rows if classify_status(r.get("status")) == "unresolved"]
    write_csv(report_dir / "unresolved.csv",
              ["api_category", "coupon_id", "match_id", "home", "away", "selection",
               "odds", "status", "home_score", "away_score"],
              unresolved)
    write_csv(report_dir / "predictions.csv",
              ["category", "api_category", "coupon_id", "coupon_name", "match_id", "home",
               "away", "league", "match_date", "match_time", "selection", "odds", "status",
               "home_score", "away_score", "api_page", "api_day", "raw_ref"],
              rows)
    (report_dir / "predictions.json").write_text(
        json.dumps(rows, indent=2, ensure_ascii=False, default=str), encoding="utf-8"
    )
    return overall
