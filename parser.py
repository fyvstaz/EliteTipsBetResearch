from typing import Any, Dict, Iterable, List
from decryptor import decrypt_aes_cbc


def _dict(value: Any) -> Dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _items(value: Any) -> Iterable[Dict[str, Any]]:
    if isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                yield item


def first(payload: Dict[str, Any], *names: str) -> Any:
    for name in names:
        if name in payload:
            return payload[name]
    low = {str(k).lower(): v for k, v in payload.items()}
    for name in names:
        if name.lower() in low:
            return low[name.lower()]
    return None


def decrypt_fields(record: Dict[str, Any], fields: Iterable[str]) -> Dict[str, Any]:
    out = dict(record)
    for field in fields:
        value = first(record, field)
        if value is not None:
            plaintext, success = decrypt_aes_cbc(value)
            out[field] = plaintext
            out[f"{field}_encrypted"] = value
            out[f"{field}_decryption_success"] = success
    return out


def parse_payload(payload: Any, category: str, page: int, day: bool, raw_ref: str) -> List[Dict[str, Any]]:
    """Normalize known and plausible JSON shapes into coupon/match records."""
    if isinstance(payload, dict):
        root = first(payload, "AppResult", "Result", "Data", "Categories", "CategoryList", "CategoriesList")
        if isinstance(root, (dict, list)):
            payload = root

    categories: List[Any]
    if isinstance(payload, list):
        categories = payload
    elif isinstance(payload, dict):
        category_list = first(payload, "categories", "Categories", "CategoryList",
                              "Coupons", "CouponList", "AppResult")
        if isinstance(category_list, list):
            categories = category_list
        elif not payload:
            # Preserve the existing API contract: an empty object is a valid
            # empty feed, unlike a non-empty object with an unknown schema.
            categories = []
        elif any(name.lower() in {str(key).lower() for key in payload}
                 for name in ("Coupons", "CouponList", "Matches", "MatchList", "Coupon", "Match")):
            categories = [payload]
        else:
            raise ValueError(
                "Unsupported API JSON shape: expected a category, coupon, match, or category list"
            )
    else:
        raise ValueError(
            f"Unsupported API JSON type: expected object or array, received {type(payload).__name__}"
        )

    records: List[Dict[str, Any]] = []
    for category_obj in categories:
        if not isinstance(category_obj, dict):
            raise ValueError(
                f"Invalid category entry: expected object, received {type(category_obj).__name__}"
            )
        structural_keys = {
            "coupons", "couponlist", "coupon", "matches", "matchlist", "match"
        }
        if category_obj and not any(str(key).lower() in structural_keys for key in category_obj):
            raise ValueError("Invalid category entry: no coupon or match collection found")
        cat_name = first(category_obj, "Name", "CategoryName", "name")
        if cat_name is not None:
            cat_dec, cat_decrypted = decrypt_aes_cbc(cat_name)
            if not cat_decrypted:
                cat_dec = category
        else:
            cat_dec = category
        coupons = first(category_obj, "Coupons", "CouponList", "coupons")
        if coupons is None:
            coupons = [category_obj] if first(category_obj, "Coupon", "coupon", "Matches", "matches") is not None else []
        elif not isinstance(coupons, list):
            raise ValueError("Invalid category entry: Coupons must be an array")
        if any(not isinstance(item, dict) for item in coupons):
            raise ValueError("Invalid coupon entry: expected an object")
        for coupon_obj in coupons:
            coupon_dec = decrypt_fields(coupon_obj, ("Name", "Date", "Information"))
            coupon_id = first(coupon_obj, "Id", "ID", "CouponId", "couponId")
            matches = first(coupon_obj, "Matches", "MatchList", "matches", "Match", "match")
            if isinstance(matches, dict):
                matches = [matches]
            if matches is not None and not isinstance(matches, list):
                raise ValueError("Invalid coupon entry: Matches must be an object or array")
            if isinstance(matches, list) and any(not isinstance(item, dict) for item in matches):
                raise ValueError("Invalid match entry: expected an object")
            for match_obj in _items(matches):
                match_dec = decrypt_fields(match_obj, (
                    "Home", "Visitor", "Bet", "Rate", "Status", "Date", "Time",
                    "League", "HomeScore", "VisitorScore"
                ))
                records.append({
                    "category": cat_dec or category,
                    "api_category": category,
                    "coupon_id": str(coupon_id) if coupon_id is not None else None,
                    "coupon_name": coupon_dec.get("Name"),
                    "coupon_date": coupon_dec.get("Date"),
                    "coupon_information": coupon_dec.get("Information"),
                    "match_id": str(first(match_obj, "Id", "ID", "MatchId", "matchId", "PublicRow")) if first(match_obj, "Id", "ID", "MatchId", "matchId", "PublicRow") is not None else None,
                    "home": match_dec.get("Home"),
                    "away": match_dec.get("Visitor"),
                    "league": match_dec.get("League"),
                    "match_date": match_dec.get("Date"),
                    "match_time": match_dec.get("Time"),
                    "selection": match_dec.get("Bet"),
                    "odds": match_dec.get("Rate"),
                    "status": match_dec.get("Status"),
                    "home_score": match_dec.get("HomeScore"),
                    "away_score": match_dec.get("VisitorScore"),
                    "api_page": page,
                    "api_day": day,
                    "raw_ref": raw_ref,
                    "original": match_obj,
                })
    return records

