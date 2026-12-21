# TODO: Wayback price history

Current milestone: **M2 – inventory (blocked: B1)**

## Tasks
### M1 – setup
- [x] 1. Explore repo and NUKU (chrisaugu/pngx-api) data format; write SPECS.md / TODO.md.
- [x] 2. Scaffold `wayback/` package: polite HTTP client (1 req/s, backoff, UA), raw cache, CDX client; unit tests offline.
### M2 – inventory
- [ ] 3. Run CDX for every source domain; save `history/inventory/cdx_inventory.csv` + counts by source and type.
- [ ] 4. Pick candidate URLs (price pages, data CSVs, reports); download samples of each format into the cache.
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
(filled in after sampling)

## Decisions
- D1. History goes to new files (`history/`, `data/history/`), not into `data/{CODE}.json`. Reason: those files are owned by the daily Action and the brief forbids overwriting existing data files; also the current `csvToRows` copies close into O/H/L, which the history data must not do.
- D2. Field names follow NUKU's `quote` model (`code`, `bid`, `offer`, `last`, `close`, `high`, `low`, `open`, `chg_today`, `vol_today`, `num_trades`). Reason: brief asks to match NUKU where sensible.
- D4. Chart change: `index.html` also fetches `data/history/{CODE}.json` (optional; 404 is ignored) and merges it, with the daily file winning on the same date. Rows with open/high/low all present are candles; rows without them are a straight amber close-only line. With no history file, behaviour is unchanged. Reason: the brief allows loading the new data and asks for a close-only fallback.
- D5. Dedupe/conflict rule (`wayback/normalize.py`): per code/date keep the record with the most price fields, then the earliest snapshot (closest to the trading date). Values compared: open, high, low, close, last, vol_today; a field missing on one side is not a conflict. Every disagreement goes to `history/conflicts.csv` with both Wayback URLs, and the kept row has `conflict=1`. Records with a bad date, a negative price, high < low, or no provenance go to `history/rejected.csv` and are never repaired.
- D6. In chart rows, close falls back to `last` only when the source has no close; O/H/L are never filled.
- D3. Branch `wayback-history` (from the user's brief) is used instead of the session's default branch name, and nothing is pushed.

## Blockers
- B1. `web.archive.org` is not in this cloud environment's network allowlist (proxy returns 403). Two in-session requests to allow it (a new environment, then adding the host to the Default environment) were both rejected by the environments service. **Needs the user:** add `web.archive.org` under Allowed domains in the environment's Network access settings, then re-run from task 3. Nothing in M2–M5 that needs snapshot content can run until then.
- B2. Branch `wayback-history` is local only and not pushed (brief: ask before pushing). This cloud container is temporary, so the commits are lost when the session ends unless the user approves a push.

## Ready for when the archive is reachable
- `python -m wayback.cdx` → task 3. `wayback/normalize.py` + `python -m wayback.coverage` → tasks 7–9 once parsers exist.
- Chart (task 11): verified in headless Chromium with a throwaway test file (not committed): candles, close-only line and live-wins merge all render, no JS errors. Still needs a real recovered ticker to tick.

## Spot checks
(≥10 records, filled in at M5)

## Progress log
- 2026-12-21: Explored repo (chart reads `data/{SYM}.json` rows `[date,o,h,l,c,v]`) and NUKU models; created SPECS.md, TODO.md.
- 2026-12-21: Scaffolded wayback/ (polite cached client, CDX client); 7 offline tests pass.
- 2026-12-21: Requests to allow web.archive.org rejected (B1). Built archive-independent parts: normalize/dedupe/conflicts, coverage report, chart history loading; 13 tests pass, chart checked headless.
