# SPECS: PNGX Price & Volume Viewer refactor

This file is self-contained. It replaces the original handoff document and corrects it where the repo or PNGX's live files turned out to differ (see "Changes from the handoff").

## Goal
Turn this repo from a candlestick viewer into a fast, zero-dependency **PNGX Price & Volume Viewer** on GitHub Pages: one data file (`data/pngx.json`), one page (`index.html`) with an inline SVG chart, and a daily job that fails loudly when a symbol can't be collected.

## Why
For PNG investors and market watchers, often on phones. PNGX publishes no reliable intraday High/Low and many days have no trades, so candles mislead. Low maintenance and complete daily data matter more than features: PNGX keeps only a few days online, so a day nobody collects is lost.

## Current state (checked 2026-12-24, main at 8fab420)
- `index.html`: ApexCharts from a CDN, hardcoded symbol list, date pickers.
- `scripts/update-data.mjs`: Node 18+, no dependencies, downloads with `curl`. Tests in `scripts/update-data.test.mjs` (10 pass).
- `data/{SYMBOL}.json`: 10 symbols, 5 rows each (2026-12-18 to 2026-12-24), rows `[date, open, high, low, close, volume]`. `data/index.json` is a manifest. NIU has no file.
- `.github/workflows/update-data.yml`: two scheduled runs per trading day. It commits to `main`, so `main` can move while this work is under way.
- Pages serves `main`, so merging changes the live site at once.

### What PNGX's CSVs look like
`https://www.pngx.com.pg/data/{SYMBOL}.csv?ssl=1`, for example:

```text
Date,Short Name,Bid,Offer,Last,Close,High,Low,Open,Chg. Today,Vol. Today,Num. Trades
22/12/2026, KSL ,0,3.8,3.8,3.8,4.95,3.78,3.78,0.02,6548,2
23/12/2026, KSL ,0,3.8,3.8,3.8,4.95,3.78,3.78,0,0,0
```

- Each file currently holds the **last 3 trading days**, not one (the README is out of date).
- Dates are DD/MM/YYYY. Some short names are padded with spaces.
- CCP's header is spelled without spaces and ends in CRLF: `Chg.Today,Vol.Today,Num.Trades`. The other 10 have `Chg. Today,Vol. Today,Num. Trades`.
- NIU is a valid file whose prices are all 0.
- PNGX sometimes answers with an HTML captcha page (`/.well-known/sgcaptcha/`). On 2026-12-22 a GitHub run got it for one symbol after another, despite one-at-a-time requests with pauses. Five parallel requests from a cloud session returned all 11 files in about 4 seconds.

## Constraints
- No npm packages, build step, bundler, CDN or other external request from the page.
- Node 18+ and `curl` for the scraper. PNGX drops Node's built-in `fetch`, so remove that fallback.
- Leave the two `cron:` lines exactly as they are. GitHub sends scheduled-run failure emails to whoever last changed them.
- Leave `wayback/`, `COVERAGE.md`, the root `SPECS.md` and the root `TODO.md` untouched. They belong to separate work, with PR 10 (`wayback-history`) open.
- Don't try to get past PNGX's captcha. Wait, retry, then report failure.

## Requirements

### 1. Data file: `data/pngx.json`
```json
{
  "BSP": [
    ["2026-12-23", 27.8, 0],
    ["2026-12-24", 27.8, 0]
  ]
}
```
- Row: `[date, close, volume]`. `date` is `YYYY-MM-DD`, `close` is a number in PGK, `volume` is an integer (0 on days without trades).
- Symbols in alphabetical order, rows ascending by date, one row per date, one row per line so git diffs stay small.
- Raw values only. No styling hints, percentages or metadata.
- Migrate every row from `data/{SYMBOL}.json`, then delete those files and `data/index.json`. The migration script is a one-off, so don't commit it.

### 2. Scraper: `scripts/update-data.mjs`
- Fetch all 11 symbols in parallel batches of 4 or 5. No CLI flags or arguments: remove `--rebuild`, `--from-dir`, symbol arguments, `COLUMN_ALIASES` and the candle rules.
- Header check: remove whitespace from each name, then require exactly the 12 expected columns in order. Read Date, Close and Vol. Today.
- Merge **every** valid row in the file, not just the newest. This recovers days that earlier runs missed.
- For a date already stored, the incoming row wins. A run during trading hours may store a part-day volume, which the next run must correct.
- A valid file whose closes are all 0 is logged as "no price" and is **not** a failure. Never store a zero price. The symbol appears by itself once PNGX publishes a price.
- These are failures for that symbol: HTTP or network error, HTML instead of CSV, unexpected header, no data rows, or a row with an unreadable date, close or volume. Don't guess a value.
- Retry network errors, 5xx, 429 and HTML answers with growing waits. Retry the failed symbols together, so that a full block ends in about 2 minutes instead of 11 separate waits, well inside the job's 15-minute limit.
- Save what succeeded, print each failed symbol and its reason to stderr, and set `process.exitCode = 1` if any symbol failed.
- If `data/pngx.json` is missing or can't be parsed, stop with an error and write nothing. Falling back to an empty object, as the current `readJson` does, would wipe the whole history.
- Write only when the content changed.

### 3. Workflow: `.github/workflows/update-data.yml`
- Keep both schedules and `workflow_dispatch`, but drop its `symbols` input.
- Partial failure: commit and push what was collected, then the job fails.
- No change and no failures: no commit, job passes.
- A failed commit or push must fail the job too.

### 4. Page: `index.html`
- Fetch `data/pngx.json` once. All switching and filtering happen in memory, aiming for under 10 ms per update.
- **Symbol selector:** a dropdown with a checkbox per symbol, built from the data's keys in alphabetical order, with "Select all" and "Clear". Clicking a ticker's name isolates that symbol. All are selected by default.
- **Colours:** a distinct, readable line colour per symbol that stays the same when others are toggled. Compact legend with colour, ticker and latest close.
- **Two or more selected:** each line shows % change from that symbol's own first visible point, starting at 0%.
- **Exactly one selected:** PGK close on the Y axis, volume bars along the bottom, and a subtle flat marker on zero-volume days.
- **Range buttons:** `1M` (default), `3M`, `1Y`, `ALL`. Ranges count back from the newest date in the data, not from today.
- **Chart:** responsive inline SVG with few axis ticks, plus a hover and tap readout with the date and each visible symbol's value.
- Handle: nothing selected, failed data load, a symbol with one or no points in range, and completely flat prices. Flat is the usual case now: most symbols haven't moved since collection began, so many lines overlap at 0%.
- Keep the current dark look and the footer credits (Neo Malesa, PNGX, NUKU API). Show the newest data date in place of the old "Last updated".
- Works with keyboard and touch, and at 360 px wide without sideways scrolling.

### 5. README
Retitle to "PNGX Price & Volume Viewer". Describe the single data file, the SVG chart, symbol comparison and the failing job. Remove ApexCharts, `--rebuild`, `--from-dir`, `COLUMN_ALIASES` and per-symbol files. Correct the claim that each CSV holds only one day. Keep the Pages and Actions setup steps, the 60-day schedule note, licence and credits.

## Scope
**In:** the five parts above.
**Out:** moving averages or indicators, theme switching, extra CLI flags, proxies, headless browsers in the repo or workflow, renaming the repo, changing the schedule, and loading Wayback history.

## Definition of done
- [ ] `node --test scripts/update-data.test.mjs` passes. It covers both header spellings, CRLF, all-zero prices, HTML, a wrong header, an unreadable row, and merging (sorted, no duplicates, incoming wins).
- [ ] A comparison script shows every `[date, close, volume]` from the old files on current `main` is in `data/pngx.json`, sorted and without duplicates. The old files and `data/index.json` are gone.
- [ ] Scraper runs with a stub `curl` on `PATH`, in a temporary copy of the repo, show: a partial failure saves the good symbols, names the bad ones on stderr and exits 1; a repeat run changes nothing and exits 0; a corrupt `pngx.json` is left as it was and exits non-zero.
- [ ] A real run of the scraper exits 0 with NIU reported as "no price".
- [ ] The workflow, dispatched on the work branch, passes on GitHub.
- [ ] In a browser, the page loads with no console errors and no requests to other hosts.
- [ ] In a browser: the default view shows all symbols in %, toggling updates at once, one symbol shows PGK plus volume bars, and "Clear" shows a sensible empty state.
- [ ] In a browser, with over a year of synthetic data served from a temporary copy: each range button shows the right dates, at 1280 px and 360 px wide.
- [ ] Screenshots of the comparison and single-symbol views, at both widths, have been looked at and are readable.
- [ ] README matches the new behaviour.
- [ ] `git diff origin/main -- wayback COVERAGE.md SPECS.md TODO.md` is empty.
- [ ] The PR is merged and the Pages deployment that follows succeeded.

## How to verify
- Tests: `node --test scripts/update-data.test.mjs`
- Scraper: `node scripts/update-data.mjs`
- Page: `python3 -m http.server`, then a browser. In Claude Code cloud sessions Playwright and Chromium are already installed. Use them from outside the repo and commit nothing from them.
- Workflow on the branch: `gh api -X POST repos/n30dyn4m1c/pngx-candlestick-charts/actions/workflows/update-data.yml/dispatches -f ref=<branch>`. It may push a data commit to that branch, so pull afterwards.

## Changes from the handoff
| Handoff | Here | Reason |
|---|---|---|
| Store the latest trading day | Merge all rows in the file | Files hold 3 days, so missed days can be recovered |
| Any symbol failure fails the run | All-zero prices don't count as failure | User's decision. NIU would fail every run |
| Strict header check | Ignore whitespace in names | CCP's spelling differs and would fail every run |
| Only the core files remain | Wayback files stay | User's decision |

## Assumptions
- A tap on the chart is enough on phones. No pinch zoom or panning.
- `docs/viewer-refactor/` holds working files and is removed in the last commit before merging. Git history keeps them.
