#!/usr/bin/env python3
"""collect.py — parallel earnings-data collector for the longbridge-earnings skill.

Usage:
    python3 collect.py <SYMBOL> [--full]      # macOS / Linux
    python  collect.py <SYMBOL> [--full]      # Windows

Fetches all CLI data sources needed for an earnings summary card in ONE
parallel round (instead of ~10 sequential calls), trims the JSON, and prints
a compact digest (~3-4K tokens) to stdout. Raw responses are kept in the
output directory for the full-report path to reuse.

    lite  (default): snapshot, income statement (8Q), consensus, forecast-eps,
                     quote, calc-index, institution-rating, segments, news, kline
    --full extras  : balance sheet, cash flow, filing list, industry valuation,
                     peer compare, rating history

Pure standard library — no jq, no shell, works on Windows / macOS / Linux.
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

TIMEOUT = 60  # seconds per CLI call

# ── CLI plumbing ─────────────────────────────────────────────────────


def die(msg, code):
    print(msg, file=sys.stderr)
    sys.exit(code)


def fetch(out_dir, name, args):
    """Run one CLI call; save raw JSON to <name>.json or error to <name>.err."""
    try:
        proc = subprocess.run(
            ["longbridge", *args, "--format", "json"],
            capture_output=True, text=True, encoding="utf-8", timeout=TIMEOUT,
        )
        if proc.returncode != 0:
            reason = f"CLI exit {proc.returncode}"
        elif not proc.stdout.strip():
            reason = "empty response"
        else:
            data = json.loads(proc.stdout)
            if not isinstance(data, (dict, list)):
                raise ValueError("unexpected JSON")
            (out_dir / f"{name}.json").write_text(proc.stdout, encoding="utf-8")
            return
    except subprocess.TimeoutExpired:
        reason = "CLI timeout"
    except ValueError:
        reason = "invalid CLI JSON"
    except OSError:
        reason = "CLI or file unavailable"
    # Exceptions, stderr and command strings can contain account data.
    (out_dir / f"{name}.err").write_text(reason, encoding="utf-8")


def drop_empty(node):
    """Recursively drop "" / null object values (snapshot noise)."""
    if isinstance(node, dict):
        return {k: drop_empty(v) for k, v in node.items() if v not in ("", None)}
    if isinstance(node, list):
        return [drop_empty(v) for v in node]
    return node


def find_objects(node, key):
    """All dicts anywhere in the tree that contain `key` (jq `.. | objects`)."""
    found = []
    if isinstance(node, dict):
        if key in node:
            found.append(node)
        for v in node.values():
            found.extend(find_objects(v, key))
    elif isinstance(node, list):
        for v in node:
            found.extend(find_objects(v, key))
    return found


def pick(obj, *keys):
    return {k: obj.get(k) for k in keys if k in obj}


# ── Per-section trim filters ─────────────────────────────────────────


def trim_statement(data):  # is_qf / bs_qf / cf_qf
    out = []
    for kind in (data.get("list") or {}).values():
        for ind in kind.get("indicators") or []:
            out.append({
                "title": ind.get("title"),
                "accounts": [{
                    "name": a.get("name"), "field": a.get("field"),
                    "values": [pick(v, "period", "year", "fp_end", "value", "yoy")
                               for v in (a.get("values") or [])[:8]],
                } for a in ind.get("accounts") or []],
            })
    return out


def trim_consensus(data):
    return {
        "currency": data.get("currency"),
        "current_period": data.get("current_period"),
        "periods": [{
            **pick(p, "fp_end", "fiscal_year", "fiscal_period", "period_text"),
            "details": [pick(d, "key", "name", "estimate", "actual", "comp")
                        for d in p.get("details") or []],
        } for p in (data.get("list") or [])[:6]],
    }


def trim_forecast_eps(data):
    return [{"mean": i.get("forecast_eps_mean"), "median": i.get("forecast_eps_median"),
             "high": i.get("forecast_eps_highest"), "low": i.get("forecast_eps_lowest")}
            for i in (data.get("items") or [])[-3:]]


def trim_news(data):
    return [pick(o, "id", "title", "published_at")
            for o in find_objects(data, "title")][:10]


def trim_kline(data):
    candles = find_objects(data, "close")
    highs = [float(c["high"]) for c in candles if c.get("high")]
    lows = [float(c["low"]) for c in candles if c.get("low")]
    return {
        "recent": [{"d": str(c.get("timestamp") or c.get("time") or c.get("date"))[:10],
                    "c": c.get("close")} for c in candles[-20:]],
        "high_250d": max(highs) if highs else None,
        "low_250d": min(lows) if lows else None,
    }


def trim_filings(data):
    out = []
    for o in find_objects(data, "title") + find_objects(data, "name"):
        out.append({"id": o.get("id"), "title": o.get("title") or o.get("name"),
                    "date": o.get("published_at") or o.get("date") or o.get("filed_at")})
    return out[:10]


def trim_compare(data):
    return [pick(p, "name", "counter_id", "price_close", "market_value", "pe", "pb",
                 "ps", "roe", "roa", "net_margin", "div_yld", "eps", "sales", "net_income")
            for p in data.get("list") or []]


# ── Digest output ────────────────────────────────────────────────────


def section(out_dir, title, name, trim=None):
    print(f"===== {title} =====")
    raw = out_dir / f"{name}.json"
    err = out_dir / f"{name}.err"
    if raw.exists() and not err.exists():
        try:
            data = json.loads(raw.read_text(encoding="utf-8"))
            trimmed = trim(data) if trim else data
            print(json.dumps(trimmed, ensure_ascii=False, separators=(",", ":")))
        except (OSError, ValueError, KeyError, TypeError, AttributeError, OverflowError):
            print("N/A (unexpected response format)")
    elif err.exists():
        msg = err.read_text(encoding="utf-8")[:200].replace("\n", " ")
        print(f"N/A ({msg})")
    else:
        print("N/A (no data)")


def main():
    if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows cp936 etc.

    args = sys.argv[1:]
    full = "--full" in args
    args = [a for a in args if a != "--full"]
    if len(args) != 1:
        die("usage: collect.py <SYMBOL> [--full]", 2)
    symbol = args[0].strip()

    if not re.fullmatch(r"[A-Za-z0-9.][A-Za-z0-9.-]*\.[A-Za-z]{2,5}", symbol) or ".." in symbol:
        die("Expected a symbol such as 600519.SH", 2)
    if not shutil.which("longbridge"):
        die("ERROR: longbridge CLI not found. Check installation and PATH.", 3)

    # HK symbols: leading zeros can cause empty results (09988.HK -> 9988.HK).
    if symbol.upper().endswith(".HK"):
        symbol = symbol.lstrip("0") if symbol.rstrip(".HKhk").strip("0") else symbol

    # The printed RAW_DIR is reusable, but a new collection must never read last run's files.
    out_dir = Path(tempfile.mkdtemp(prefix="lb_earnings_"))

    jobs = {
        "snapshot":     ["financial-report", "snapshot", symbol],
        "is_qf":        ["financial-report", symbol, "--kind", "IS", "--report", "qf"],
        "consensus":    ["consensus", symbol],
        "forecast_eps": ["forecast-eps", symbol],
        "quote":        ["quote", symbol],
        "calc_index":   ["calc-index", symbol],
        "rating":       ["institution-rating", symbol],
        "segments":     ["business-segments", symbol],
        "news":         ["news", symbol, "--count", "10"],
        "kline":        ["kline", symbol, "--period", "day", "--count", "250"],
    }
    if full:
        jobs.update({
            "bs_qf":      ["financial-report", symbol, "--kind", "BS", "--report", "qf"],
            "cf_qf":      ["financial-report", symbol, "--kind", "CF", "--report", "qf"],
            "filings":    ["filing", symbol, "--count", "10"],
            "ind_val":    ["industry-valuation", "dist", symbol],
            "compare":    ["compare", symbol],
            "rating_his": ["institution-rating", symbol, "--history"],
        })

    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        jobs_done = [pool.submit(fetch, out_dir, name, cli_args) for name, cli_args in jobs.items()]
        for job in jobs_done:
            job.result()

    # Try the alternate reporting period only for a valid, empty quarterly dataset.
    label = "last 8 quarters"
    income = "is_qf"
    is_file = out_dir / "is_qf.json"
    if is_file.is_file():
        data = json.loads(is_file.read_text(encoding="utf-8"))
        listing = data.get("list") if isinstance(data, dict) else None
        empty = listing == [] or (isinstance(listing, dict) and all(
            isinstance(v, dict) and v.get("indicators") == [] for v in listing.values()
        ))
        if empty:
            label = "semiannual fallback"
            income = "is_saf"
            fetch(out_dir, income, ["financial-report", symbol, "--kind", "IS", "--report", "saf"])

    print(f"SYMBOL: {symbol}")
    print(f"COLLECTED_AT: {datetime.now(timezone.utc).astimezone().strftime('%Y-%m-%d %H:%M %Z')}")
    print(f"RAW_DIR: {out_dir}  (full statements/filings live here — reuse, do not re-fetch)")

    section(out_dir, "SNAPSHOT (latest period)", "snapshot", drop_empty)
    section(out_dir, f"INCOME_STATEMENT ({label})", income, trim_statement)
    section(out_dir, "CONSENSUS (estimate vs actual, recent periods)", "consensus", trim_consensus)
    section(out_dir, "FORECAST_EPS (annual consensus range, latest 3 windows)", "forecast_eps", trim_forecast_eps)
    section(out_dir, "QUOTE", "quote")
    section(out_dir, "CALC_INDEX (PE/PB/mktcap)", "calc_index")
    section(out_dir, "INSTITUTION_RATING", "rating")
    section(out_dir, "SEGMENTS (revenue breakdown)", "segments")
    section(out_dir, "NEWS (latest 10 headlines)", "news", trim_news)
    section(out_dir, "KLINE (20 recent closes + 250d range)", "kline", trim_kline)

    if full:
        section(out_dir, "FILINGS (latest 10)", "filings", trim_filings)
        section(out_dir, "INDUSTRY_VALUATION (percentile dist)", "ind_val")
        section(out_dir, "PEER_COMPARE", "compare", trim_compare)
        print("===== FULL-MODE RAW FILES =====")
        print(f"BS/CF statements, rating history: {out_dir}" + "/{bs_qf,cf_qf,rating_his}.json")


if __name__ == "__main__":
    main()
