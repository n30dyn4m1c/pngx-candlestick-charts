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

---

## 📊 How it works

```
PNGX (www.pngx.com.pg/data/{SYMBOL}.csv)
        │  weekdays 19:23 PNG time
        ▼
GitHub Action: scripts/update-data.mjs
        │  parses CSV, merges with existing history, commits if changed
        ▼
data/{SYMBOL}.json + data/index.json  ──►  GitHub Pages  ──►  index.html
```

1. `.github/workflows/update-data.yml` runs every weekday after market close (and on demand).
2. It downloads each symbol's CSV from PNGX. If PNGX refuses the request, it falls back to the latest Internet Archive snapshot of the same file.
3. New rows are merged into `data/{SYMBOL}.json` (rows of `[date, open, high, low, close, volume]`), so history accumulates even if the source trims old rows.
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

Check the run log: each symbol reports which source worked or why it failed (e.g. `HTTP 403`, `got an HTML page`, or `unrecognised CSV header: [...]`).

- **Blocked by PNGX**: download the CSVs in a normal browser from `https://www.pngx.com.pg/data/BSP.csv` (etc.), put them in a folder and run
  `node scripts/update-data.mjs --from-dir path/to/folder`, then commit `data/`.
- **Header not recognised**: add the new column names to `COLUMN_ALIASES` in `scripts/update-data.mjs`.

### Run locally

```sh
node scripts/update-data.mjs          # all symbols
node scripts/update-data.mjs BSP KSL  # just these
python3 -m http.server                # then open http://localhost:8000
```

---

## 📝 License & Acknowledgments

- © 2025 **Neo Malesa** – Developer of this frontend.
- Market data © **PNGX Markets**. Data accuracy depends on PNGX; use responsibly.
- Originally built on the **NUKU API** by Christian Augustyn ([GitHub Repo](https://github.com/chrisaugu/pngx-api)), which also showed where PNGX publishes its data.

---
