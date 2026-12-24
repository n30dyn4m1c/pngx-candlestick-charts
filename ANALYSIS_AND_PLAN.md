# PNGX Candlestick Charts: Analysis and Forward Plan

| | |
|---|---|
| **Repository** | `n30dyn4m1c/pngx-candlestick-charts` |
| **Snapshot analysed** | `main` at `6628934` (merge of PR #2, 2026-06-22) |
| **Date of analysis** | 2026-12-20 |
| **Scope** | `index.html` (309 lines), `README.md`, all 9 commits, GitHub issue #1 and PR #2, the source code of the upstream NUKU API, and how the page behaves at run time in a headless browser |

> **How to read this document.** Section 1 is a one-page summary. Sections 2–3 describe the project and give the evidence. Section 4 lists what we assume and do not yet know. Sections 5–8 are the plan. Section 9 is a checklist you can start on today. The appendices give the verification method and code sketches for the first fixes.

---

## 1. Executive Summary

**What it is.** A static, single-file web page (`index.html`, about 13 KB) that draws a candlestick chart for one stock listed on the Papua New Guinea stock exchange (PNGX) over a date range. You choose the stock in a dropdown of 11 symbols. The price data (open, high, low, close: OHLC) comes from the third-party, free-tier **NUKU API** (formerly "pngx-api"), and the chart is drawn by **ApexCharts**, loaded from the jsDelivr CDN. The page is hosted on GitHub Pages. There is no build step, no tests and no CI.

**Headline finding: the production app is very likely broken today, and the reason is hidden.**

1. **The API host is dead.** On 2026-03-06 the author of the API opened issue #1 here: *"The API used is no longer working. Here is the current working API url `https://nuku.zeabur.app/api/v2/stocks`"*. The issue is still open. `index.html:75` still points to `https://nuku1-btlxx2lu.b4a.run/api/v2`. This is the **third** API host in about 7 months (`pngx-api.onrender.com` → `b4a.run` → `zeabur.app`).
2. **The June 2026 hardening (PR #2) made the failure harder to see, not better.** It added retries, longer timeouts and a fallback to cached data, all aimed at the *old* host. A dead host now looks like "API is unavailable right now" after **about 61–64 seconds** (three attempts of 15 s, 20 s and 25 s, plus backoff). The user gets no hint that the cause is permanent.
3. **Changing the host alone will probably not be enough.** In the current upstream source (`routes/v2.js`), `GET /historicals/:code` is a **301 redirect that drops the query string** (so `start`/`end` are lost). The OHLC endpoint behind it returns an **object** `{ status, symbol, total_count, historical: [{ date, open, high, low, close, vol_today }] }`. The app's parser (`index.html:172-176`) expects a **bare array** with keys `o/h/l/c/t` and returns `[]` for anything else. With the current upstream shape the page shows "No candles for BSP…". This was checked in a headless browser with a mocked response. *(We could not reach the live host from the analysis environment; see open question Q1.)*

**Other defects that were checked and confirmed** (details in §3.4):
- The default dates are **one day behind for every user east of UTC**, which includes all of PNG (UTC+10). The helper's "guard TZ" comment is wrong (`index.html:92`).
- **Race condition:** you can start a second load while the first is still running (pressing Enter is not blocked). The chart can then show one stock's prices while the dropdown names another.
- **The layout breaks on phones:** a fixed 4-column grid with no media query makes the page wider than a 375 px screen.
- **The charting library is not pinned:** `<script src="https://cdn.jsdelivr.net/npm/apexcharts">` with no version and no SRI. It now loads ApexCharts **8.10.1**. The app was written when 5.3.x was current, so it has silently moved across three major versions.
- The symbol list is hardcoded (11 symbols). The upstream list of active symbols also has `ADY` and `PLC`.

**Strengths worth keeping:** no build step, easy to understand, cheap to host, defensive parsing, safe DOM writes (`textContent` only), credit to the data provider, and a reasonable retry design.

**Recommended direction (in one sentence):** first **restore the service** with a small, configurable data-adapter layer. Then make the page **trustworthy on a phone** (correct dates, no races, responsive layout, data freshness shown). Then, for the biggest long-term gain, **decouple viewers from the fragile free-tier API**: a scheduled GitHub Action takes a daily snapshot of PNGX end-of-day data into static JSON on the same origin. The live API is only used as an optional extra source.

**Top 5 next actions:**
1. Probe the new host and record the real response shape (Q1). Then put `BASE` and the endpoint path in one config object.
2. Add `normalizeOhlc()`, which accepts both the old array shape and the new `{historical:[…]}` shape. Call the canonical `/stocks/historicals/:code` path directly.
3. Fix `fmt()` (time zone), add an in-flight guard with a request token, and add a mobile breakpoint.
4. Pin ApexCharts to an exact version with an SRI hash, *or* vendor the file.
5. Reply on issue #1, close it with the fix, and add a "Data as of …" line and a link to the live site in the README.

---

## 2. Project at a Glance

### 2.1 Purpose and audience
From the README: *"Designed for PNG investors, traders, and market watchers who want quick, browser-based access to recent stock data without installing software."* PNGX is a small, illiquid market. Many symbols trade rarely, and prices are published end-of-day. So the product's value is **convenience and visual clarity**, not real-time speed.

### 2.2 Inventory

| File | Size | Role |
|---|---|---|
| `index.html` | 309 lines / 13 KB | All markup, CSS (`<style>`, lines 8–25), and JS (`<script>`, lines 73–307) |
| `README.md` | 61 lines | Features, workflow, setup, credits |
| *(none)* | | No `LICENSE`, tests, CI, `.gitignore`, `package.json`, favicon or metadata |

GitHub metadata: no description, no homepage URL, no topics, 0 stars and 0 forks. GitHub Pages is **enabled** (`has_pages: true`). The live URL is not documented anywhere in the repo.

### 2.3 History (all 9 commits)

| Date | Commit | Summary |
|---|---|---|
| 2025-08-09 | `d3523c4` … `26ed15c` (6 commits in about 30 min) | First prototype. It fetched `/tickers` dynamically, with a hardcoded fallback list and a 180-day default range. Then it was simplified: a 30-day range, a **static HTML symbol list** (the dynamic `/tickers` fetch was removed), and credits added. |
| 2025-08-09 | `388aabd` | README added |
| 2025-08-13 | `b54173c` | "updated from nuku api doc": host moved from `pngx-api.onrender.com` to `nuku1-btlxx2lu.b4a.run`. Added the fetch timeout, swapping of reversed dates, a 365-day cap, a disabled button while loading, and the (incorrect) TZ "guard". |
| 2026-03-06 | *issue #1* | API author: the host no longer works, use `nuku.zeabur.app`. **Still open.** |
| 2026-06-21/22 | `5a51d94`, merge `6628934` (PR #2) | AI-assisted "Harden NUKU API access against cold starts": retries, cache, warm-up ping, Retry button. **Did not address issue #1.** |

**Reading of the history:** a weekend prototype, then a single maintainer making a change now and then in response to problems. Commits use three different author names (`N30`, `Neo Malesa`, `$N30`). Development is reactive and driven by upstream breakage. There is no regression safety net, so each upstream change silently breaks the app.

---

## 3. Current State Analysis

### 3.1 Architecture

```
Browser (GitHub Pages, static)
│
├── <script src="cdn.jsdelivr.net/npm/apexcharts">   ← unpinned, no SRI (line 7)
│
└── inline <script> (lines 73–307)
     ├── config: BASE, RETRY_TIMEOUTS_MS=[15s,20s,25s], RETRY_BASE_DELAY_MS=800, CACHE_TTL_MS=24h
     ├── initDates()        default range = today−30d … today   (via buggy fmt(), line 92)
     ├── warmUp()           on page load: GET /historicals/BSP?start=2024-01-01&end=2024-01-02 (fire-and-forget)
     ├── loadChart()        click "Load chart" / Enter (outside the date inputs)
     │     ├── validate: symbol, dates, swap if reversed, span ≤ 365 days
     │     ├── fetchOHLC() → up to 3× fetchOHLCOnce() with exponential backoff + jitter
     │     │      GET {BASE}/historicals/{SYMBOL}?start=YYYY-MM-DD&end=YYYY-MM-DD
     │     │      204 → []; !ok → throw {status}; non-JSON → throw 503 (transient)
     │     │      non-array → []   ← the new upstream shape is dropped here
     │     │      map {t|time|date, o,h,l,c} → {x: Date, y:[o,h,l,c]}
     │     ├── success → writeCache(symbol|start|end) → chart.updateSeries()
     │     └── failure → readCache() if < 24 h old → "showing cached data from N min ago"
     │                   else error message + injected "Retry" button
     └── ApexCharts candlestick (datetime x-axis, dark theme, 520 px tall)
```

There is no persistent state except `localStorage` keys `pngx-ohlc:{SYMBOL}|{start}|{end}`. The URL carries no state, so a chart cannot be shared as a link.

### 3.2 The upstream API contract

The upstream source is `github.com/chrisaugu/pngx-api` (it now calls itself `nuku-api`). The notes below come from its current `routes/v2.js`, `constants.js` and `middlewares.js`. **This is source code, not the deployed build. Confirm it against the live host (Q1).**

| Aspect | What `index.html` assumes | What upstream source does now | Effect |
|---|---|---|---|
| Host | `nuku1-btlxx2lu.b4a.run` | Issue #1: `nuku.zeabur.app` | Every request fails |
| Path | `/api/v2/historicals/:code?start&end` | `301 → /api/v2/stocks/historicals/:code` **with no query string** | `start`/`end` are lost; the full history comes back |
| Body | Bare array `[{t,o,h,l,c}]` | `{status, last_updated, symbol, total_count, historical:[{date,code,open,high,low,close,vol_today}]}` | `Array.isArray` fails → "No candles" |
| Empty result | 204 → `[]` | 204 | OK |
| Volume | ignored | `vol_today` present | Free feature left unused |
| Symbols | 11 hardcoded (`index.html:38-51`) | `SYMBOLS` = all companies minus `OLD_SYMBOLS`: ADY, BSP, CCP, CGA, CPL, KAM, KSL, NEM, NGP, NIU, SST, STO, PLC, KSL361; served at `/api/v2/stocks/tickers` | ADY and PLC missing (KSL361 looks like a data artefact) |
| Alternatives | | `/stocks/:code/prices` returns **close only** (`last`), not OHLC. `/stocks/:code/ohlcv` returns all OHLCV with **no date filter**. `/chart/:symbol/:range` uses IEX (US data) and does not apply. | `/stocks/historicals/:code?start&end` is the right endpoint |
| CORS | Needs `Access-Control-Allow-Origin` | `allowCrossDomain` sets `*` after a `cors({origin: ORIGINAL_URL})` middleware | Probably OK, but must be checked in a browser (Q2) |
| Rate limit | none expected | 100 req/s per IP | Not a concern at this scale |
| Published OpenAPI | n/a | `docs/openapi.yaml` is mostly Swagger "petstore" boilerplate | **The source code is the only reliable contract** |

### 3.3 Strengths

1. **No build step, trivial to deploy.** One file, GitHub Pages, no toolchain. Anyone can fork it and run it. This is a real asset for a hobby-scale project, and we should keep it.
2. **Defensive parsing.** It accepts `t|time|date` keys and numeric strings (`num()`, line 197), and drops non-finite rows (line 175).
3. **Safe DOM handling.** Status text goes through `textContent` (line 93). The Retry button is built with `createElement`. There is no `innerHTML` with remote data, so the page has no obvious XSS sink.
4. **Sensible resilience basics** (PR #2). Only transient errors are retried (`isTransient`, lines 122–127). Per-attempt timeouts get longer. Backoff has jitter. A non-JSON cold-start page is treated as transient. Cached data is clearly labelled as stale ("showing cached data from N min ago").
5. **Input normalisation.** Reversed dates are swapped and ranges over 365 days are rejected (lines 242–244).
6. **Attribution.** The data source and its author are credited in both the header and the footer.
7. **Readable code.** Small functions, comments that explain *why* (for example the cold-start rationale at lines 77–79).

### 3.4 Limitations and defects

Severity: **S1** = breaks the core function; **S2** = wrong or misleading output; **S3** = degrades UX or maintainability; **S4** = polish. "Verified" means it was reproduced (see Appendix B), not only read in the code.

| ID | Sev | Defect | Evidence | Verified |
|---|---|---|---|---|
| D1 | S1 | API host is dead | `index.html:75`; issue #1 (open since 2026-03-06) | Issue from the API author; live probe blocked (Q1) |
| D2 | S1 | Response shape and path don't match current upstream | `index.html:155,172`; upstream `routes/v2.js` (`/historicals` → 301 without the query string; `{historical:[…]}`) | **Yes**: mocked new shape → "No candles for BSP…" |
| D3 | S2 | Default dates are one day early for UTC+ users: `new Date(y,m,d).toISOString()` turns *local* midnight into UTC, which is the previous day in PNG | `index.html:92` | **Yes**: TZ=Pacific/Port_Moresby, 20 Dec → `2026-12-19` |
| D4 | S2 | Race between loads: the Enter handler ignores the disabled button, nothing cancels the older request, and the last response to arrive wins. The first call's `finally` re-enables the button while the second call is still running. | `index.html:247,283,299-303` | **Yes**: BSP (slow) then KSL → dropdown "KSL", chart shows BSP prices |
| D5 | S2 | A permanent failure looks temporary. A dead or wrong host gives about 61–64 s of "retrying", then "API is unavailable right now" with no guidance. | `index.html:80-81,179-195,277` | By calculation |
| D6 | S3 | Layout breaks on phones: `grid-template-columns:1.4fr 1fr 1fr auto` with no media query | `index.html:17` | **Yes**: 375 px viewport overflows sideways |
| D7 | S3 | Charting library not pinned and no SRI. It now resolves to ApexCharts 8.10.1 (5.3.x was current when the code was written). A breaking release or a compromised package goes straight to users. | `index.html:7` | **Yes**: v8 still renders today, but the chart background is now grey (`#424242`-ish) against the `#111827` card |
| D8 | S3 | Symbol list is hardcoded and out of date (no ADY, PLC). Company names are not shown. | `index.html:38-51` vs upstream `constants.js` | Source comparison |
| D9 | S3 | The cache barely helps. The key contains the exact end date (today by default), so it only matches on the same day. It is only read *after* about 60 s of failures, never for instant display. Expired entries are never deleted. EOD candles for past dates never change, but they still get the same 24 h TTL. | `index.html:130-147,266` | Code reading |
| D10 | S3 | The warm-up ping uses the deprecated `/historicals` path and a fixed 2024 range on every page view. It does nothing while the host is dead. | `index.html:150-152,306` | Code reading |
| D11 | S3 | Datetime x-axis with an illiquid market: weekends, holidays and no-trade days show as gaps. For thinly traded PNGX stocks the chart is mostly empty space. | `index.html:217` | Seen in the screenshot (gap between 1 and 4 Aug) |
| D12 | S3 | No data freshness or provenance in the UI. The user can't tell when the last real trade was. Upstream already returns `last_updated`. | `index.html:261` | Code reading |
| D13 | S3 | Accessibility: `#status` has no `role="status"`/`aria-live`. The chart has no text or table alternative. The Retry button uses inline styles and does not get focus. | `index.html:65,288-294` | Code reading |
| D14 | S4 | No URL state: you can't share or bookmark "BSP, last 6 months". No quick range presets (1M/3M/6M/1Y). | n/a | n/a |
| D15 | S4 | Volume is not shown even though upstream provides `vol_today`. | upstream `routes/v2.js` | Source |
| D16 | S4 | Housekeeping: no `LICENSE` (the README says only "© 2025"), so legally nobody else may reuse the code. The README's "Setup Instructions" tell people to create a *new* repo instead of describing this one. The API author's name is inconsistent ("Chris Augu" vs "Christian Augustyn"). The upstream repo link points to the old name. There is no live URL, no meta description, no Open Graph tags and no favicon. | `README.md` | Reading |
| D17 | S4 | ApexCharts is heavy for one chart: about 289 KB gzipped (`apexcharts.min.js` 8.10.1) vs about 63 KB for `lightweight-charts` 5.4 (Apache-2.0). This matters on PNG mobile data. | Measured from the npm tarballs | Measured |
| D18 | S4 | Errors other than 5xx (for example 429, 403, CORS) show as a raw "HTTP 4xx". The 365-day cap exists only in the client and its reason is not documented. | `index.html:244,278` | Code reading |

### 3.5 Risk register

| # | Risk | Likelihood | Impact | Mitigation in this plan |
|---|---|---|---|---|
| R1 | **The upstream API moves or breaks again** (3 hosts in about 7 months; free tiers; the API's own changes, such as the redirect, break clients) | **High** | Total outage | Config + adapter (Slice 1); contract smoke test (Slice 4); static snapshot so the API is not on the viewer's critical path (Slice 6) |
| R2 | **Failures go unnoticed** (no monitoring; issue #1 stayed unanswered for 3+ months) | High | Long outages | Scheduled health-check workflow that opens an issue on failure (Slice 4); watch the repo's issues |
| R3 | CDN or library supply chain (unpinned, no SRI) | Medium | Broken or compromised page | Pin + SRI, or vendor the file (Slice 1) |
| R4 | Data accuracy or legal exposure (financial data shown with no "as of" date or "not advice" notice; terms for redistributing PNGX data are unknown) | Medium | Reputational / legal | Freshness line, disclaimer (Slice 3); confirm terms before snapshotting data publicly (Q6) |
| R5 | Single maintainer, no tests: any change can regress silently | High | Medium | Extract pure functions + small test suite (Slice 4) |
| R6 | ApexCharts licence terms: npm `license` is "SEE LICENSE IN LICENSE.md" (not a standard SPDX ID) | Unknown | Possible compliance issue | Check (Q5). `lightweight-charts` is plain Apache-2.0 (needs a TradingView attribution link) |
| R7 | Scope creep into a "trading platform" | Medium | Effort spent, nothing finished | Non-goals in §5 |

### 3.6 Maturity assessment

| Dimension | Level (0–4) | Notes |
|---|---|---|
| Core functionality | **0–1** | Very likely not working in production (D1/D2) |
| Correctness | 1 | TZ bug, race condition |
| Resilience | 2 | Good retry design, aimed at the wrong failure mode |
| UX / mobile | 1 | Desktop OK; breaks on phones; no presets, no freshness |
| Accessibility | 1 | Labels on inputs are good; nothing for the chart or status |
| Testing / CI | 0 | None |
| Observability | 0 | Only `console.error` |
| Documentation | 2 | README exists, but out of date and missing the live URL |
| Security hygiene | 2 | Safe DOM; unpinned third-party script |
| Governance / licence | 0 | No licence, issue left unanswered |

**Overall: a working prototype that has broken while nobody was looking.** The design is small and sound. What it lacks is protection against upstream change.

---

## 4. Assumptions and Open Questions

### 4.1 Assumptions (stated, not silently resolved)

| # | Assumption | If it is wrong… |
|---|---|---|
| A1 | The goal is a **free, public, static** viewer, maintained part-time by one person. No backend, no paid hosting. | If a budget or server is acceptable, a small proxy or cache (for example a Cloudflare Worker) is an option next to Slice 6 |
| A2 | Keep it **zero-build** (no npm toolchain needed to *deploy*). A few static files (`app.js`, `data/*.json`) are acceptable; a dev-only test runner is acceptable. | If one file must stay strictly one file, keep the JS inline and run tests by extracting the script in CI (more awkward) |
| A3 | The deployed API matches the **current upstream source** (redirect + `{historical:[…]}` shape) | If the live host still serves the old array shape, D2 is latent, but the adapter still protects against it |
| A4 | Users are mostly in PNG (UTC+10) and many use **phones on metered connections** | Mobile and weight work would move down the list |
| A5 | End-of-day data is enough. Nobody needs intraday or real-time. | If real-time is wanted, see the SSE option (L4) |
| A6 | NUKU's author is friendly to this client (they opened issue #1 to help) | Ask before scheduled snapshotting (Q6) |
| A7 | The GitHub Pages site is served from `main` / root, per the README | Check under Settings → Pages; the Pages API was not reachable during analysis |

### 4.2 Open questions

| # | Question | Why it matters | How to resolve | Default if there is no answer |
|---|---|---|---|---|
| Q1 | What do `https://nuku.zeabur.app/api/v2/stocks/historicals/BSP?start=2025-01-01&end=2025-03-01` and `…/api/v2/historicals/BSP?…` return **today** (status, redirect, body, CORS headers)? | Decides the exact D1/D2 fix | `curl -i` plus one load in the browser from the Pages origin | Build the adapter to accept both shapes; call the canonical path |
| Q2 | Does the new host send `Access-Control-Allow-Origin` for the Pages origin, including on 301/204/5xx responses? | Without CORS the browser shows a generic `TypeError`, which looks like a network outage | Browser devtools on the live site | If CORS fails → Slice 6 (same-origin JSON) becomes urgent |
| Q3 | What is the live site URL, and does it get any traffic? | Sets priority and success metrics | GitHub Settings → Pages; add a privacy-friendly counter if wanted | Assume low traffic; optimise for reliability over features |
| Q4 | Does the API store `date` as UTC midnight or with a time? Does `end=YYYY-MM-DD` include that day? | Off-by-one at the end of the range | Query a known trading day with `start=end` | Send `end` + 1 day and filter in the client |
| Q5 | What are the ApexCharts 6–8 licence terms? | Compliance for a public site | Read `LICENSE.md` in the package | Migration to `lightweight-charts` (M5) removes the question |
| Q6 | May NUKU and PNGX data be **republished** as static JSON in a public repo? What attribution is needed? | Decides whether Slice 6 is allowed | Ask the NUKU author on issue #1; read the PNGX website terms | Don't commit data until confirmed; use the snapshot only as a private Action artefact or cache |
| Q7 | Is the 365-day cap an API limit or a guess? | Longer ranges (1Y, 3Y, All) are useful for illiquid stocks | Test larger ranges against the new host | Keep the cap until tested |
| Q8 | Should delisted symbols (`OLD_SYMBOLS`: OSH, NCM, …) be viewable for history? | Scope of the symbol list | Maintainer decision | Active symbols only |
| Q9 | Does the maintainer want outside contributions? | Licence choice, CONTRIBUTING file | Maintainer decision | MIT licence (same as NUKU), short CONTRIBUTING section in the README |

---

## 5. Strategy and Guiding Principles

1. **First make it work, then make it trustworthy, then make it resilient. Features come last.** Nothing else matters while D1 and D2 stand.
2. **Treat the API as a component that will break.** Every upstream field and path goes through one adapter function, one config object and one contract test.
3. **Keep it static and simple.** No frameworks, no backend server, no bundler needed to deploy. Prefer platform features (URL params, `<dialog>`, CSS grid).
4. **Mobile-first and lightweight.** The audience is likely on phones and slow data.
5. **Be honest about data.** Always show freshness and source, and show stale or fallback data clearly.

**Non-goals (for the next two phases):** user accounts, portfolios, alerts, real-time ticks, a custom scraper of the PNGX website, frameworks (React/Vue), a TypeScript migration, a native app.

---

## 6. Recommended Forward Plan

Effort estimates assume one developer who knows the codebase. **XS** < 1 h, **S** ≈ half a day, **M** ≈ 1–2 days, **L** ≈ 3–5 days.

### Phase 0: Restore service (P0, do first, about 1 day)

| # | Action | Fixes | Effort |
|---|---|---|---|
| P0.1 | Probe the new host (Q1/Q2). Record status codes, headers and a body sample in `docs/api-contract.md` (or an appendix of this file). | D1, D2 | XS |
| P0.2 | Add a single `CONFIG = { apiBase, historicalsPath, … }`. Allow `?api=` to override it for debugging. Set the default to the new host and the **canonical** path `/stocks/historicals/:code` (avoids the 301 that drops the query string). | D1, D2, R1 | XS |
| P0.3 | Add `normalizeOhlc(json)`. It accepts a bare array *or* `{historical:[…]}` / `{data:[…]}`, maps `t|time|date` and `o|open`, `h|high`, `l|low`, `c|close`, `v|vol_today|volume`, sorts by date ascending and checks `l ≤ min(o,c) ≤ max(o,c) ≤ h`. Return `{ candles, lastUpdated }`. | D2, D15 groundwork | S |
| P0.4 | Separate *permanent* from *transient* failures in the message. Show "Data source unreachable (it may have moved), see project issues" after the retries, with a link. Cut the worst-case wait (for example timeouts of 10 s/15 s/20 s; also stop early on DNS/CORS `TypeError` if the warm-up already failed). | D5 | S |
| P0.5 | Update the warm-up to the new host and canonical path, with a cheap query (`limit=1`). Use it to show a small "data source: online / waking up / offline" indicator. | D10 | XS |
| P0.6 | Reply on issue #1 with the fix commit and close it. | R2 | XS |

**Exit criterion:** on the live Pages URL, BSP, last 30 days, a chart appears within 30 s from a cold start. The source code has no `b4a.run`.

### Quick wins (P1, about 2–3 days in total)

| # | Action | Fixes | Effort |
|---|---|---|---|
| Q1 | Fix `fmt()`: build `YYYY-MM-DD` from local `getFullYear/getMonth/getDate` (Appendix C.2). Add `max=today` to the date inputs. | D3 | XS |
| Q2 | In-flight guard: one `AbortController` per load plus a `requestId` token. Abort the previous request and ignore stale responses. The Enter handler respects the loading state. | D4 | S |
| Q3 | Responsive controls: `@media (max-width: 640px)` with a 2-column then 1-column grid. Chart height `min(520px, 60vh)`. | D6 | XS |
| Q4 | Pin ApexCharts to an exact version with an SRI `integrity` attribute and `crossorigin`, *or* vendor `vendor/apexcharts.min.js` (no CDN, works offline). Set `chart.background: 'transparent'`. | D7, R3 | XS |
| Q5 | Auto-load on symbol change, and add range preset buttons (1M · 3M · 6M · 1Y). Keep the custom dates. | D14 | S |
| Q6 | URL state: read and write `?s=BSP&from=…&to=…` (`history.replaceState`) so charts can be shared. Restore the last-used symbol on load. | D14 | S |
| Q7 | Freshness line: "Last trade in range: 2026-12-18 · Source: NUKU API · fetched 2 min ago" (or "cached"). Add "Not financial advice." to the footer. | D12, R4 | XS |
| Q8 | Accessibility: `role="status" aria-live="polite"` on `#status`; real `.btn-small` class for Retry and give it focus; `aria-label` on the chart container with a text summary (last close, range high/low, % change). | D13 | S |
| Q9 | Housekeeping: add `LICENSE` (MIT recommended, same as NUKU); fix README (live URL, the real setup for *this* repo, consistent credit "Christian Augustyn", link to the renamed upstream, "Known limitations"); set the repo description, homepage and topics; add a `<meta name="description">`, OG tags and a favicon. | D16 | S |
| Q10 | Update the symbol list: add ADY and PLC, and show company names (`BSP — BSP Financial Group`). | D8 | XS |

### Medium-term (P2, about 1–2 weeks part-time)

| # | Action | Why | Effort |
|---|---|---|---|
| M1 | **Split code for testability, still no build:** `index.html` + `app.js` (ES module) + `lib/data.js` (pure: `normalizeOhlc`, `fmt`, `daysBetween`, `isTransient`, cache keys). | Lets us unit-test pure logic; GitHub Pages serves ES modules as-is | S |
| M2 | **Tests and CI:** `node --test` unit tests for `lib/data.js` (both payload shapes, TZ cases with `TZ=Pacific/Port_Moresby`, OHLC validation). One Playwright smoke test with a mocked API (load page → pick BSP → see candles; race scenario; 375 px viewport has no horizontal scroll). A GitHub Actions workflow on push/PR. | Stops silent regressions (R5) | M |
| M3 | **Scheduled contract check:** a daily GitHub Action calls the live API (`/stocks/tickers`, `/stocks/historicals/BSP?limit=5`). It checks the shape with a small schema and **opens or updates an issue** if it fails. | Breakage is found in hours, not months (R1, R2) | S |
| M4 | **Smarter cache:** key by symbol, store the *union* of candles, fetch only missing date ranges. Past-dated candles are immutable (long TTL). Show cached data **instantly**, then refresh in the background (stale-while-revalidate). Prune expired keys. | Instant charts and fewer API calls (D9) | M |
| M5 | **Chart engine decision:** move to `lightweight-charts` (Apache-2.0, ~63 KB gzipped vs ~289 KB). It handles finance properly: business-day time scale with no weekend gaps, built-in volume histogram, crosshair. Or stay on ApexCharts and switch to a category x-axis. Decide after Q5. | D11, D15, D17, R6 | M |
| M6 | **Volume subplot and basic overlays** (SMA 20/50) computed in the client from the candles. | Useful context for illiquid stocks | S |
| M7 | **Dynamic symbols:** fetch `/stocks/tickers` once a day (cached), with the hardcoded list as fallback (as the first commit did). Filter out `OLD_SYMBOLS` and odd codes like `KSL361`. | D8 without manual upkeep | S |
| M8 | **Better empty states for illiquid stocks:** "No trades for NIU between … The last trade was 2026-09-14 — show from there?" | Common case on PNGX | S |

### Longer-term options (P3, choose based on usage and Q6)

| # | Option | Value | Cost / risk | Recommendation |
|---|---|---|---|---|
| L1 | **Static data snapshot pipeline.** A GitHub Action runs after PNGX closes on weekdays. It fetches EOD OHLCV for all active symbols, normalises it, and commits `data/{SYMBOL}.json` + `data/index.json` (or publishes them as a Pages artefact). The page reads same-origin JSON first and uses the live API only to fill in today's data. | **Biggest reliability gain:** no cold starts, no CORS, no host churn for viewers, instant loads, works offline, long history for free. The API breaking becomes a CI alert, not a user-facing outage. | Needs permission (Q6). Adds a few hundred KB per year to the repo. Action minutes are negligible. | **Recommended** once Q6 is cleared |
| L2 | **PWA:** web manifest + service worker that caches the app shell and data | Installable on Android, works offline, good for patchy connectivity | Low; take care with cache invalidation | Do after L1 |
| L3 | **Market overview page:** a grid of mini-charts or sparklines for all symbols with % change. Compare mode (2–3 symbols normalised to 100). | Turns a single-chart tool into a useful daily dashboard | Medium; much easier after L1 (one JSON per symbol) | Do if Q3 shows real users |
| L4 | **Live updates via NUKU SSE** (`/events?topics=tickers:BSP`) | "Live" feel during trading hours | Needs Redis upstream, free-tier reliability is doubtful, and little value for EOD data | Not now |
| L5 | **Contribute upstream:** send a PR or issue to NUKU to fix the `/historicals` 301 dropping the query string, publish a real OpenAPI spec, and announce host changes | Fixes the root cause of R1 for every client | Depends on the upstream maintainer | Do it; it's cheap goodwill (open an issue) |
| L6 | **Self-hosted proxy or cache** (Cloudflare Worker / Deno Deploy) in front of NUKU | Hides host churn, adds CORS and caching | New infrastructure to run; overlaps with L1 | Only if L1 is not allowed |
| L7 | **Internationalisation (Tok Pisin labels)** | Wider reach in PNG | Translation effort | Nice-to-have, after L3 |

---

## 7. Suggested Implementation Order and Vertical Slices

Each slice can ship on its own, leaves `main` deployable, and has a clear acceptance test. Slices 1–3 are the **"next phase"** that §8 measures.

| Slice | Contents | Acceptance criteria | Est. |
|---|---|---|---|
| **1. "It works again"** | P0.1–P0.5, Q4 (pin/vendor) | Live site renders BSP with the default range from a cold start. No `b4a.run` in the source. Unit-level check: `normalizeOhlc` returns candles for both payload shapes. ApexCharts version pinned. | 1 day |
| **2. "It's correct"** | Q1 (TZ), Q2 (race), Q10 (symbols), Q7 (freshness/disclaimer) | With TZ=Pacific/Port_Moresby the default end date is today. The race scenario in Appendix B.3 shows the *last selected* symbol. Every chart shows its "last trade" date. ADY and PLC are selectable. | 1 day |
| **3. "It's pleasant on a phone"** | Q3, Q5, Q6, Q8 | No horizontal scroll at 360–414 px. Presets and auto-load work. Shared URL `?s=KSL&from=…&to=…` reproduces the chart. Status changes are announced by screen readers. | 1–2 days |
| **4. "It stays working"** | M1, M2, M3, Q9 | CI green on PR. Unit tests cover the adapter and dates. Playwright smoke test passes. Scheduled contract check opens an issue when the API shape or host breaks (test it by pointing the check at a bogus host once). Licence and README done. | 2–3 days |
| **5. "It's fast and finance-grade"** | M4, M5, M6, M7, M8 | Second view of a chart renders from cache in < 300 ms, then refreshes. No weekend gaps. Volume shown. JS payload (gzipped) at most about 100 KB if migrated. | 3–5 days |
| **6. "It doesn't depend on the API being awake"** | L1 (after Q6), then L2 | Page loads candles from same-origin JSON with the API blocked (devtools). Daily Action updates data on trading days and alerts on failure. | 2–3 days |
| *7+* | L3, L5, L7 as demand shows | n/a | n/a |

**Why this order:** Slice 1 is the only thing users notice right now. Slice 2 fixes ways the app shows wrong data, which hurt trust more than missing features. Slice 3 serves the likely main audience (phones). Slice 4 stops a repeat of the six-month silent outage, so it should land **before** large refactors (5) and new data paths (6), which it protects.

---

## 8. Success Metrics and Definition of Done (next phase = Slices 1–4)

### 8.1 Definition of Done

- [ ] Live GitHub Pages site loads a candlestick chart for every active symbol that has data in the last 12 months. Symbols with no data show a clear empty state, not an error.
- [ ] No hardcoded dead host. API base and path live in one config object, and the only payload handling is `normalizeOhlc`.
- [ ] Default date range equals *[today − 30 days, today]* in the user's local calendar (tested under UTC+10, UTC and UTC−5).
- [ ] Changing symbol or range while a load is running never shows another symbol's data (automated test).
- [ ] No horizontal scrolling at 360 px width; touch targets ≥ 40 px.
- [ ] Third-party script pinned with SRI, or vendored.
- [ ] Every rendered chart shows its last trade date and data source. Cached or stale data is clearly labelled.
- [ ] `#status` is an ARIA live region, and the chart has a text summary.
- [ ] CI runs unit and smoke tests on every PR. A scheduled contract check exists and has been shown to open an issue on failure.
- [ ] `LICENSE` present. README has the live URL, accurate setup, known limitations and correct credits. Issue #1 is answered and closed.

### 8.2 Metrics

| Metric | Today (estimated) | Target |
|---|---|---|
| Successful chart loads (contract check, daily) | ~0 % (dead host) | ≥ 95 % of days |
| Time to first chart, warm API | n/a | < 3 s on a 4G profile |
| Time to first chart, cold API | n/a (fails after ~61–64 s) | < 30 s, or instant from cache or snapshot |
| Time to detect upstream breakage | > 3 months (issue #1) | < 24 h (automated issue) |
| JS transferred (gzipped) | ~289 KB ApexCharts + ~4 KB app | ≤ 300 KB now; ≤ 100 KB after M5 |
| Automated tests | 0 | ≥ 15 unit + 3 browser smoke tests |
| Lighthouse accessibility (mobile) | not measured | ≥ 90 |

---

## 9. Immediate Next Actions (start today)

1. **Probe the API** from a normal network:
   ```sh
   curl -si 'https://nuku.zeabur.app/api/v2/stocks/historicals/BSP?start=2025-10-01&end=2025-12-01' | head -40
   curl -si 'https://nuku.zeabur.app/api/v2/historicals/BSP?start=2025-10-01&end=2025-12-01' | head -20   # expect a 301 that drops the query string
   curl -si 'https://nuku.zeabur.app/api/v2/stocks/tickers' | head -40
   ```
   Note the status, `Access-Control-Allow-Origin`, and body shape. This answers Q1/Q2/Q4/Q7.
2. **Create a branch** `fix/restore-api`, then add `CONFIG` and `normalizeOhlc` (Appendix C.1) and switch to `/stocks/historicals/:code`.
3. **Apply the three one-line fixes** in the same PR: the `fmt()` local-date fix (C.2), the mobile media query (C.4), and `chart.background:'transparent'`. Pin the ApexCharts version with SRI (C.5).
4. **Add the in-flight guard** (C.3) and test it by hand: choose BSP, Load, quickly choose KSL, press Enter. The chart must show KSL.
5. **Deploy, check on a phone, then reply on and close issue #1.**
6. **Ask the NUKU author on issue #1** about (a) the `/historicals` redirect dropping the query string, and (b) permission to publish a daily static snapshot (Q6). This unblocks Slice 6.
7. Add `LICENSE` (MIT) and fix the README (live URL, credits, setup).

---

## Appendix A: Code map of `index.html`

| Lines | Element |
|---|---|
| 7 | ApexCharts `<script>` (unpinned CDN) |
| 9–24 | CSS variables and layout; 17 = controls grid (not responsive) |
| 28–31 | Header + "Powered by NUKU API" link |
| 38–51 | Hardcoded `<select>` of 11 symbols |
| 54–59 | Date inputs (no `min`/`max`) |
| 65–66 | `#status` (no live region), `#chart` |
| 75–83 | Config constants: `BASE`, retry timeouts, backoff base, cache prefix/TTL |
| 92 | `fmt()`: time zone bug (D3) |
| 96–102 | `initDates()`: default range of 30 days |
| 105–118 | `fetchWithTimeout()` with `AbortController`, `Accept: application/json` |
| 122–127 | `isTransient()`: AbortError, TypeError, 502/503/504 |
| 130–147 | `localStorage` cache read and write |
| 150–152 | `warmUp()` |
| 154–177 | `fetchOHLCOnce()`: request + parsing (D2 at 172) |
| 179–195 | `fetchOHLC()`: retry loop with exponential backoff + jitter |
| 211–225 | `ensureChart()`: ApexCharts options |
| 233–285 | `loadChart()`: validation, load, cache fallback, error messages |
| 288–294 | `showRetry()` |
| 296–306 | Event wiring; Enter shortcut (D4); warm-up call |

## Appendix B: Verification log

Run in a sandbox on 2026-12-20. The analysis environment's network policy blocked the API hosts, so the live API was **not** called. The browser tests used Playwright (Chromium), with the CDN and API requests intercepted and served from local files.

1. **Rendering with the old payload shape, ApexCharts 8.10.1 (from npm):** 2 mocked candles render. Status `BSP · 2026-11-19 → 2026-12-19 · 2 candles`. The chart background is grey, not the card colour. There is a gap on the x-axis between the Friday and Monday candles.
2. **New upstream payload shape** `{status, historical:[{date,open,high,low,close,vol_today}]}`: status `No candles for BSP in 2026-11-19 → 2026-12-19.` → **D2 confirmed**.
3. **Race:** BSP response delayed 3 s, KSL 0.3 s. Click Load on BSP, then choose KSL and press Enter. The final dropdown shows `KSL` while the y-axis labels show BSP's price levels (9.5–11 vs KSL's ~50) → **D4 confirmed**.
4. **Time zone:** Node with `TZ=Pacific/Port_Moresby` and `TZ=Australia/Brisbane`: local 2026-12-20 → `fmt` gives `2026-12-19`. With `UTC` and `America/New_York` the date is correct. In the browser test (timezone Port Moresby, real clock 2026-12-20 20:40 local) the default end date was `2026-12-19` → **D3 confirmed**.
5. **Mobile:** at 375 × 800 the controls row and the chart overflow to the right (the page scrolls sideways) → **D6 confirmed**.
6. **Bundle sizes (gzipped, from the npm tarballs):** `apexcharts@8.10.1/dist/apexcharts.min.js` ≈ 289 KB; `lightweight-charts@5.4.0` standalone production ≈ 63 KB.
7. **Upstream source reviewed:** `chrisaugu/pngx-api` `README.md`, `routes/v2.js` (routes `/historicals/:code`, `/stocks/historicals/:code`, `/stocks/:code/prices`, `/stocks/:code/ohlcv`, `/stocks/tickers`), `constants.js` (`COMPANIES`, `OLD_SYMBOLS`, `SYMBOLS`), `middlewares.js` (CORS, rate limit).

## Appendix C: Starter code sketches

These are sketches to start from, not drop-in patches. Check field names against the probe in §9 step 1.

**C.1 Config and adapter**
```js
const params = new URLSearchParams(location.search);
const CONFIG = {
  apiBase: params.get('api') || 'https://nuku.zeabur.app/api/v2',
  historicalsPath: (code) => `/stocks/historicals/${encodeURIComponent(code)}`,
};

function normalizeOhlc(json) {
  const rows = Array.isArray(json) ? json
             : Array.isArray(json?.historical) ? json.historical
             : Array.isArray(json?.data) ? json.data
             : [];
  const pick = (r, ...keys) => { for (const k of keys) if (r?.[k] != null) return r[k]; };
  const candles = rows.map(r => ({
      x: new Date(pick(r, 't', 'time', 'date')),
      o: num(pick(r, 'o', 'open')),  h: num(pick(r, 'h', 'high')),
      l: num(pick(r, 'l', 'low')),   c: num(pick(r, 'c', 'close')),
      v: num(pick(r, 'v', 'volume', 'vol_today')),
    }))
    .filter(k => !isNaN(k.x) && [k.o, k.h, k.l, k.c].every(Number.isFinite)
                 && k.l <= Math.min(k.o, k.c) && Math.max(k.o, k.c) <= k.h)
    .sort((a, b) => a.x - b.x);
  const lastUpdated = json?.last_updated ? new Date(json.last_updated) : candles.at(-1)?.x ?? null;
  return { candles, lastUpdated };
}
```

**C.2 Local-date formatting (fixes D3)**
```js
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
```

**C.3 In-flight guard (fixes D4)**
```js
let current = { id: 0, controller: null };
async function loadChart() {
  current.controller?.abort();
  const id = ++current.id;
  const controller = new AbortController();
  current = { id, controller };
  try {
    const result = await fetchOHLC(symbol, start, end, { signal: controller.signal });
    if (id !== current.id) return;            // a newer request superseded this one
    render(result);
  } catch (err) {
    if (id !== current.id || err.name === 'AbortError' && controller.signal.aborted) return;
    showError(err);
  } finally {
    if (id === current.id) setLoading(false);
  }
}
```
*(Pass `signal` through `fetchWithTimeout`. Use `AbortSignal.any([signal, timeoutSignal])`, or chain the signals by hand for older browsers.)*

**C.4 Responsive controls (fixes D6)**
```css
@media (max-width: 640px) {
  .controls { grid-template-columns: 1fr 1fr; }
  .controls > div:first-child, .controls > div:last-child { grid-column: 1 / -1; }
  #chart { min-height: 360px; }
}
```

**C.5 Pinned dependency (fixes D7)**
```html
<script src="https://cdn.jsdelivr.net/npm/apexcharts@X.Y.Z/dist/apexcharts.min.js"
        integrity="sha384-…" crossorigin="anonymous"></script>
<!-- or vendor it: <script src="vendor/apexcharts-X.Y.Z.min.js"></script> -->
```
Generate the hash with `curl -s URL | openssl dgst -sha384 -binary | openssl base64 -A`.
