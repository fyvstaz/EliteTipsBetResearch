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
