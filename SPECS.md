# SPECS: PNGX price history from the Wayback Machine

## Goal
A reproducible pipeline that finds archived PNGX/POMSoX pages and documents on
the Wayback Machine, extracts per-ticker daily price records, and saves them as
clean, deduplicated data with provenance. Where the source allows it, the output
is OHLC data ready for candlesticks.

## Why
PNG has no free source of historical PNGX prices, and the candlestick charts
need history. **Accuracy and traceability matter more than coverage. One wrong
price is worse than a gap.**

## Sources (check each with the Wayback CDX API before scraping)
- `pngx.com.pg` and `www.pngx.com.pg` (current exchange site: market data,
  daily/weekly reports, price pages, `/data/{SYMBOL}.csv`)
- `pomsox.com.pg` and `www.pomsox.com.pg` (pre-rebrand Port Moresby Stock Exchange)
- Any PDF/XLS/CSV market reports linked from those pages

CDX: `https://web.archive.org/cdx/search/cdx?url=pngx.com.pg/*&output=json&fl=timestamp,original,mimetype,statuscode,digest&collapse=digest&filter=statuscode:200`
Raw content: `https://web.archive.org/web/<timestamp>id_/<original-url>`

No other data source is used (no paid services, no API keys, no live scraping).

## Data rules
1. Record only what the source shows. If open/high/low are not present, leave
   them empty. Never fill them in or copy the close into them. Each record says
   which fields it really has (`fields` column), so the chart can fall back to
   a close-only line for those periods.
2. Every record keeps provenance: snapshot timestamp, original URL, Wayback URL.
3. When the same ticker/date appears in several snapshots, keep one value and
   log every disagreement in a conflicts file. Never choose silently.
4. Tickers are normalized across renames and delistings through a mapping file;
   each mapping notes its source.
5. The trading date comes from the page/document content, never from the
   snapshot capture date.

## Output format
Field names follow chrisaugu/pngx-api (NUKU) `quote` model where they apply:
`date, code, short_name, bid, offer, last, close, high, low, open, chg_today,
vol_today, num_trades`, plus provenance columns
`fields, source_format, snapshot_timestamp, original_url, wayback_url`.

- `history/prices.csv`: combined normalized dataset, one row per code/date.
- `history/tickers/{CODE}.csv`: the same, one file per ticker.
- `data/history/{CODE}.json`: chart-ready rows
  `[date, open, high, low, close, volume]`, with `null` where the source has no
  value. Kept apart from the existing `data/{CODE}.json` files, which the daily
  Action owns and this work does not overwrite.
- `history/conflicts.csv`, `history/ticker_map.csv`, `history/inventory/*`.
- `COVERAGE.md`: per ticker date range, record count, gaps, fields available.

## Scope
In: CDX discovery, a cached raw download, a parser for each page/document format
found, the normalized dataset, a coverage report, parser tests on saved fixture
snapshots, loading the history in the existing chart.

Out: live scraping of the current site, chart UI changes beyond loading the new
data, any paid data source, guessing or interpolating missing prices.

## Definition of done
- [ ] The CDX inventory of all candidate URLs is saved to a file, with the count by source and type.
- [ ] Raw snapshots are cached locally, so re-running never re-downloads.
- [ ] Parser tests pass on real fixture snapshots for every format handled.
- [ ] The normalized dataset exists with provenance columns and no duplicate ticker/date rows.
- [ ] COVERAGE.md lists each ticker's date range, record count, gaps, and fields (OHLC vs close-only).
- [ ] Spot check: at least 10 random records, traced back by hand to their Wayback snapshot, match exactly (logged in TODO.md).
- [ ] The existing chart loads the new data for at least one ticker.

## Working rules
- Sequential requests to archive.org, about 1 per second, backoff on 429/5xx,
  descriptive User-Agent, everything cached. No parallel requests.
- Inventory first, sample each format, then write parsers.
- Python + requests + BeautifulSoup (+ pdfplumber/openpyxl only if a format needs it).
- Non-obvious choices go under Decisions in TODO.md.
- Never weaken, skip or hard-code tests. Unparseable formats go under Blockers.
- Commit after each task on branch `wayback-history`. Do not push.
- Ask before: pushing / touching main, overwriting or deleting existing data
  files, adding paid services/API keys/non-Wayback sources, breaking the chart's
  current data format.
