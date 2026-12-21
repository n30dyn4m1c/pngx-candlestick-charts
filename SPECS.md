# SPECS: PNGX history backfill from the Wayback Machine

## Goal
Recover as much past daily OHLC price data as possible for the PNGX symbols this site charts, using archived copies of pngx.com.pg on the Internet Archive's Wayback Machine, and merge it into `data/{SYMBOL}.json`. Deliver it as a tested, re-runnable script plus a coverage report, on a branch with a PR to `main`.

## Why
The site's history starts on 2026-12-18 (one row per symbol). PNGX's `data/{SYMBOL}.csv` files hold only the latest trading day, so past days can't be fetched from PNGX itself. Wayback snapshots of those files (and of PNGX's price pages and daily reports) are the most likely place the missing days still exist. Users are PNG investors who want a useful chart range. **Accuracy matters more than coverage**: a missing day is fine, a wrong price is not.

## Current state
- Static site: `index.html` (ApexCharts), hosted on GitHub Pages from `main`.
- `scripts/update-data.mjs` (Node 18+, no npm dependencies): fetches `https://www.pngx.com.pg/data/{SYM}.csv`, parses it (`parseCsv`, `mapColumns`, `parseDate`, `csvToRows`), merges with `mergeRows`, writes `data/{SYM}.json` (rows `[date, open, high, low, close, volume]`) and `data/index.json`. Supports `--from-dir dir` to import local CSVs.
- Tests: `scripts/update-data.test.mjs` (`node --test`).
- `.github/workflows/update-data.yml` commits new data to `main` twice per trading day.
- Symbols: `BSP CCP CGA CPL KAM KSL NEM NGP NIU SST STO` (`SYMBOLS` in the script).

## Constraints
- Node 18+ built-ins only; no npm dependencies (the Action and README rely on this). System tools such as `curl` are fine.
- Do not change the format of `data/{SYM}.json` or `data/index.json`: `index.html` and the Action read them.
- Do not change the Action's schedule or behaviour. The backfill is run by hand (in a session or locally), not by the Action.
- Rows already in `data/` (collected live) win over archived data for the same date. If an archived row disagrees with an existing one, keep the existing row and log the difference in the report.
- Use the date **inside** the archived file/page, not the snapshot timestamp. A snapshot taken on a Monday morning usually holds Friday's prices.
- Be polite to web.archive.org: at most ~1 request per second, retries with backoff on 429/5xx, and cache every downloaded snapshot on disk (gitignored, e.g. `.cache/wayback/`) so re-runs don't re-download.
- Network: this session must be allowed to reach `web.archive.org`. If requests are refused by the proxy, stop and report that; don't look for workarounds.

## Approach (known Wayback mechanics)
- List snapshots with the CDX API, e.g. `https://web.archive.org/cdx/search/cdx?url=pngx.com.pg/data/&matchType=prefix&output=json&fl=timestamp,original,statuscode,mimetype,digest&filter=statuscode:200&collapse=digest`. Check both `pngx.com.pg` and `www.pngx.com.pg`, and URL variants such as `?ssl=1`.
- Fetch raw bytes with the `id_` flag: `https://web.archive.org/web/{timestamp}id_/{original}` (no Wayback toolbar or rewriting).
- Feed archived CSVs through the existing `csvToRows`, so archived and live data are parsed the same way.

## Scope
**In:**
- Phase 1: archived `data/{SYM}.csv` snapshots for every symbol in `SYMBOLS`.
- Phase 2 (only if Phase 1 leaves big gaps): archived pngx.com.pg HTML pages with per-symbol price tables, and daily/weekly market report PDFs. Survey what exists first, then parse the formats that give a trading date plus at least a close price per symbol.
- A new script (e.g. `scripts/backfill-wayback.mjs`) reusing the parsing/merging code from `update-data.mjs` (export what's needed rather than copying it).
- Unit tests with saved fixture files (no network in tests).
- `docs/backfill-report.md`: per symbol, the date range and row count recovered, the source URL + timestamp per imported day (or a summary of them), rows rejected and why, and conflicts with existing data.
- A short README update describing the backfill and how to re-run it.

**Out:**
- Changes to `index.html`, the chart, or the UI.
- Adding new symbols to `SYMBOLS` or the dropdown (list any delisted/extra symbols found in the report instead).
- Non-Wayback data sources (other websites, the old NUKU API).
- Running the backfill from the GitHub Action, or changing the Action.
- Interpolating or inventing prices for missing days.

## Data quality rules
- Reject a row if: any price is not a positive number, `high < max(open, close)`, `low > min(open, close)`, the date is a weekend, or the date is in the future relative to the snapshot.
- If two snapshots give different values for the same symbol and date, prefer the later snapshot and log both in the report.
- Flag (don't silently drop) day-to-day close moves over 50% in the report, so a human can check for unit errors (toea vs kina) or splits.
- Close-only sources (Phase 2): don't import them as candles without the user's OK (see kickoff prompt). Record what they'd add in the report.

## Definition of done
- [ ] `node --test scripts/` passes, including new tests for snapshot listing/parsing, validation, and merge-with-conflict behaviour.
- [ ] Backfill script runs end to end from a clean checkout (`node scripts/backfill-wayback.mjs`) and a second run makes no changes (idempotent, served from cache).
- [ ] `data/{SYM}.json` for each symbol contains every valid archived day found; the existing 2026-12-18 rows are unchanged; files keep the same format; `data/index.json` matches the files.
- [ ] `docs/backfill-report.md` exists and its counts match the data files.
- [ ] Site still works: served with `python3 -m http.server`, selecting BSP with a date range covering the backfill shows the older candles (checked with a Playwright screenshot), no console errors.
- [ ] Work is on branch `claude/wayback-backfill`, pushed, with a PR to `main` describing coverage and caveats.

## How to verify
- Tests: `node --test scripts/`
- Backfill: `node scripts/backfill-wayback.mjs` (and `--help` for options such as symbol list, phase, dry run)
- Live updater still fine: `node --test scripts/update-data.test.mjs`
- Site: `python3 -m http.server` then open `http://localhost:8000`, pick a symbol and an early start date.
- Spot check: pick 3 random imported days, open the cited snapshot URL, and confirm the numbers match.

## Assumptions
- Archived CSVs have the same header styles the current parser accepts; new aliases go in `COLUMN_ALIASES`.
- Prices are in kina, as in the live data.
- `SPECS.md`/`TODO.md` live in the repo root on the branch; drop them before merging if you don't want them on `main`.
