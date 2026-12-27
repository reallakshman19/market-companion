import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionPairs, publicTrades, quarterChecks, dividendReferences } from '../../shared/book/audit.js';
import { traceSources } from '../../shared/book/sourceTrace.js';

test('NSE signed consideration preserves repeated executions and missing money stays missing', () => {
  const header = 'Date,Symbol,Buy/Sell,Quantity Traded,Trade Price / Wght. Avg. Price\n';
  const row = '24-DEC-2026,DIVISLAB,BUY,68025,12888.00\n';
  const rows = publicTrades(header + row + row + row.replace('BUY', 'SELL') + row.replace('12888.00', ''));
  assert.deepEqual(rows.map(r => r[6]), ['-876706200.00', '-876706200.00', '876706200.00', null]);
  assert.throws(() => publicTrades(header.replace('Symbol', 'Date') + row));
});

test('four adjacent quarters, no duplicate dates, missing source or offsetting differences hidden', () => {
  const csv = 'quarter,provider,filed,source\n' +
    ['2025-12-31,23.36,23.36', '2026-03-31,26.18,38.70', '2026-06-30,29.96,29.96', '2026-09-30,37.80,37.80']
      .map(r => r + ',https://investors.larsentoubro.com/').join('\n');
  assert.deepEqual(quarterChecks(csv).at(-1).slice(1, 5), [117.3, 129.82, 12.52, 'Review']);
  assert.throws(() => quarterChecks(csv.replace('2026-09-30', '2026-06-30')));
  assert.throws(() => quarterChecks(csv.replace('2026-09-30', '2026-12-31')));
  assert.equal(quarterChecks(csv.replace('https:', '')).length, 4);
  assert.equal(quarterChecks(csv.replace('23.36,23.36', '23.36,10.84')).at(-1)[4], 'Review');
});

test('decision coverage excludes missing, future, reused or reversed evidence', () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.UTC(2026,11,27+i)).toISOString().slice(0,10), future: i > 8 }));
  const header = 'symbol,before,after,from,to,receipt\n';
  const row = 'LT,2026-12-27,2027-01-03,Review,Hold,r1\n';
  const results = body => decisionPairs(header + body, days).map(r => r.at(-1));
  assert.deepEqual(results(''), []);
  assert.deepEqual(results(row), ['Review', 'Changed']);
  for (const x of [row + row, row.replace('r1',''), row.replace('01-03','01-09'), row.replace('12-27','12-26'),
    row.replace('2027-01-03','2026-12-27'), row.replace('2026-12-27','2027-01-04')]) assert.ok(results(x).every(r => r === 'Review'));
});

test('single event must match symbol, record date and rate', () => {
  const csv = 'symbol,record,amount,source\nTCS,2026-10-14,12,https://stockanalysis.com/quote/nse/TCS/dividend/\n';
  const event = { Symbol: 'TCS', 'Record date': '2026-10-14', 'Dividend per share': '12' };
  assert.equal(dividendReferences(csv, [event])[0][5], 'Same event and amount');
  assert.equal(dividendReferences(csv.replace('10-14', '10-15'), [event])[0][5], 'Different event');
  assert.equal(dividendReferences(csv.replace(',12,', ',10,'), [event])[0][5], 'Amount differs');
});

test('missing extracts and repeated row references cannot pass trace review', async () => {
  const row = { 'Trade alias': 'TRD-01-001', 'Source alias': 'STMT-01', 'Page or row': 'row 2' };
  const result = await traceSources({ fees: [], pools: [], trades: [row, { ...row, 'Trade alias': 'TRD-01-002' }] }, new Map(), null, new Set(), []);
  assert.ok(result.every(r => r.errors.includes('Reused reference') && r.errors.includes('Missing or unverified source')));
});
