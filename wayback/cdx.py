"""Wayback CDX discovery: list every 200-status capture for the PNGX/POMSoX domains.

Usage: python -m wayback.cdx            # writes history/inventory/cdx_inventory.csv + summary
"""
from __future__ import annotations

import csv
import json
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from .client import ROOT, Client, wayback_url

INVENTORY_DIR = ROOT / "history" / "inventory"
SOURCES = ["pngx.com.pg", "www.pngx.com.pg", "pomsox.com.pg", "www.pomsox.com.pg"]
FIELDS = ["timestamp", "original", "mimetype", "statuscode", "digest", "length"]
PAGE_LIMIT = 50000
WWW_NOTE = ('\nThe www rows are 0 by design: the CDX API treats `www.` and the bare domain as the same URL, so the www queries return the same captures, and those are counted once, under the bare domain.\n')


def cdx_url(host: str, page_key: str | None = None) -> str:
    q = {"url": f"{host}/*", "output": "json", "fl": ",".join(FIELDS),
         "collapse": "digest", "filter": "statuscode:200", "limit": PAGE_LIMIT,
         "showResumeKey": "true"}
    if page_key:
        q["resumeKey"] = page_key
    return "https://web.archive.org/cdx/search/cdx?" + urlencode(q)


def parse_cdx_json(body: bytes):
    """Rows (as dicts) and the resume key, from one CDX JSON page."""
    text = body.decode("utf-8", "replace").strip()
    if not text:
        return [], None
    data = json.loads(text)
    if not data:
        return [], None
    header, rows, resume = data[0], [], None
    for i, r in enumerate(data[1:], 1):
        if not r:  # an empty row separates the data from the resume key
            rest = data[i + 1:]
            resume = rest[0][0] if rest and rest[0] else None
            break
        rows.append(dict(zip(header, r)))
    return rows, resume


def classify(original: str, mimetype: str) -> str:
    """Coarse type used for the inventory summary and candidate selection."""
    path = urlsplit(original).path.lower()
    ext = Path(path).suffix
    if ext in (".pdf",) or "pdf" in mimetype:
        return "pdf"
    if ext in (".xls", ".xlsx") or "excel" in mimetype or "spreadsheet" in mimetype:
        return "xls"
    if ext == ".csv" or mimetype in ("text/csv", "application/csv"):
        return "csv"
    if ext in (".doc", ".docx") or "word" in mimetype:
        return "doc"
    if ext in (".jpg", ".jpeg", ".png", ".gif", ".svg", ".ico", ".webp", ".bmp") or mimetype.startswith("image/"):
        return "image"
    if ext in (".css", ".js", ".woff", ".woff2", ".ttf", ".eot", ".map") or mimetype in (
            "text/css", "application/javascript", "text/javascript", "application/x-javascript"):
        return "asset"
    if "html" in mimetype or ext in ("", ".htm", ".html", ".php", ".asp", ".aspx"):
        return "html"
    if "xml" in mimetype or "json" in mimetype:
        return "feed"
    return "other"


def run(client: Client | None = None, sources=SOURCES):
    client = client or Client()
    INVENTORY_DIR.mkdir(parents=True, exist_ok=True)
    seen, out = set(), []
    for host in sources:
        key, page = None, 0
        while True:
            rows, key = parse_cdx_json(client.get(cdx_url(host, key), timeout=300))
            page += 1
            for r in rows:
                k = (r["timestamp"], r["original"])
                if k in seen:
                    continue
                seen.add(k)
                r["source"] = host
                r["type"] = classify(r["original"], r.get("mimetype", ""))
                out.append(r)
            print(f"{host}: page {page}, {len(rows)} rows", flush=True)
            if not key:
                break
    out.sort(key=lambda r: (r["original"], r["timestamp"]))
    path = INVENTORY_DIR / "cdx_inventory.csv"
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["source", "type"] + FIELDS + ["wayback_url"])
        w.writeheader()
        for r in out:
            w.writerow({**{k: r.get(k, "") for k in ["source", "type"] + FIELDS},
                        "wayback_url": wayback_url(r["timestamp"], r["original"], raw=False)})
    write_summary(out)
    return out


def write_summary(rows):
    by = Counter((r["source"], r["type"]) for r in rows)
    types = sorted({t for _, t in by})
    lines = ["# CDX inventory summary", "",
             f"Captures (status 200, collapsed by digest): **{len(rows)}**; "
             f"distinct URLs: **{len({r['original'] for r in rows})}**.", "",
             "| source | " + " | ".join(types) + " | total |",
             "|---" * (len(types) + 2) + "|"]
    for s in SOURCES:
        counts = [by.get((s, t), 0) for t in types]
        lines.append(f"| {s} | " + " | ".join(map(str, counts)) + f" | {sum(counts)} |")
    tot = [sum(by.get((s, t), 0) for s in SOURCES) for t in types]
    lines.append("| **all** | " + " | ".join(map(str, tot)) + f" | {sum(tot)} |")
    lines.append(WWW_NOTE)
    (INVENTORY_DIR / "SUMMARY.md").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    run(sources=sys.argv[1:] or SOURCES)
