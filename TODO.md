# TODO: Wayback price history

Current milestone: **M2 – inventory (waiting for the snapshot download, run locally)**

## Tasks
### M1 – setup
- [x] 1. Explore repo and NUKU (chrisaugu/pngx-api) data format; write SPECS.md / TODO.md.
- [x] 2. Scaffold `wayback/` package: polite HTTP client (1 req/s, backoff, UA), raw cache, CDX client; unit tests offline.
### M2 – inventory
- [x] 3. Run CDX for every source domain; save `history/inventory/cdx_inventory.csv` + counts by source and type.
- [~] 4. Pick candidate URLs (price pages, data CSVs, reports); download samples of each format into the cache.
### M3 – parsers
- [ ] 5. Document each format found (layout notes + example URLs) under Formats below.
- [ ] 6. Write a parser per format with fixture tests on real snapshots.
### M4 – dataset
- [ ] 7. Download all candidate snapshots (cached), parse, normalize tickers, dedupe, log conflicts.
- [ ] 8. Write `history/prices.csv`, `history/tickers/*.csv`, `data/history/*.json`.
- [ ] 9. Generate COVERAGE.md.
### M5 – verify and integrate
- [ ] 10. Spot check ≥10 random records against Wayback by hand; log below.
- [~] 11. Chart loads `data/history/{CODE}.json` (close-only periods as a line) for ≥1 ticker.
- [ ] 12. Final test run, make TODO.md and COVERAGE.md agree, summary.

## Formats
Inventory (run locally, commit 7309515): 159,247 captures, 38,226 distinct URLs. 96% are WordPress JSON/oEmbed, author and announcement pages, and ~4,650 PDFs that are company announcements, none of them price data. `python -m wayback.candidates` picks 930 snapshots in these groups (layouts still to be checked on samples):
- `data_csv` (47): `/data/{SYM}.csv` on pomsox (2018-04-25: 16 symbols incl. BSPHA, COY, HIG, IDC, KPL, NCM, OSH) and pngx (2020-01-26: 14; 2023, 2025, 2026). 2018/2020 files are 2–9 KB, so they may hold several days; 2025/2026 files are ~650 bytes (one day).
- `company_hist` (37), `company_info` (319), `company_list` (16), `shares` (60), `share_performance` (30): old POMSoX site (2000–2013), per-company and market price pages.
- `home` (246): both home pages 2000–2026; may carry a ticker/price table.
- `market_statistics` (83), `stock_trading` (85): pngx/pomsox WordPress pages 2016–2024.
- `year_end_stats` (7): POMSoX year-end statistics 2005 (.doc), 2007–2010 (.pdf).

## Decisions
- D1. History goes to new files (`history/`, `data/history/`), not into `data/{CODE}.json`. Reason: those files are owned by the daily Action and the brief forbids overwriting existing data files; also the current `csvToRows` copies close into O/H/L, which the history data must not do.
- D2. Field names follow NUKU's `quote` model (`code`, `bid`, `offer`, `last`, `close`, `high`, `low`, `open`, `chg_today`, `vol_today`, `num_trades`). Reason: brief asks to match NUKU where sensible.
- D4. Chart change: `index.html` also fetches `data/history/{CODE}.json` (optional; 404 is ignored) and merges it, with the daily file winning on the same date. Rows with open/high/low all present are candles; rows without them are a straight amber close-only line. With no history file, behaviour is unchanged. Reason: the brief allows loading the new data and asks for a close-only fallback.
- D5. Dedupe/conflict rule (`wayback/normalize.py`): per code/date keep the record with the most price fields, then the earliest snapshot (closest to the trading date). Values compared: open, high, low, close, last, vol_today; a field missing on one side is not a conflict. Every disagreement goes to `history/conflicts.csv` with both Wayback URLs, and the kept row has `conflict=1`. Records with a bad date, a negative price, high < low, or no provenance go to `history/rejected.csv` and are never repaired.
- D6. In chart rows, close falls back to `last` only when the source has no close; O/H/L are never filled.
- D7. www hosts: the CDX API treats `www.` and the bare domain as one URL, so www queries return the same captures. They are counted once, under the bare domain (the www rows in SUMMARY.md are 0).
- D8. Candidates are chosen by URL rules in `wayback/candidates.py`, not by hand, so the list can be rebuilt. Announcement PDFs are left out: their names show company news, not price tables. If sampling shows a price table in a group not on the list, add a rule.
- D3. Branch `wayback-history` (from the user's brief) is used instead of the session's default branch name, and nothing is pushed.

## Blockers
- B1. **Archive unreachable from the cloud session.** `web.archive.org` is now allowed in the environment (confirmed in its settings, and the proxy no longer refuses it). But every connection is reset before any reply: the CDX API, the archive home page and a raw `id_` snapshot, with both curl and Python, retried with pauses over about 10 minutes (proxy reason: `ws_closed_mid_exchange`, the tunnel to the egress proxy closed mid-exchange). This looks like archive.org, or the route to it, dropping connections from the cloud egress. Nothing in the repo can fix that. Options: (a) run the download steps on a computer that can reach archive.org (`pip install -r wayback/requirements.txt`, then `python -m wayback.cdx`), commit `history/inventory/` and `history/cache/`, and parsing can continue here fully offline from the cache; (b) connect a computer to the session through Remote Control so the downloads run there; (c) retry from a later cloud session.
- B2. (Resolved 2026-12-21) First batch pushed and merged into main as PR #8 at the user's request. Later commits are local until the user approves another push.

## Ready for when the archive is reachable
- `python -m wayback.cdx` → task 3. `wayback/normalize.py` + `python -m wayback.coverage` → tasks 7–9 once parsers exist.
- Chart (task 11): verified in headless Chromium with a throwaway test file (not committed): candles, close-only line and live-wins merge all render, no JS errors. Still needs a real recovered ticker to tick.

## Spot checks
(≥10 records, filled in at M5)

## Progress log
- 2026-12-21: Explored repo (chart reads `data/{SYM}.json` rows `[date,o,h,l,c,v]`) and NUKU models; created SPECS.md, TODO.md.
- 2026-12-21: Scaffolded wayback/ (polite cached client, CDX client); 7 offline tests pass.
- 2026-12-21: Requests to allow web.archive.org rejected (B1). Built archive-independent parts: normalize/dedupe/conflicts, coverage report, chart history loading; 13 tests pass, chart checked headless.
- 2026-12-21: Restarted wayback-history from main after PR #8 merged. Task 3 attempted: web.archive.org allowed but every connection is reset (B1 updated). No inventory yet.
- 2026-12-21: User chose to run the download steps on their computer. Added `python -m wayback.fetch` (downloads a candidates list into the cache; 14 tests pass) and the steps in wayback/README.md. Waiting for the CDX inventory to be committed.
- 2026-12-23: Retried task 3 from a new cloud container at the user's request: still every connection to web.archive.org reset (curl once, pipeline client 5× with backoff). B1 unchanged.
- 2026-12-23: Inventory pushed (159,247 captures). Wrote `wayback/candidates.py` (16 tests pass) and committed `history/inventory/candidates.csv` (930 snapshots, ~7 MB). Waiting for the user to run `python -m wayback.fetch`.
