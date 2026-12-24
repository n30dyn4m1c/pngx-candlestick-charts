# TODO: PNGX Price & Volume Viewer refactor

_Claude Code keeps this file updated. Read it first in every session. The root `TODO.md` belongs to the Wayback work, so leave that one alone._

## Status
**Current milestone:** M5
**Last updated:** 2026-12-24 (M1 to M4 done)
**Blockers / questions for the user:** none

## Milestones
### M1: Data and scraper
- [x] Migrate `data/{SYMBOL}.json` to `data/pngx.json` with a throwaway script
- [x] Verify: comparison script finds every old row, sorted, no duplicates. Then delete the old files and `data/index.json`
- [x] Rewrite `scripts/update-data.mjs` and its tests (SPECS.md requirement 2)
- [x] Verify: tests pass, stub-`curl` runs behave as specified, one real run exits 0

### M2: Workflow
- [x] Update `.github/workflows/update-data.yml`, leaving the `cron:` lines unchanged
- [x] Push the branch and update the PR
- [x] Verify: a run dispatched on the branch passes. Pull any data commit it made

### M3: Page
- [x] Rebuild `index.html`: data load, selector, ranges, legend
- [x] SVG chart: % comparison view, single-symbol view with volume, readout
- [x] Empty, error, flat-price and single-point states
- [x] Verify: browser checks from SPECS.md on real and synthetic data at 1280 px and 360 px, screenshots looked at

### M4: README
- [x] Rewrite to match (SPECS.md requirement 5)
- [x] Verify: search the repo outside `wayback/` and the root Wayback files for leftover mentions of ApexCharts, `--rebuild`, `--from-dir`, `COLUMN_ALIASES` and `index.json`

### M5: Merge
- [ ] Merge current `origin/main` into the branch. The daily job may have added rows to the old files: migrate them again, delete the files again, rerun the comparison
- [ ] Verify: every "Definition of done" item before the merge, with results in the PR description
- [ ] Remove `docs/viewer-refactor/` in the last commit
- [ ] Merge the PR with a merge commit
- [ ] Verify: the Pages deployment on `main` succeeded

## Progress log
<!-- One short entry per work block: what was done, what was verified, what's next. Newest at the bottom. -->
- 2026-12-24: Plan written from the handoff after checking the repo, PNGX's live CSVs and recent Action logs.
- 2026-12-24: M1 done. 50 of 50 old rows migrated; 8 tests pass; stub-curl runs (partial, retry, repeat, corrupt, missing) behave as specified; real run exit 0. Next: M2.
- 2026-12-24: M2 to M4 done. Workflow run 51684040244 passed on the branch; 176 browser checks pass on real and synthetic data at 1280 and 360 px; screenshots checked. Next: M5.

## Decisions
<!-- Non-obvious choices made during the run, each with a one-line reason. -->
- An unreadable row fails that whole symbol. Reason: a changed file format should be noticed, and the last 3 days stay online to retry.
- The legend doubles as the hover and tap readout. Reason: a floating box with 10 rows would cover the chart on phones.
- 8 solid colours plus 4 dashed ones. Reason: more than 8 lines cannot be told apart by colour alone.
