import pytest

from parser import parse_payload


def test_known_empty_category_list_is_a_valid_empty_feed():
    assert parse_payload({"AppResult": []}, "Football", 0, True, "raw") == []


def test_unknown_json_object_is_not_mistaken_for_empty_feed():
    with pytest.raises(ValueError, match="Unsupported API JSON shape"):
        parse_payload({"unexpected": "schema"}, "Football", 0, True, "raw")


def test_known_category_with_empty_coupons_is_a_valid_empty_feed():
    assert parse_payload(
        [{"Name": "Football", "Coupons": []}],
        "Football", 0, True, "raw"
    ) == []


def test_malformed_nested_category_entries_are_rejected():
    with pytest.raises(ValueError, match="Invalid category entry"):
        parse_payload([{"Name": "Football"}], "Football", 0, True, "raw")
    with pytest.raises(ValueError, match="Invalid category entry"):
        parse_payload([{}], "Football", 0, True, "raw")
    with pytest.raises(ValueError, match="Invalid category entry"):
        parse_payload(["not-a-category"], "Football", 0, True, "raw")


def test_malformed_coupon_and_match_entries_are_rejected():
    with pytest.raises(ValueError, match="Coupons must be an array"):
        parse_payload([{"Coupons": {"unexpected": "object"}}], "Football", 0, True, "raw")
    with pytest.raises(ValueError, match="Invalid coupon entry"):
        parse_payload([{"Coupons": ["not-a-coupon"]}], "Football", 0, True, "raw")
    with pytest.raises(ValueError, match="Matches must be an object or array"):
        parse_payload([{"Coupons": [{"Matches": "not-a-list"}]}], "Football", 0, True, "raw")
    with pytest.raises(ValueError, match="Invalid match entry"):
        parse_payload([{"Coupons": [{"Matches": ["not-a-match"]}]}], "Football", 0, True, "raw")
