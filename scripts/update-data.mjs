#!/usr/bin/env node
// Downloads daily close and volume for PNGX-listed equities and merges them
// into data/pngx.json, which the GitHub Pages site reads.
//
// Usage: node scripts/update-data.mjs
//
// Source: https://www.pngx.com.pg/data/{SYMBOL}.csv. Each file holds only the
// last few trading days, so history exists only because every run merges those
// days into data/pngx.json. Exits non-zero if any symbol could not be
// collected, after saving the ones that could.
//
// Requires Node 18+ and curl. No npm dependencies.

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);

const SYMBOLS = ['ADY', 'BSP', 'CCP', 'CGA', 'CPL', 'KAM', 'KSL', 'NEM', 'NGP', 'NIU', 'PLC', 'SST', 'STO'];
const DATA_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'pngx.json');
const PNGX_URL = (sym) => `https://www.pngx.com.pg/data/${sym}.csv?ssl=1`;
const TIMEOUT_S = 30;
const BATCH_SIZE = 4;
// PNGX's bot filter sometimes answers with an HTML page for a while. Symbols
// that failed for a passing reason are retried together after these waits.
const RETRY_WAITS_MS = [15000, 45000];

// ---------------------------------------------------------------------------
// CSV parsing
// ---------------------------------------------------------------------------

// Compared with whitespace removed: PNGX writes both "Vol. Today" and "Vol.Today".
const HEADER = 'Date,ShortName,Bid,Offer,Last,Close,High,Low,Open,Chg.Today,Vol.Today,Num.Trades';
const COLUMNS = HEADER.split(',');
const DATE = COLUMNS.indexOf('Date');
const CLOSE = COLUMNS.indexOf('Close');
const VOLUME = COLUMNS.indexOf('Vol.Today');

// DD/MM/YYYY → YYYY-MM-DD, or null if it isn't a real date.
function parseDate(s) {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

// Returns [date, close, volume] rows. Days without a price (close 0) are left
// out, so the result is empty for a listing PNGX publishes no price for.
// Throws on anything unexpected rather than guessing.
export function parseCsv(text) {
  if (/^\s*</.test(text)) {
    const snippet = text.replace(/\s+/g, ' ').slice(0, 200);
    throw Object.assign(new Error(`got an HTML page, not CSV: ${snippet}`), { retry: true });
  }
  const [header, ...lines] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (header?.replace(/\s/g, '') !== HEADER) throw new Error(`unexpected CSV header: ${JSON.stringify(header ?? '')}`);
  if (!lines.length) throw new Error('no data rows');
  const rows = [];
  for (const line of lines) {
    const cells = line.split(',').map((c) => c.trim());
    const date = parseDate(cells[DATE]);
    const close = Number(cells[CLOSE] || NaN);
    const volume = Number(cells[VOLUME] || NaN);
    if (cells.length !== COLUMNS.length || !date || !(close >= 0 && close < Infinity) || !(Number.isInteger(volume) && volume >= 0)) {
      throw new Error(`unreadable row: ${JSON.stringify(line)}`);
    }
    if (close > 0) rows.push([date, close, volume]);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

// Sorted, one row per date. Incoming rows win, so a part-day volume stored by
// a run during trading hours is corrected by the next run.
export function mergeRows(existing, incoming) {
  const byDate = new Map([...existing, ...incoming].map((r) => [r[0], r]));
  return [...byDate.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// One row per line keeps git diffs small and readable.
export function serialise(data) {
  const symbols = Object.keys(data).sort().map((sym) =>
    `  ${JSON.stringify(sym)}: [\n${data[sym].map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`);
  return `{\n${symbols.join(',\n')}\n}\n`;
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

// Takes the body followed by a line with the HTTP status, as curl prints them,
// and returns the body. PNGX's bot filter sends its HTML page with status 202,
// so that is a passing block to retry, like a 429 or a server error.
export function readResponse(stdout) {
  const cut = stdout.lastIndexOf('\n');
  const body = stdout.slice(0, cut);
  const status = Number(stdout.slice(cut + 1));
  if (status !== 200) {
    const snippet = body.replace(/\s+/g, ' ').trim().slice(0, 200);
    throw Object.assign(new Error(`HTTP ${status}${snippet && `: ${snippet}`}`),
      { retry: status === 202 || status === 429 || status >= 500 });
  }
  return body;
}

// PNGX drops connections from Node's built-in fetch but serves curl normally.
async function fetchCsv(sym) {
  let stdout;
  try {
    ({ stdout } = await execFileP('curl', ['-sS', '-L', '--max-time', String(TIMEOUT_S),
      '-H', 'User-Agent: Mozilla/5.0', '-w', '\n%{http_code}', PNGX_URL(sym)]));
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error('curl is not installed');
    throw Object.assign(new Error(String(err.stderr || err.message).trim()), { retry: true });
  }
  return readResponse(stdout);
}

// Fetches the symbols in small parallel batches: { rows: Map, errors: Map }.
async function fetchAll(symbols) {
  const rows = new Map(), errors = new Map();
  for (let i = 0; i < symbols.length; i += BATCH_SIZE) {
    await Promise.all(symbols.slice(i, i + BATCH_SIZE).map(async (sym) => {
      try { rows.set(sym, parseCsv(await fetchCsv(sym))); }
      catch (err) { errors.set(sym, err); }
    }));
  }
  return { rows, errors };
}

async function main() {
  // No fallback if this fails: starting from an empty object would wipe the history.
  const before = await readFile(DATA_FILE, 'utf8');
  const data = JSON.parse(before);

  const { rows, errors } = await fetchAll(SYMBOLS);
  for (const wait of RETRY_WAITS_MS) {
    const again = [...errors].filter(([, err]) => err.retry).map(([sym]) => sym);
    if (!again.length) break;
    console.warn(`Retrying in ${wait / 1000}s: ${again.join(', ')}`);
    await new Promise((r) => setTimeout(r, wait));
    const next = await fetchAll(again);
    for (const [sym, r] of next.rows) { rows.set(sym, r); errors.delete(sym); }
    for (const [sym, err] of next.errors) errors.set(sym, err);
  }

  for (const sym of SYMBOLS) {
    const incoming = rows.get(sym);
    if (!incoming) continue;
    if (!incoming.length) { console.log(`${sym}: no price published`); continue; }
    const old = data[sym] ?? [];
    data[sym] = mergeRows(old, incoming);
    console.log(`${sym}: ${data[sym].length - old.length} new, ${data[sym].length} total, through ${data[sym].at(-1)[0]}`);
  }

  const after = serialise(data);
  if (after !== before) await writeFile(DATA_FILE, after);
  console.log(after === before ? 'No changes.' : 'Saved data/pngx.json.');

  for (const [sym, err] of errors) console.error(`FAILED ${sym}: ${err.message}`);
  if (errors.size) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exitCode = 1; });
}
