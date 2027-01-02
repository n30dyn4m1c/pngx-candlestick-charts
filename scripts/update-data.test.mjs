// Run with: node --test scripts/update-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, readResponse, mergeRows, serialise } from './update-data.mjs';

const HEADER = 'Date,Short Name,Bid,Offer,Last,Close,High,Low,Open,Chg. Today,Vol. Today,Num. Trades';

test('parseCsv reads date, close and volume from every row (real KSL file)', () => {
  const csv = `${HEADER}\n22/12/2026, KSL ,0,3.8,3.8,3.8,4.95,3.78,3.78,0.02,6548,2\n23/12/2026, KSL ,0,3.8,3.8,3.8,4.95,3.78,3.78,0,0,0\n`;
  assert.deepEqual(parseCsv(csv), [['2026-12-22', 3.8, 6548], ['2026-12-23', 3.8, 0]]);
});

test('parseCsv accepts the header without spaces and CRLF (real CCP file)', () => {
  const csv = 'Date,Short Name,Bid,Offer,Last,Close,High,Low,Open,Chg.Today,Vol.Today,Num.Trades\r\n22/12/2026,CCP,4.66,0,4.66,4.66,4.67,4.59,4.66,0,1338,2\r\n';
  assert.deepEqual(parseCsv(csv), [['2026-12-22', 4.66, 1338]]);
});

test('parseCsv leaves out days with no price (real NIU file)', () => {
  assert.deepEqual(parseCsv(`${HEADER}\n22/12/2026, NIU ,0,0,0,0,0,0,0,0,0,0\n`), []);
});

test('parseCsv rejects HTML, and marks it as worth retrying', () => {
  assert.throws(() => parseCsv('<html><head></head></html>'), (err) => /HTML page/.test(err.message) && err.retry);
});

test('readResponse returns the body of a 200', () => {
  assert.equal(readResponse(`${HEADER}\nrow\n\n200`), `${HEADER}\nrow\n`);
});

test('readResponse retries the bot filter\'s 202, rate limits and server errors, but not other statuses', () => {
  const page = '<html><head><meta http-equiv="refresh" content="0;/.well-known/sgcaptcha/"></meta></head></html>';
  assert.throws(() => readResponse(`${page}\n202`), (err) => /^HTTP 202: .*sgcaptcha/.test(err.message) && err.retry === true);
  for (const status of [429, 500, 503]) assert.throws(() => readResponse(`\n${status}`), (err) => err.message === `HTTP ${status}` && err.retry === true);
  for (const status of [403, 404]) assert.throws(() => readResponse(`\n${status}`), (err) => err.message === `HTTP ${status}` && err.retry === false);
});

test('parseCsv rejects unexpected headers and files without rows', () => {
  assert.throws(() => parseCsv(''), /unexpected CSV header/);
  assert.throws(() => parseCsv('Date,Close,Volume\n22/12/2026,1,2\n'), /unexpected CSV header/);
  assert.throws(() => parseCsv(HEADER.replace('Last,Close', 'Close,Last')), /unexpected CSV header/);
  assert.throws(() => parseCsv(`${HEADER}\n`), /no data rows/);
});

test('parseCsv rejects rows it cannot read', () => {
  const row = (date, close, volume) => `${HEADER}\n${date},BSP,0,0,1,${close},1,1,1,0,${volume},0\n`;
  assert.deepEqual(parseCsv(row('22/12/2026', '1.5', '10')), [['2026-12-22', 1.5, 10]]);
  for (const bad of [
    row('2026-12-22', '1.5', '10'), row('31/02/2026', '1.5', '10'), row('12/22/2026', '1.5', '10'),
    row('22/12/2026', '', '10'), row('22/12/2026', 'n/a', '10'), row('22/12/2026', '-1', '10'),
    row('22/12/2026', '1.5', ''), row('22/12/2026', '1.5', '-'), row('22/12/2026', '1.5', '1.5'),
    row('22/12/2026', '1.5', '1,000'), `${HEADER}\n22/12/2026,BSP\n`,
  ]) assert.throws(() => parseCsv(bad), /unreadable row/, bad);
});

test('mergeRows sorts, removes duplicate dates and lets incoming rows win', () => {
  const old = [['2026-01-01', 1, 0], ['2026-01-02', 2, 5]];
  const incoming = [['2026-01-03', 4, 0], ['2026-01-02', 3, 9]];
  const merged = mergeRows(old, incoming);
  assert.deepEqual(merged, [['2026-01-01', 1, 0], ['2026-01-02', 3, 9], ['2026-01-03', 4, 0]]);
  assert.deepEqual(mergeRows(merged, incoming), merged);
});

test('serialise writes sorted symbols, one row per line', () => {
  const text = serialise({ KSL: [['2026-12-24', 3.8, 0]], BSP: [['2026-12-23', 27.8, 0], ['2026-12-24', 27.8, 0]] });
  assert.equal(text, '{\n  "BSP": [\n    ["2026-12-23",27.8,0],\n    ["2026-12-24",27.8,0]\n  ],\n  "KSL": [\n    ["2026-12-24",3.8,0]\n  ]\n}\n');
});
