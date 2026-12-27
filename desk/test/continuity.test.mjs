import test from 'node:test';
import assert from 'node:assert/strict';
import { statement } from '../server/continuity.mjs';
import { reviewBasis } from '../../shared/rank/basis.js';
import { replay } from '../../shared/book/ledger.js';
import { createDeskLog } from '../server/vault.mjs';
import { createStore } from '../server/store.mjs';

// TCS consolidated FY23 and FY26, trailing Sep earnings, StockAnalysis quote and ratios.
test('A period label does not overwrite the dated quote or select a best-fit denominator', () => {
  const row = { day: '2026-12-24', closes: [{ day: '2026-12-23', close: 2500 }, { day: '2026-12-24', close: 2474.90 }],
    metrics: { pe: { value: 17.35, day: '2026-12-23' } } };
  const input = { quoteDate: row.day, quote: 2474.90, eps: 142.64, date: '2026-09-30', startProfit: 42303, endProfit: 49454, displayGrowth: 8 };
  const result = reviewBasis(row, input, 5);
  assert.ok(result.aligned && result.results[0].mismatch);
  assert.ok(Math.abs(result.results[0].own - 17.350673022995) < 1e-9);
  assert.ok(Math.abs(result.growthGap + 2.65593187112) < 1e-9);
  assert.equal(reviewBasis(row, { ...input, quoteDate: '2026-12-23' }, 5).results[0].verdict, 'Check inputs');
  assert.equal(reviewBasis(row, { ...input, eps: '' }, 5).results[0].own, null);
  assert.equal(reviewBasis(row, { ...input, date: '2026-12-26' }, 5).results[0].own, null);
});

// TCS 30 October 2026 payment. Fees are explicit test assumptions for the cash ledger.
test('Net dividend and separately charged fees only affect the ledger once', () => {
  const trades = [['deposit', 1, 3.58, 0], ['dividend', 15, 12, 0.43], ['charge', 1, 3.15, 0]]
    .map(([kind, qty, price, charges], id) => ({ id, kind, qty, price, charges, day: 20261030, account: 'TCS', key: 'NSE_EQ|INE467B01029' }));
  const account = statement(trades, replay(trades)).rows[0];
  assert.equal(account.income, 179.57);
  assert.equal(account.fees, 0.43);
  assert.equal(account.charges, 3.15);
  assert.equal(Math.round(account.balance * 100), 18000);
  assert.ok(Math.abs(account.delta) < 1e-9);
  const unfunded = trades.slice(1);
  assert.equal(statement(unfunded, replay(unfunded)).rows[0].balance, null);
});

test('A failed desktop projection rolls the receipt and local write back together', t => {
  const store = createStore(':memory:');
  t.after(() => store.close());
  const log = createDeskLog(store);
  const receipt = { id: 'B-my5de8fx-0ese', made: '2026-12-27T04:50:39.549Z', act: 'buy', by: 'phone', name: 'TRIVENI',
    code: 'SYMBOL|TRIVENI', kind: 'share', qty: 1508121, price: 493.89, day: '2024-12-30' };
  assert.throws(() => log.receive([receipt], () => {
    store.putDoc('pending', receipt.id, receipt);
    throw new Error('Interrupted projection');
  }), /Interrupted projection/);
  assert.equal(log.all().length, 0);
  assert.equal(store.docs('pending').length, 0);
  log.receive([receipt], () => store.putDoc('pending', receipt.id, receipt));
  assert.equal(log.all().length, 1);
  assert.equal(log.unsent().length, 0);
});
