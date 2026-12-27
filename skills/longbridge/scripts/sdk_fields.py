"""Offline checks for the SDK examples, without constructing a client."""
from collections.abc import Collection
from datetime import date, timedelta


def missing_fields(order_type: str, validity: str, fields: Collection[str],
                   *, limit_depth_level: int = 0) -> set[str]:
    """Conditional fields for the illustrated orders. Not an order eligibility check."""
    if type(limit_depth_level) is not int or not -5 <= limit_depth_level <= 5:
        raise ValueError("Invalid limit_depth_level")
    required = set()
    if order_type in {"LO", "ELO", "ALO", "ODD", "LIT"}:
        required.add("submitted_price")
    if order_type in {"LIT", "MIT"}:
        required.add("trigger_price")
    if order_type in {"TSLPAMT", "TSLPPCT"} and limit_depth_level == 0:
        required.add("limit_offset")
    if order_type in {"TSLPAMT", "TSMAMT"}:
        required.add("trailing_amount")
    if order_type in {"TSLPPCT", "TSMPCT"}:
        required.add("trailing_percent")
    if validity == "GoodTilDate":
        required.add("expire_date")
    return required.difference(fields)


def recent_week(as_of: date) -> tuple[date, date]:
    """Seven calendar dates ending on the supplied date."""
    return as_of - timedelta(days=6), as_of
