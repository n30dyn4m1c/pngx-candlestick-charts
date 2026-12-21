# 📈 PNGX Candlestick Chart Viewer

A lightweight web app that renders interactive candlestick charts for PNGX-listed equities. Designed for PNG investors, traders, and market watchers who want quick, browser-based access to recent stock data without installing software.

---

## 🧰 Tech Stack

- **Frontend**: Single-file HTML (inline CSS + JS)
- **Charts**: ApexCharts (candlestick)
- **Data Source**: Daily CSV files published by [PNGX Markets](https://www.pngx.com.pg/), collected by a GitHub Action
- **Hosting**: GitHub Pages

---

## 🚀 Key Features

- ✅ Static dropdown of PNGX symbols
- ✅ Date pickers (default last 30 days)
- ✅ No third-party API at runtime: price data is served from this repo, same-origin, so there are no CORS issues, cold starts or outages to work around
- ✅ Daily automated data refresh after the PNGX close, with history kept in git
- ✅ Thinly traded days (no trades) render as flat candles at the close price
- ⚠️ Candles span open → close only. PNGX's High/Low columns aren't the day's range (they repeat across days and show a spread even with zero volume), so they're ignored and PNGX publishes no other intraday range

---

## 📊 How it works

```
PNGX (www.pngx.com.pg/data/{SYMBOL}.csv)
        │  19:23 after each trading day, and again 07:47 next morning (PNG time)
        ▼
GitHub Action: scripts/update-data.mjs
        │  parses CSV, merges with existing history, commits if changed
        ▼
data/{SYMBOL}.json + data/index.json  ──►  GitHub Pages  ──►  index.html
```

1. `.github/workflows/update-data.yml` runs after each trading day's close, again the next morning, and on demand.
2. It downloads each symbol's CSV from PNGX with `curl` (PNGX drops connections from Node's built-in `fetch`).
3. **Each PNGX file contains only the latest trading day.** The run merges that day into `data/{SYMBOL}.json` (rows of `[date, open, high, low, close, volume]`), so the chart's history is only what these runs have collected since December 2026. A day that no run captures can't be recovered from PNGX later.
4. The page loads `data/{SYMBOL}.json` and filters it to the selected dates.

---

## 🗂 Files

| File | Description |
|------|-------------|
| `index.html` | UI, styling, JS, and chart code |
| `data/` | Collected price data (written by the Action, don't edit by hand) |
| `scripts/update-data.mjs` | Downloader / CSV parser (Node 18+, no dependencies) |
| `scripts/update-data.test.mjs` | Parser tests: `node --test scripts/update-data.test.mjs` |
| `.github/workflows/update-data.yml` | Scheduled data refresh |

---

## 🛠️ Setup

1. Settings → Pages → Deploy from branch → `main` / root.
2. Settings → Actions → General → Workflow permissions → **Read and write permissions** (so the Action can commit data).
3. Actions → **Update PNGX data** → **Run workflow** to collect the first batch now rather than waiting for the schedule.
4. Open the Pages URL and select a stock.

### If the Action can't download from PNGX

Check the run log: each symbol reports whether it worked or why it failed (e.g. `HTTP 403`, `got an HTML page`, or `unrecognised CSV header: [...]`).

- **Blocked by PNGX**: download the CSVs in a normal browser from `https://www.pngx.com.pg/data/BSP.csv` (etc.), put them in a folder and run
  `node scripts/update-data.mjs --from-dir path/to/folder`, then commit `data/`. Do this the same day: the files only hold the latest trading day.
- **Header not recognised**: add the new column names to `COLUMN_ALIASES` in `scripts/update-data.mjs`.
- **Schedule stopped**: GitHub disables scheduled workflows in repositories with no activity for 60 days. Re-enable it from the Actions tab.

### Run locally

```sh
node scripts/update-data.mjs          # all symbols
node scripts/update-data.mjs BSP KSL  # just these
node scripts/update-data.mjs --rebuild  # re-apply candle rules to data/ (no download)
python3 -m http.server                # then open http://localhost:8000
```

---

## 📝 License & Acknowledgments

- © 2025 **Neo Malesa** – Developer of this frontend.
- Market data © **PNGX Markets**. Data accuracy depends on PNGX; use responsibly.
- Originally built on the **NUKU API** by Christian Augustyn ([GitHub Repo](https://github.com/chrisaugu/pngx-api)), which also showed where PNGX publishes its data.

---
