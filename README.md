# 📈 PNGX Price & Volume Viewer

A lightweight web page that shows the closing prices and traded volumes of PNGX-listed companies, one at a time or side by side. Made for PNG investors, traders and market watchers who want a quick look at the market from any browser or phone.

---

## 🚀 Key Features

- **Compare symbols**: all symbols on one chart, with their closing prices in PGK. Tick or untick them in the dropdown, or click a ticker to see only that one. Company names appear under each ticker.
- **PGK or %**: switch to % change since the start of the range to compare how much each price moved. When the selected prices are far apart (NEM trades near K450, CGA near K0.12), the PGK axis is logarithmic so every line stays readable.
- **Single symbol**: volume bars appear under the price. Days without trades get a flat grey marker.
- **Ranges**: 1M, 3M, 1Y or ALL, counted back from the newest date in the data.
- **Daily readout**: hover, tap or use the arrow keys to read the values for one day.
- **Fast and self-contained**: one HTML file and one data file, with no libraries, build step or third-party requests.

The chart uses closing prices because PNGX publishes no reliable High and Low for the day.

---

## 📊 How it works

```
PNGX (www.pngx.com.pg/data/{SYMBOL}.csv)
        │  scheduled for 19:23 after each trading day, and 07:47 next morning (PNG time)
        ▼
GitHub Action: scripts/update-data.mjs
        │  checks each CSV, merges it with the history, commits if changed
        ▼
data/pngx.json  ──►  GitHub Pages  ──►  index.html (inline SVG chart)
```

`data/pngx.json` holds every symbol's history as `[date, close, volume]` rows, oldest first:

```json
{
  "BSP": [
    ["2026-12-23", 27.8, 0],
    ["2026-12-24", 27.8, 0]
  ]
}
```

**PNGX's files hold only the last few trading days** (three in December 2026). Each run merges all of them, so a missed run is made up by the next one, but a day missed for longer can't be recovered from PNGX. The history starts on 18 December 2026.

### When a symbol can't be collected

The run saves the symbols that worked, lists each failure with its reason in the log, and then **fails**, so GitHub can email you about it. It counts as a failure when PNGX returns an error, a web page instead of a CSV, a changed header, or a row that can't be read. A listing with a price of 0 (such as NIU and ADY) is logged as "no price published" and isn't a failure.

---

## 🗂 Files

| File | Description |
|------|-------------|
| `index.html` | The whole page: layout, styling and chart |
| `data/pngx.json` | Collected prices (written by the Action, don't edit by hand) |
| `scripts/update-data.mjs` | Downloads and merges the prices (Node 18+ and `curl`, no packages) |
| `scripts/update-data.test.mjs` | Tests for reading and merging the data |
| `.github/workflows/update-data.yml` | Scheduled data refresh |

`wayback/`, `SPECS.md`, `TODO.md` and `COVERAGE.md` belong to a separate effort to recover older prices from the Wayback Machine. The page doesn't use them yet.

---

## 🛠️ Setup

1. Settings → Pages → Deploy from branch → `main` / root.
2. Settings → Actions → General → Workflow permissions → **Read and write permissions** (so the Action can commit data).
3. Actions → **Update PNGX data** → **Run workflow** to collect prices now rather than waiting for the schedule.
4. Open the Pages URL.

### If a run fails

Open the failed run and look for the `FAILED` lines.

- **`HTTP 202`** or **`got an HTML page`**: PNGX's bot filter blocked the download. The script already retries, and the next scheduled run usually catches up. If it keeps happening, start a run by hand before the missing day drops out of PNGX's files.
- **`unexpected CSV header`** or **`unreadable row`**: PNGX changed its file format. Update `HEADER` or `parseCsv` in `scripts/update-data.mjs`.
- **No runs at all**: GitHub disables scheduled workflows in repositories with no activity for 60 days. Re-enable it from the Actions tab.

### Add a new listing

Add its ticker to `SYMBOLS` in `scripts/update-data.mjs` and its name to `NAMES` in `index.html`.

### Run locally

```sh
node scripts/update-data.mjs                  # collect the latest prices
node --test scripts/update-data.test.mjs      # run the tests
python3 -m http.server                        # then open http://localhost:8000
```

---

## 📝 License & Acknowledgments

- © 2025 **Neo Malesa** – Developer of this frontend.
- Market data © **PNGX Markets**. Data accuracy depends on PNGX; use responsibly.
- Originally built on the **NUKU API** by Christian Augustyn ([GitHub Repo](https://github.com/chrisaugu/pngx-api)), which also showed where PNGX publishes its data.

---
