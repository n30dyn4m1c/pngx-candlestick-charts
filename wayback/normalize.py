"""Turn parsed records into the normalized dataset.

A parser yields dicts with the RECORD_FIELDS below (missing values = None).
This module maps tickers, drops nothing silently, dedupes code/date pairs,
logs conflicts, and writes:
  history/prices.csv, history/tickers/{CODE}.csv, history/conflicts.csv,
  data/history/{CODE}.json (chart rows [date, open, high, low, close, volume], null = not in source)
"""
from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from pathlib import Path

from .client import ROOT

HISTORY = ROOT / "history"
CHART_DIR = ROOT / "data" / "history"
TICKER_MAP = HISTORY / "ticker_map.csv"

# NUKU (chrisaugu/pngx-api) quote model names, then provenance.
PRICE_FIELDS = ["bid", "offer", "last", "close", "high", "low", "open", "chg_today", "vol_today", "num_trades"]
RECORD_FIELDS = ["date", "code", "short_name"] + PRICE_FIELDS + [
    "fields", "source_format", "snapshot_timestamp", "original_url", "wayback_url"]
OUT_FIELDS = RECORD_FIELDS + ["sources", "conflict"]
# Fields whose disagreement between snapshots is a conflict (a price or a count the chart shows).
COMPARED = ["open", "high", "low", "close", "last", "vol_today"]
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def load_ticker_map(path: Path = TICKER_MAP) -> dict[str, str]:
    """alias (as printed on the source) -> canonical code."""
    m = {}
    if path.exists():
        with path.open() as f:
            for r in csv.DictReader(f):
                m[r["alias"].strip().upper()] = r["code"].strip().upper()
    return m


def present_fields(rec: dict) -> str:
    """Which price fields the source really gave, e.g. 'close' or 'open|high|low|close'."""
    return "|".join(f for f in PRICE_FIELDS if rec.get(f) is not None)


def validate(rec: dict) -> list[str]:
    """Problems that make a record unusable. Records with problems are rejected, not repaired."""
    errs = []
    if not DATE_RE.match(str(rec.get("date") or "")):
        errs.append("bad date")
    if not rec.get("code"):
        errs.append("no code")
    for f in ("open", "high", "low", "close", "last", "bid", "offer"):
        v = rec.get(f)
        if v is not None and not (isinstance(v, (int, float)) and v >= 0):
            errs.append(f"bad {f}")
    for f in ("snapshot_timestamp", "original_url", "wayback_url"):
        if not rec.get(f):
            errs.append(f"no {f}")
    h, l = rec.get("high"), rec.get("low")
    if h is not None and l is not None and h < l:
        errs.append("high < low")
    return errs


def same(a, b) -> bool:
    if a is None or b is None:
        return True  # only values both sources show can disagree
    return abs(float(a) - float(b)) < 1e-9


def dedupe(records: list[dict], ticker_map: dict[str, str] | None = None):
    """Returns (kept, conflicts, rejected).

    Rule (TODO.md D5): per code/date, the kept record is the one from the
    earliest snapshot among those with the most price fields. Every pair of
    records that disagree on a COMPARED field is written to conflicts, and the
    kept row is flagged conflict=1.
    """
    ticker_map = ticker_map or {}
    groups, rejected = defaultdict(list), []
    for r in records:
        r = {k: r.get(k) for k in RECORD_FIELDS}
        raw = (r["code"] or "").strip().upper()
        r["code"] = ticker_map.get(raw, raw)
        r["short_name"] = r["short_name"] or raw
        r["fields"] = present_fields(r)
        errs = validate(r)
        if errs:
            rejected.append({**r, "reason": "; ".join(errs)})
            continue
        groups[(r["code"], r["date"])].append(r)
    kept, conflicts = [], []
    for (code, date), rs in sorted(groups.items()):
        rs.sort(key=lambda r: (-len(r["fields"].split("|")), r["snapshot_timestamp"], r["original_url"]))
        best = dict(rs[0])
        bad = False
        for other in rs[1:]:
            diff = [f for f in COMPARED if not same(best.get(f), other.get(f))]
            if diff:
                bad = True
                conflicts.append({"code": code, "date": date, "fields": "|".join(diff),
                                  "kept": json.dumps({f: best.get(f) for f in diff}),
                                  "other": json.dumps({f: other.get(f) for f in diff}),
                                  "kept_wayback_url": best["wayback_url"],
                                  "other_wayback_url": other["wayback_url"]})
        best["sources"] = len({r["wayback_url"] for r in rs})
        best["conflict"] = int(bad)
        kept.append(best)
    return kept, conflicts, rejected


def chart_rows(rows: list[dict]) -> list[list]:
    """[date, open, high, low, close, volume]; close falls back to last only when no close exists.

    O/H/L stay null when the source lacks them (never copied from close).
    """
    out = []
    for r in sorted(rows, key=lambda r: r["date"]):
        c = r["close"] if r["close"] is not None else r["last"]
        if c is None:
            continue
        out.append([r["date"], r["open"], r["high"], r["low"], c, r["vol_today"]])
    return out


def _fmt(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v)) if abs(v) >= 1e6 else repr(v)
    return v


def write_csv(path: Path, rows, fields):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({k: _fmt(r.get(k)) for k in fields})


def write_outputs(kept, conflicts, rejected, history=HISTORY, chart_dir=CHART_DIR):
    write_csv(history / "prices.csv", kept, OUT_FIELDS)
    write_csv(history / "conflicts.csv", conflicts,
              ["code", "date", "fields", "kept", "other", "kept_wayback_url", "other_wayback_url"])
    write_csv(history / "rejected.csv", rejected, RECORD_FIELDS + ["reason"])
    by = defaultdict(list)
    for r in kept:
        by[r["code"]].append(r)
    chart_dir.mkdir(parents=True, exist_ok=True)
    for code, rows in by.items():
        write_csv(history / "tickers" / f"{code}.csv", rows, OUT_FIELDS)
        body = ",\n".join("    " + json.dumps(r) for r in chart_rows(rows))
        (chart_dir / f"{code}.json").write_text(
            '{\n  "symbol": %s,\n  "source": "Wayback Machine snapshots of PNGX/POMSoX sites; provenance in history/tickers/%s.csv",\n'
            '  "columns": ["date", "open", "high", "low", "close", "volume"],\n  "rows": [\n%s\n  ]\n}\n'
            % (json.dumps(code), code, body))
    return by
