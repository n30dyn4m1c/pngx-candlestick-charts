# TODO: PNGX history backfill from the Wayback Machine

_Claude Code keeps this file updated. Read it first in every session._

## Status
**Current milestone:** M0
**Last updated:** 2026-12-21 (plan written, no work started)
**Blockers / questions for the user:** none

## Milestones

### M0: Access check
- [ ] Confirm `web.archive.org` is reachable from this session (one CDX request). If the proxy refuses it, write that under Blockers and stop.
- [ ] Add `.cache/` to `.gitignore`.

### M1: Survey what Wayback holds
- [ ] Query CDX for `pngx.com.pg/data/` and `www.pngx.com.pg/data/` (prefix match, status 200, collapse by digest). Save the raw listing to `.cache/wayback/`.
- [ ] Summarise per symbol: number of unique snapshots, earliest and latest timestamps, URL variants seen.
- [ ] Query CDX for the rest of `pngx.com.pg/*` (mimetypes text/html and application/pdf), and note which pages/reports look like they carry daily prices (market data pages, daily/weekly reports). Note anything to Decisions.
- [ ] Write the survey into `docs/backfill-report.md` (first draft).
- [ ] Verify: the survey numbers come from saved CDX output, not guesses.

### M2: Phase 1 — archived CSV backfill script
- [ ] Export from `update-data.mjs` whatever the backfill needs (`csvToRows`, `mergeRows`, `serialise`/store helpers, `SYMBOLS`) without changing its behaviour.
- [ ] Write `scripts/backfill-wayback.mjs`: list snapshots (CDX), download with `id_` URLs via curl, disk cache, ~1 req/s, retries with backoff, `--symbols`, `--dry-run`, `--help`.
- [ ] Validation per SPECS "Data quality rules"; existing rows win; conflicts and rejects collected for the report.
- [ ] Rebuild `data/index.json` from the files after merging.
- [ ] Tests with fixtures in `scripts/fixtures/` (CDX JSON sample, a couple of archived CSVs, an HTML error page): listing parse, row validation, conflict handling, idempotent merge.
- [ ] Verify: `node --test scripts/` passes.

### M3: Run Phase 1
- [ ] Dry run for one symbol (BSP); check the output by hand against 2–3 snapshot URLs.
- [ ] Full run for all symbols. Commit data separately from code.
- [ ] Second run: confirm no changes to `data/`.
- [ ] Update `docs/backfill-report.md` with per-symbol coverage, conflicts, rejects, >50% moves.
- [ ] Verify: report counts match `data/index.json`.

### M4: Phase 2 — HTML pages and reports (only if Phase 1 leaves large gaps)
- [ ] Decide from the M1 survey whether Phase 2 is worth it; log the decision and reason under Decisions.
- [ ] For each useful format: save fixtures, write a parser that gives `[date, open, high, low, close, volume]` per symbol, with tests.
- [ ] Full-OHLC sources: import through the same validation/merge path.
- [ ] Close-only sources: don't import; put the count of days they'd add in the report and ask the user under Blockers.
- [ ] PDFs: if parsing needs a tool or dependency not already available, ask under Blockers instead of adding it.
- [ ] Verify: `node --test scripts/` passes; re-run is idempotent.

### M5: Finish
- [ ] README: short section on the backfill, how to re-run it, and that archived days are only as good as the snapshots.
- [ ] Site check: `python3 -m http.server`, Playwright screenshot of BSP over the full backfilled range, no console errors.
- [ ] Spot-check 3 random imported days against their snapshot URLs; note them in the report.
- [ ] Push `claude/wayback-backfill` and open/update the PR to `main` with coverage summary and caveats.
- [ ] Verify: every box in SPECS.md "Definition of done" is ticked.

## Progress log
<!-- Append one short entry per work block: what was done, what was verified, what's next. Newest at the bottom. -->
- 2026-12-21: SPECS.md, TODO.md and kickoff prompt written. web.archive.org was blocked in the planning session; allow it before starting.

## Decisions
<!-- Non-obvious choices made during the run, each with a one-line reason. -->
- Live-collected rows win over archived rows for the same date: the Action's data came straight from PNGX.
- Backfill is a separate, manually run script, not part of the Action: it's a one-off with heavy request volume.
