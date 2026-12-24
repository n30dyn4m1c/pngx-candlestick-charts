# wayback: PNGX price history from the Wayback Machine

See `SPECS.md` for the rules and `TODO.md` for progress.

## Running the download steps on your own computer
The cloud session can't reach archive.org (TODO.md, B1), so the steps that
download run on a computer that can. Everything goes into `history/`, which is
committed, so the rest of the pipeline runs offline from the cache.

Requests are sequential at about 1 per second, with backoff on errors. Each
command can be stopped and re-run: anything already cached is not downloaded again.

### Step 1: inventory (task 3)
```
git fetch origin && git checkout wayback-history && git pull
pip install -r wayback/requirements.txt
python -m wayback.cdx
git add history && git commit -m "Add Wayback CDX inventory" && git push
```
Writes `history/inventory/cdx_inventory.csv` and `history/inventory/SUMMARY.md`.
Takes a few minutes.

### Step 2: snapshots (tasks 4 and 7)
Once Claude has committed `history/inventory/candidates.csv`:
```
git pull
python -m wayback.fetch history/inventory/candidates.csv
git add history && git commit -m "Add cached Wayback snapshots" && git push
```

## Offline steps
```
python -m pytest wayback          # tests
python -m wayback.coverage        # COVERAGE.md from history/prices.csv
```
