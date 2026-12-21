# TODO: Wayback price history

Current milestone: **M1 – setup**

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
- [ ] 11. Chart loads `data/history/{CODE}.json` (close-only periods as a line) for ≥1 ticker.
- [ ] 12. Final test run, make TODO.md and COVERAGE.md agree, summary.

## Formats
(filled in after sampling)

## Decisions
- D1. History goes to new files (`history/`, `data/history/`), not into `data/{CODE}.json`. Reason: those files are owned by the daily Action and the brief forbids overwriting existing data files; also the current `csvToRows` copies close into O/H/L, which the history data must not do.
- D2. Field names follow NUKU's `quote` model (`code`, `bid`, `offer`, `last`, `close`, `high`, `low`, `open`, `chg_today`, `vol_today`, `num_trades`). Reason: brief asks to match NUKU where sensible.
- D3. Branch `wayback-history` (from the user's brief) is used instead of the session's default branch name, and nothing is pushed.

## Blockers
- B1. `web.archive.org` is not in this cloud environment's network allowlist (proxy returns 403). Requested access via the environment settings card. Nothing in M2–M5 can run until it is allowed.

## Spot checks
(≥10 records, filled in at M5)

## Progress log
- 2026-12-21: Explored repo (chart reads `data/{SYM}.json` rows `[date,o,h,l,c,v]`) and NUKU models; created SPECS.md, TODO.md.
- 2026-12-21: Scaffolded wayback/ (polite cached client, CDX client); 7 offline tests pass.
