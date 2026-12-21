"""Download the snapshots listed in a candidates CSV into the raw cache.

Usage: python -m wayback.fetch history/inventory/candidates.csv
The CSV needs `timestamp` and `original` columns (same as cdx_inventory.csv).
Sequential and polite (see client.py); already-cached snapshots are skipped,
so the command can be stopped and re-run at any time.
"""
from __future__ import annotations

import csv
import sys

from .client import Client, FetchError, wayback_url


def run(path: str, client: Client | None = None) -> dict:
    client = client or Client()
    rows = list(csv.DictReader(open(path, newline="")))
    stats = {"total": len(rows), "cached": 0, "downloaded": 0, "failed": 0}
    for i, r in enumerate(rows, 1):
        url = wayback_url(r["timestamp"], r["original"])
        if client.cached(url):
            stats["cached"] += 1
            continue
        try:
            client.get(url)
            stats["downloaded"] += 1
        except FetchError as e:
            stats["failed"] += 1
            print(f"  failed: {e}", flush=True)
        if i % 25 == 0:
            print(f"{i}/{len(rows)} {stats}", flush=True)
    print(stats)
    return stats


if __name__ == "__main__":
    run(sys.argv[1])
