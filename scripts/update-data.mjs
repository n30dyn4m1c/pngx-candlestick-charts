#!/usr/bin/env node
// Downloads daily OHLC data for PNGX-listed equities and stores it as static
// JSON under data/, so the GitHub Pages site can read it same-origin (no CORS,
// no third-party API to go down).
//
// Usage:
//   node scripts/update-data.mjs                 # fetch every symbol from PNGX
//   node scripts/update-data.mjs BSP KSL         # only these symbols
//   node scripts/update-data.mjs --from-dir dir  # import local CSVs (dir/BSP.csv, ...)
//   node scripts/update-data.mjs --rebuild       # re-apply candle rules to data/, no download
//
// Source: https://www.pngx.com.pg/data/{SYMBOL}.csv. Each file holds only the
// most recent trading day, so history exists only because every run merges
// that day into data/{SYMBOL}.json. A day that no run captures is lost.
//
// Requires Node 18+ and, ideally, curl. No npm dependencies.

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);

export const SYMBOLS = ['BSP', 'CCP', 'CGA', 'CPL', 'KAM', 'KSL', 'NEM', 'NGP', 'NIU', 'SST', 'STO'];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'data');
const PNGX_URL = (sym) => `https://www.pngx.com.pg/data/${sym}.csv?ssl=1`;
const TIMEOUT_MS = 30000;
const ATTEMPTS = 3;
const PAUSE_BETWEEN_SYMBOLS_MS = 4000; // stay polite to PNGX's bot filter
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Keep the request minimal: this is what PNGX has served the CSV to from
// GitHub's runners. Nothing identifying about the repo owner goes here.
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };

// ---------------------------------------------------------------------------
// CSV parsing
// ---------------------------------------------------------------------------

// Minimal RFC 4180 parser: handles quoted fields, escaped quotes, CRLF.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

// Header names vary in punctuation/case ("Chg. Today", "Vol Today", "CLOSE"),
// so compare them with everything but letters stripped.
const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
const COLUMN_ALIASES = {
  date:   ['date', 'tradedate', 'tradingdate', 'day', 'time', 'timestamp'],
  open:   ['open', 'openprice', 'opening', 'o'],
  close:  ['close', 'closeprice', 'closingprice', 'c'],
  last:   ['last', 'lastprice', 'lasttrade', 'lasttraded'],
  volume: ['voltoday', 'volume', 'vol', 'volumetoday', 'v'],
};

export function mapColumns(header) {
  const n = header.map(norm);
  const map = {};
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    const idx = aliases.map((a) => n.indexOf(a)).find((i) => i >= 0);
    if (idx !== undefined) map[key] = idx;
  }
  return map;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
function iso(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d);
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// Returns YYYY-MM-DD or null. Slash/dash dates with the day first are assumed
// to be DD/MM/YYYY (PNG convention) unless the first number can't be a day.
export function parseDate(raw) {
  const s = String(raw).trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return iso(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a > 12 || b <= 12 ? iso(m[3], b, a) : iso(m[3], a, b);
  }
  if ((m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s,-]+(\d{2,4})$/))) {
    const mon = MONTHS[m[2].toLowerCase()];
    return mon ? iso(m[3], mon, m[1]) : null;
  }
  if ((m = s.match(/^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})$/))) {
    const mon = MONTHS[m[1].toLowerCase()];
    return mon ? iso(m[3], mon, m[2]) : null;
  }
  return null;
}

const num = (s) => {
  if (s === undefined) return NaN;
  const t = String(s).replace(/[,\s$]/g, '');
  return t === '' || t === '-' ? NaN : Number(t);
};
const pos = (x) => Number.isFinite(x) && x > 0;

// Converts CSV text into sorted [date, open, high, low, close, volume] rows.
// Builds a stored row [date, open, high, low, close, volume] from a day's
// open, close and volume.
//
// PNGX's High and Low columns are NOT the day's range: they stay the same
// from day to day and show a spread even on days with zero volume (e.g. NEM
// 490/450, CPL 1.11/0.60), so they look like longer-period extremes. They
// are ignored, and the candle spans open→close only. A day with no trades
// (volume 0) is a flat line at the close. Unknown volume (null) is treated
// as a trading day.
export function toCandle(date, o, c, v) {
  if (!pos(o) || v === 0) o = c;
  return [date, o, Math.max(o, c), Math.min(o, c), c, Number.isFinite(v) ? v : null];
}

export function csvToRows(text) {
  const table = parseCsv(text);
  if (!table.length) throw new Error('empty file');
  if (/^\s*<(!doctype|html)/i.test(text)) {
    const snippet = text.replace(/\s+/g, ' ').slice(0, 300);
    throw new Error(`got an HTML page, not CSV (blocked or moved?): ${snippet}`);
  }
  const cols = mapColumns(table[0]);
  if (cols.date === undefined || (cols.close === undefined && cols.last === undefined)) {
    throw new Error(`unrecognised CSV header: ${JSON.stringify(table[0])}`);
  }
  const byDate = new Map();
  for (const r of table.slice(1)) {
    const date = parseDate(r[cols.date] ?? '');
    if (!date) continue;
    let c = num(r[cols.close]);
    if (!pos(c)) c = num(r[cols.last]);
    if (!pos(c)) continue;
    byDate.set(date, toCandle(date, num(r[cols.open]), c, num(r[cols.volume])));
  }
  return [...byDate.values()].sort((a, b) => a[0].localeCompare(b[0]));
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

// PNGX's server drops connections from Node's built-in fetch ("other side
// closed") but serves curl normally, so download with curl when available.
async function curlText(url) {
  const args = ['-sS', '-L', '--max-time', String(TIMEOUT_MS / 1000), '-w', '\n%{http_code}'];
  for (const [k, v] of Object.entries(HEADERS)) args.push('-H', `${k}: ${v}`);
  args.push(url);
  const { stdout } = await execFileP('curl', args, { maxBuffer: 20 * 1024 * 1024 });
  const cut = stdout.lastIndexOf('\n');
  const status = Number(stdout.slice(cut + 1));
  if (status < 200 || status >= 300) throw Object.assign(new Error(`HTTP ${status}`), { status });
  return stdout.slice(0, cut);
}

async function nodeFetchText(url) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return await res.text();
}

let haveCurl = true;
async function fetchText(url) {
  let lastErr;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      if (haveCurl) {
        try { return await curlText(url); }
        catch (err) { if (err.code !== 'ENOENT') throw err; haveCurl = false; }
      }
      return await nodeFetchText(url);
    } catch (err) {
      if (err.stderr) err.message = String(err.stderr).trim() || err.message; // curl's own message
      // Node's fetch reports network problems as a bare "fetch failed"; the
      // useful part (ENOTFOUND, certificate errors, resets) is in err.cause.
      const c = err.cause;
      if (c) err.message += ` (${[c.code, c.message].filter(Boolean).join(': ')})`;
      lastErr = err;
      if (err.status && err.status < 500 && err.status !== 429) break; // permanent
      if (attempt < ATTEMPTS) await sleep(2000 * attempt);
    }
  }
  throw lastErr;
}

// PNGX's bot filter sometimes answers with an HTML page instead of the CSV,
// apparently when it sees a burst of requests. It clears after a pause, so
// treat that as temporary and retry with growing waits.
const HTML_RETRY_WAITS_MS = [15000, 45000];
async function fromPngx(sym) {
  for (let i = 0; ; i++) {
    try {
      return csvToRows(await fetchText(PNGX_URL(sym)));
    } catch (err) {
      if (!/HTML page/.test(err.message) || i >= HTML_RETRY_WAITS_MS.length) throw err;
      console.warn(`${sym}: got HTML instead of CSV, retrying in ${HTML_RETRY_WAITS_MS[i] / 1000}s`);
      await sleep(HTML_RETRY_WAITS_MS[i]);
    }
  }
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

// One row per line keeps git diffs small and readable.
function serialise(sym, rows) {
  const body = rows.map((r) => '    ' + JSON.stringify(r)).join(',\n');
  return `{\n  "symbol": ${JSON.stringify(sym)},\n  "columns": ["date", "open", "high", "low", "close", "volume"],\n  "rows": [\n${body}\n  ]\n}\n`;
}

// Incoming rows win. Every row is rebuilt with toCandle, so stored history
// always follows the current candle rules.
export function mergeRows(existing, incoming) {
  const byDate = new Map(existing.map((r) => [r[0], r]));
  for (const r of incoming) byDate.set(r[0], r);
  return [...byDate.values()]
    .map(([d, o, , , c, v]) => toCandle(d, o, c, v))
    .sort((a, b) => a[0].localeCompare(b[0]));
}

async function writeIfChanged(path, content) {
  const prev = existsSync(path) ? await readFile(path, 'utf8') : null;
  if (prev === content) return false;
  await writeFile(path, content);
  return true;
}

async function store(sym, incoming) {
  const path = join(DATA_DIR, `${sym}.json`);
  const existing = (await readJson(path, { rows: [] })).rows || [];
  const rows = mergeRows(existing, incoming);
  const changed = await writeIfChanged(path, serialise(sym, rows));
  return { rows, added: rows.length - existing.length, changed };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(argv) {
  let fromDir = null;
  const wanted = [];
  let rebuild = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--from-dir') fromDir = argv[++i];
    else if (argv[i] === '--rebuild') rebuild = true;
    else wanted.push(argv[i].toUpperCase());
  }
  await mkdir(DATA_DIR, { recursive: true });

  // Re-apply the candle rules to stored data without downloading anything.
  if (rebuild) {
    for (const f of (await readdir(DATA_DIR)).filter((f) => /^[A-Z0-9]+\.json$/.test(f))) {
      const sym = f.replace(/\.json$/, '');
      const { changed } = await store(sym, []);
      console.log(`${sym}: ${changed ? 'rebuilt' : 'already up to date'}`);
    }
    return;
  }

  let symbols = wanted.length ? wanted : SYMBOLS;
  const localFiles = new Map(); // SYMBOL -> file name as it exists on disk
  if (fromDir) {
    for (const f of await readdir(fromDir)) {
      if (/\.csv$/i.test(f)) localFiles.set(f.replace(/\.csv$/i, '').toUpperCase(), f);
    }
    if (!wanted.length) symbols = [...localFiles.keys()];
  }
  // Symbols become file names and URL path segments, so allow tickers only.
  const bad = symbols.filter((s) => !/^[A-Z0-9]{1,8}$/.test(s));
  if (bad.length) throw new Error(`invalid symbol(s): ${bad.join(', ')}`);

  const manifestPath = join(DATA_DIR, 'index.json');
  const manifest = await readJson(manifestPath, { symbols: {} });
  manifest.symbols ||= {};
  let ok = 0;

  for (const [i, sym] of symbols.entries()) {
    if (i > 0 && !fromDir) await sleep(PAUSE_BETWEEN_SYMBOLS_MS);
    const sources = fromDir
      ? [['file', async () => {
          if (!localFiles.has(sym)) throw new Error(`no ${sym}.csv in ${fromDir}`);
          return csvToRows(await readFile(join(fromDir, localFiles.get(sym)), 'utf8'));
        }]]
      : [['pngx', () => fromPngx(sym)]];
    let done = false;
    for (const [name, load] of sources) {
      try {
        const incoming = await load();
        if (!incoming.length) throw new Error('no usable rows');
        const { rows, added, changed } = await store(sym, incoming);
        const first = rows[0][0], last = rows[rows.length - 1][0];
        manifest.symbols[sym] = { first, last, count: rows.length };
        console.log(`${sym}: ${name} ok — ${incoming.length} rows fetched, ${added} new, ${rows.length} total (${first} → ${last})${changed ? '' : ', unchanged'}`);
        ok++; done = true;
        break;
      } catch (err) {
        console.warn(`${sym}: ${name} failed — ${err.message}`);
      }
    }
    if (!done) console.warn(`${sym}: no source worked; keeping existing data`);
  }

  // Only bump `updated` when some symbol's data actually moved, so runs that
  // find nothing new produce no commit.
  const ordered = Object.fromEntries(Object.keys(manifest.symbols).sort().map((k) => [k, manifest.symbols[k]]));
  const prev = await readJson(manifestPath, { symbols: {} });
  const updated = JSON.stringify(prev.symbols) === JSON.stringify(ordered) ? prev.updated : new Date().toISOString();
  await writeIfChanged(manifestPath, JSON.stringify({ updated: updated ?? null, symbols: ordered }, null, 2) + '\n');

  console.log(`\n${ok}/${symbols.length} symbols updated.`);
  if (ok === 0) process.exitCode = 1; // surface a total outage as a failed run
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((err) => { console.error(err); process.exitCode = 1; });
}
