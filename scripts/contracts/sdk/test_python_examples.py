"""Pure field checks and the distribution's own published defaults. No runtime SDK imports."""
from datetime import date
from importlib.metadata import metadata
import re
import unittest

from check_python import DOCS, check_calls
from sdk_fields import missing_fields, recent_week


class Examples(unittest.TestCase):
    def test_advertised_defaults(self):
        distribution = metadata("longbridge")
        self.assertEqual(distribution["Version"], "5.8.0")
        table = distribution.get_payload() or distribution["Description"]
        rows = dict(re.findall(r"^\| (LONGBRIDGE_\w+)\s*\|([^|]+)\|", table, re.M))
        for key, default in {
            "LANGUAGE": "en", "HTTP_URL": "https://openapi.longbridge.com",
            "QUOTE_WS_URL": "wss://openapi-quote.longbridge.com/v2",
            "TRADE_WS_URL": "wss://openapi-trade.longbridge.com/v2", "ENABLE_OVERNIGHT": "false",
            "PUSH_CANDLESTICK_MODE": "realtime", "PRINT_QUOTE_PACKAGES": "true", "LOG_PATH": "no logs",
        }.items():
            with self.subTest(key=key):
                self.assertIn("Default: " + chr(96) + default + chr(96), rows["LONGBRIDGE_" + key])
        for locale in ("zh-CN", "zh-HK", "en"):
            self.assertIn(locale, rows["LONGBRIDGE_LANGUAGE"])
        self.assertIn("confirmed", rows["LONGBRIDGE_PUSH_CANDLESTICK_MODE"])

    def test_prices_and_validity(self):
        for kind in ("LO", "ELO", "ALO", "ODD"):
            self.assertEqual(missing_fields(kind, "Day", []), {"submitted_price"})
        self.assertEqual(missing_fields("LIT", "GoodTilDate", []),
                         {"submitted_price", "trigger_price", "expire_date"})
        self.assertEqual(missing_fields("MIT", "Day", []), {"trigger_price"})
        self.assertEqual(missing_fields("MO", "Day", []), set())
        self.assertEqual(missing_fields("LIT", "Day", ["submitted_price", "trigger_price"]), set())

    def test_trailing(self):
        for kind, field in [("TSLPAMT", "trailing_amount"), ("TSLPPCT", "trailing_percent")]:
            self.assertEqual(missing_fields(kind, "Day", []), {"limit_offset", field})
            for level in [-5, 5]:
                self.assertEqual(missing_fields(kind, "Day", [], limit_depth_level=level), {field})
        for invalid in [-6, 6, 0.5, False]:
            with self.assertRaises(ValueError):
                missing_fields("TSLPAMT", "Day", [], limit_depth_level=invalid)
        self.assertEqual(missing_fields("TSMAMT", "Day", []), {"trailing_amount"})
        self.assertEqual(missing_fields("TSMPCT", "Day", []), {"trailing_percent"})

    def test_non_null_and_bounded_examples(self):
        for call in ["ctx.trades('700.HK', 1001)", "ctx.trades('700.HK', 0)",
                     "ctx.submit_order(order_type=OrderType.LO, time_in_force=TimeInForceType.Day)",
                     "ctx.submit_order(order_type=OrderType.LIT, time_in_force=TimeInForceType.Day,"
                     "submitted_price=Decimal(99), trigger_price=None)"]:
            with self.assertRaises(ValueError):
                check_calls(call)
        check_calls("ctx.trades('700.HK', 1000)")

    def test_short_calendar_window_and_cache(self):
        self.assertEqual(recent_week(date(2024, 3, 1)), (date(2024, 2, 24), date(2024, 3, 1)))
        self.assertEqual(recent_week(date(2026, 1, 1))[0], date(2025, 12, 26))
        doc = (DOCS / "quote-context.md").read_text(encoding="utf8")
        self.assertIn("recent_week(date.today())", doc)
        cache = doc.split("## Realtime Cache", 1)[1].split("\n##", 1)[0]
        subscriptions = set()
        for name, symbol, period in re.findall(
                r'ctx\.(subscribe_candlesticks|realtime_candlesticks)\("([^"]+)", (Period\.\w+)', cache):
            if name == "subscribe_candlesticks":
                subscriptions.add((symbol, period))
            else:
                self.assertIn((symbol, period), subscriptions)
        self.assertTrue(subscriptions)
        self.assertIn("ctx.realtime_candlesticks(", cache)
