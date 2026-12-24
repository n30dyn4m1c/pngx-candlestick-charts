"""Pick snapshots likely to hold daily prices from the CDX inventory.

Usage: python -m wayback.candidates   # writes history/inventory/candidates.csv
Each rule is a named group, so the parse step and the report can say where a
snapshot came from. The groups were chosen from the inventory (TODO.md, Formats).
"""
from __future__ import annotations

import csv
import re
from collections import Counter
from urllib.parse import urlsplit

from .cdx import INVENTORY_DIR

HOST = r"https?://(www\.)?(pngx|pomsox)\.com\.pg(:80)?"
# (group, regex on the original URL, case-insensitive)
RULES = [
    ("data_csv",         HOST + r"/data/[A-Za-z0-9]+\.csv$"),
    ("home",             HOST + r"/?((index|default)\.(php|htm|html|aspx))?$"),
    ("company_info",     HOST + r"/company_info\.(php|aspx)"),
    ("company_hist",     HOST + r"/company_hist\.php"),
    ("company_list",     HOST + r"/company_list\.(php|aspx)$"),
    ("shares",           HOST + r"/shares\.htm$"),
    ("share_performance", HOST + r"/share_perform(ance)?\.(php|aspx)$"),
    ("market_statistics", HOST + r"/companies/market-statistics/?$"),
    ("stock_trading",    HOST + r"/investor/stock-trading/?$"),
    ("year_end_stats",   HOST + r"/publications/\d{4}_pomsox_year__end_statistics\.(pdf|doc)$"),
]
COMPILED = [(g, re.compile(p, re.I)) for g, p in RULES]


def group_of(original: str) -> str | None:
    for g, rx in COMPILED:
        if rx.match(original):
            return g
    return None


def select(rows):
    out, seen = [], set()
    for r in rows:
        g = group_of(r["original"])
        k = (r["timestamp"], r["original"])
        if g and k not in seen:
            seen.add(k)
            out.append({"group": g, "timestamp": r["timestamp"], "original": r["original"],
                        "mimetype": r["mimetype"], "length": r["length"]})
    out.sort(key=lambda r: (r["group"], r["original"].lower(), r["timestamp"]))
    return out


def main():
    rows = list(csv.DictReader((INVENTORY_DIR / "cdx_inventory.csv").open(newline="")))
    out = select(rows)
    with (INVENTORY_DIR / "candidates.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["group", "timestamp", "original", "mimetype", "length"])
        w.writeheader()
        w.writerows(out)
    for g, n in Counter(r["group"] for r in out).most_common():
        print(f"{n:5} {g}")
    print(f"{len(out):5} total, ~{sum(int(r['length'] or 0) for r in out) / 1e6:.0f} MB compressed")


if __name__ == "__main__":
    main()
