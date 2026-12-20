// Run with: node --test scripts/update-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseDate, csvToRows, mergeRows } from './update-data.mjs';

test('parseCsv handles quotes, escaped quotes and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
});

test('parseDate accepts the common formats', () => {
  assert.equal(parseDate('2026-12-18'), '2026-12-18');
  assert.equal(parseDate('2026-12-18T00:00:00.000Z'), '2026-12-18');
  assert.equal(parseDate('18/12/2026'), '2026-12-18');   // day first (PNG)
  assert.equal(parseDate('05/03/2026'), '2026-03-05');   // ambiguous → day first
  assert.equal(parseDate('12/18/2026'), '2026-12-18');   // can only be month first
  assert.equal(parseDate('18-Dec-2026'), '2026-12-18');
  assert.equal(parseDate('18 December 2026'), '2026-12-18');
  assert.equal(parseDate('Dec 18, 2026'), '2026-12-18');
  assert.equal(parseDate('not a date'), null);
});

test('csvToRows maps a NUKU-style header and fills empty O/H/L', () => {
  const csv = [
    'Date,Short Name,Bid,Offer,Last,Close,High,Low,Open,Chg. Today,Vol. Today,Num. Trades',
    '2026-12-17,BSP,17.40,17.60,17.50,17.50,17.60,17.30,17.40,0.10,"12,500",4',
    '2026-12-18,BSP,17.40,17.60,17.55,17.55,0,0,0,0.05,0,0',
  ].join('\n');
  assert.deepEqual(csvToRows(csv), [
    ['2026-12-17', 17.4, 17.6, 17.3, 17.5, 12500],
    ['2026-12-18', 17.55, 17.55, 17.55, 17.55, 0],
  ]);
});

test('csvToRows parses a real PNGX file (Dec 2026)', () => {
  const csv = 'Date,Short Name,Bid,Offer,Last,Close,High,Low,Open,Chg. Today,Vol. Today,Num. Trades\n'
    + '18/12/2026,BSP,27.78,27.8,27.79,27.79,28.65,24.55,27.8,-0.01,35784,2\n';
  assert.deepEqual(csvToRows(csv), [['2026-12-18', 27.8, 28.65, 24.55, 27.79, 35784]]);
});

test('csvToRows falls back to Last when Close is empty, sorts, dedupes', () => {
  const csv = 'DATE,OPEN,HIGH,LOW,LAST,VOLUME\n18/12/2026,1,2,0.5,1.5,10\n17/12/2026,1,1,1,1,0\n18/12/2026,1,2,0.5,1.6,11\n';
  assert.deepEqual(csvToRows(csv), [
    ['2026-12-17', 1, 1, 1, 1, 0],
    ['2026-12-18', 1, 2, 0.5, 1.6, 11],
  ]);
});

test('csvToRows rejects HTML pages and unknown headers', () => {
  assert.throws(() => csvToRows('<!DOCTYPE html><html>Access denied</html>'), /HTML page/);
  assert.throws(() => csvToRows('foo,bar\n1,2\n'), /unrecognised CSV header/);
});

test('mergeRows keeps history and lets new rows win', () => {
  const old = [['2026-01-01', 1, 1, 1, 1, 0], ['2026-01-02', 2, 2, 2, 2, 0]];
  const neu = [['2026-01-02', 3, 3, 3, 3, 5], ['2026-01-03', 4, 4, 4, 4, 0]];
  assert.deepEqual(mergeRows(old, neu).map((r) => r[1]), [1, 3, 4]);
});
