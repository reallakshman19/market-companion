import test from 'node:test';
import assert from 'node:assert/strict';
import { importTotals, actionHistory } from '../server/checks.mjs';
import { readCsv, csvRows, joinFills } from '../../shared/files/tradeTable.js';
import { growthBridge } from '../../shared/rank/basis.js';

test('NSE bulk file headers and missing fee treatment, AFIL 24 Dec 2026', () => {
  const file = readCsv('Date,Symbol,Buy/Sell,Quantity Traded,Trade Price / Wght. Avg. Price\n24-DEC-2026,AFIL,BUY,3487671,7.34');
  const read = charges => importTotals(csvRows(file, { map: file.map, charges }))[0];
  assert.equal(read('unknown').net, null);
  assert.equal(read('unknown').missing, 1);
  assert.equal(read('none').net.toFixed(2), '-25599505.14');
});

test('An intervening sale or missing charge keeps fills distinct', () => {
  const purchase = { kind: 'buy', key: 'AFIL', day: 20261224, price: 7.34, qty: 3487671, charges: null };
  assert.equal(joinFills([purchase, { ...purchase, kind: 'sell' }, purchase]).length, 3);
  assert.equal(joinFills([purchase, { ...purchase, charges: 0 }]).length, 2);
  assert.equal(importTotals(joinFills([purchase, purchase]))[0].missing, 2);
});

test('Reliance bonus keeps cost and an earlier entitlement remains visible after a sale', () => {
  const events = actionHistory([
    ['buy', 20240202, 10, 2915.4], ['bonus', 20241028, 1, null],
    ['sell', 20260701, 10, 1308], ['dividend', 20260719, 20, 6],
  ].map(([kind, day, qty, price], id) => ({ id, kind, day, qty, price, key: 'RELIANCE', account: 'NSE' })));
  assert.equal(events[0].after.cost, 29154);
  assert.equal(events[1].history.filter(h => h.date < '2026-06-05').at(-1).qty, 20);
  assert.equal(events[1].gross, 120);
});

test('Alternative CAGR needs comparable currency, scope and fiscal window', () => {
  const f = { startProfit: 42303, endProfit: 49454, altStart: 423030, altEnd: 494540,
    firstPeriod: 'FY23-26', secondPeriod: 'FY23-26', firstCurrency: 'INR', secondCurrency: 'INR', firstScope: 'group', secondScope: 'group' };
  assert.equal(growthBridge(f).gap.toFixed(4), '0.0000');
  for (const field of ['secondCurrency', 'secondPeriod', 'secondScope', 'altStart']) assert.equal(growthBridge({ ...f, [field]: '' }).gap, null);
});
