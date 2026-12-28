"""Exercise the bundled collector with in-process responses only."""
from contextlib import redirect_stderr, redirect_stdout
import io
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[2] / "skills/longbridge-earnings/scripts/collect.py"
SPEC = importlib.util.spec_from_file_location("earnings_collect", SCRIPT)
collector = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(collector)

END = 1774915200
STATEMENT = {"list": {"IS": {"indicators": [{"accounts": [{"field": "Revenue", "values": [
    {"period": "Q1", "year": 2026, "value": "1234567.8945", "fp_end": END},
    {"period": "Q4", "year": 2025, "value": 0},
]}]}]}}}
CONSENSUS = {"list": [{"fp_end": END, "fiscal_year": 2026, "fiscal_period": "Q1",
                       "details": [{"actual": "0.0075", "estimate": "0.0083"}]}]}
PRIVATE = "synthetic-account-marker"


def response(argv, **kwargs):
    data = {"financial-report": STATEMENT, "consensus": CONSENSUS, "news": [],
            "quote": {"symbol": "9988.HK", "last": "11.5"}}.get(argv[1], {})
    return subprocess.CompletedProcess(argv, 0, json.dumps(data), "CLI update available")


class Collector(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.enterContext(patch.object(tempfile, "tempdir", tmp.name))
        self.enterContext(patch.object(collector.shutil, "which", return_value="synthetic-cli"))
        self.calls = self.enterContext(patch.object(collector.subprocess, "run", side_effect=response))

    def collect(self, *args):
        out = io.StringIO()
        with patch.object(sys, "argv", [str(SCRIPT), *args]), redirect_stdout(out), redirect_stderr(out):
            collector.main()
        text = out.getvalue()
        path = next(row for row in text.splitlines() if row.startswith("RAW_DIR: "))[9:].split("  (")[0]
        self.assertEqual(Path(path).parent, self.root)
        return Path(path), text

    def test_full_digest_keeps_periods_and_reported_precision_and_uses_one_call_per_source(self):
        folder, text = self.collect("09988.HK", "--full")
        self.assertEqual(len(list(folder.glob("*.json"))), 16)
        self.assertEqual(self.calls.call_count, 16)
        for args, kwargs in self.calls.call_args_list:
            self.assertEqual(args[0][0], "longbridge")
            self.assertEqual(args[0][-2:], ["--format", "json"])
            self.assertIn("9988.HK", args[0])
            self.assertTrue(kwargs["capture_output"])
            self.assertFalse(kwargs.get("shell", False))
            self.assertGreater(kwargs["timeout"], 0)
        self.assertEqual(json.loads((folder / "is_qf.json").read_text()), STATEMENT)
        for expected in ['"fp_end":1774915200', '"year":2026', '"value":"1234567.8945"', '"value":0',
                         '"actual":"0.0075"', '"estimate":"0.0083"']:
            self.assertIn(expected, text)
        self.assertNotIn("update available", text)

    def test_repeat_failure_does_not_resurrect_an_old_quote_or_reveal_stderr(self):
        first, _ = self.collect("9988.HK")
        self.calls.reset_mock()
        self.calls.side_effect = lambda argv, **kwargs: subprocess.CompletedProcess(argv, 1, "", PRIVATE)
        second, text = self.collect("9988.HK")
        self.assertNotEqual(first, second)
        self.assertTrue((first / "quote.json").is_file())
        self.assertFalse((second / "quote.json").exists())
        self.assertNotIn(PRIVATE, text)
        self.assertNotIn("11.5", text)
        self.assertEqual(self.calls.call_count, 10)
        for f in second.iterdir():
            self.assertNotIn(PRIVATE, f.read_text(encoding="utf-8"))

    def test_empty_quarter_falls_back_to_semiannual_once_without_relabeling_it(self):
        def empty(args, **kwargs):
            if "qf" in args:
                return subprocess.CompletedProcess(args, 0, json.dumps({"list": listing}), "")
            return response(args, **kwargs)
        self.calls.side_effect = empty
        for listing in [{}, [], {"IS": {"indicators": []}}]:
            self.calls.reset_mock()
            folder, text = self.collect("600519.SH")
            self.assertEqual(self.calls.call_count, 11)
            self.assertEqual(json.loads((folder / "is_qf.json").read_text())["list"], listing)
            self.assertEqual(json.loads((folder / "is_saf.json").read_text()), STATEMENT)
            self.assertIn("semiannual", text)
            self.assertNotIn("last 8 quarters", text)

    def test_invalid_or_unreadable_responses_fail_per_section_without_echoing_data(self):
        for bad in [subprocess.TimeoutExpired(["cmd", PRIVATE], 1), OSError(PRIVATE),
                    subprocess.CompletedProcess([], 0, PRIVATE, ""),
                    subprocess.CompletedProcess([], 0, '["bad schema"]', "")]:
            self.calls.reset_mock()
            self.calls.side_effect = bad if isinstance(bad, Exception) else lambda *args, **kwargs: bad
            _, text = self.collect("AAPL.US")
            self.assertNotIn(PRIVATE, text)
            self.assertIn("N/A", text)
            self.assertEqual(self.calls.call_count, 10)

    def test_rejects_path_components_and_flags_before_starting_the_cli(self):
        for symbol in ["../file", "--help", "a/b.SH", " "]:
            with self.assertRaises(SystemExit) as raised:
                self.collect(symbol)
            self.assertEqual(raised.exception.code, 2)
        self.calls.assert_not_called()
