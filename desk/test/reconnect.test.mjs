import assert from 'node:assert/strict';
import test from 'node:test';
import { localAliases } from '../server/reconnect.mjs';
import { checkpoint, receiptStatus, brokerTotals, quarterBridge } from '../../shared/book/review.js';

test('Only a pending code translation may yield to the remote broker correction', () => {
  const first = { id: 'B-my5de8fx-0ese', made: '2026-12-27T04:50:39.549Z', by: 'phone', act: 'buy', kind: 'share',
    name: 'TRIVENI', qty: 1508121, price: 493.89, day: '2024-12-30', account: 'Main', code: 'SYMBOL|TRIVENI' };
  const remote = { ...first, account: 'Graviton', made: '2026-12-27T04:50:41.463Z', id: 'B-my5de9x3-3ijs', replaces: first.id };
  const alias = { ...first, id: 'B-my5movn5-klxo', by: 'pc', replaces: first.id, made: '2026-12-27T09:10:52.721Z', code: 'NSE_EQ|INE256C01024' };
  const find = (row, rows = [first, remote], held = new Set()) =>
    localAliases([first, row], rows, held, () => ({ key: alias.code, symbol: alias.name })).length;
  assert.equal(find(alias), 1);
  assert.equal(find(alias, [first]), 0);
  assert.equal(find({ ...alias, sent: true }), 0);
  assert.equal(find({ ...alias, price: 493.90 }), 0);
  assert.equal(find({ ...alias, account: 'Graviton' }), 0);
  assert.equal(find(alias, [first, alias]), 0);
  assert.equal(find(alias, [first, remote], new Set([remote.id])), 0);
  assert.equal(find(alias, [remote]), 0);
});

test('Offsetting settlement exceptions survive grouping and missing amounts stay separate', () => {
  const g = brokerTotals([0.01, -0.01, null].map(gap => ({ account: 'Main', kind: 'buy', gap })))[0];
  assert.deepEqual([g.signed, g.absolute, g.missing, g.differences], [0, 0.02, 1, 2]);
});

test('Credit arithmetic does not certify a voucher', () => {
  const trade = { date: '2026-10-30', gross: 180, charges: 0.43 };
  const inputs = { credit: 179.57, withheld: 0, otherFees: 0.43 };
  assert.match(receiptStatus(trade, inputs), /incomplete/);
  assert.match(receiptStatus(trade, { ...inputs, credit: 179.56 }), /differ/);
});

test('LT March 2026 filing changes one diluted EPS quarter only', () => {
  const input = { q1: 23.36, q2: 26.18, q3: 29.96, q4: 37.8, quarterSlot: '2', filedEPS: 38.70, quote: 4220 };
  const result = quarterBridge(input);
  assert.equal(result.total.toFixed(2), '117.30');
  assert.equal(result.adjusted.toFixed(2), '129.82');
  assert.equal(quarterBridge({ ...input, q2: '' }), null);
  assert.equal(quarterBridge({ ...input, quarterSlot: '' }).gap, null);
});

test('A stale close from before the window is not a new session', () => {
  const day = '2026-12-27';
  const c = checkpoint([{day, runs: 4}, {day: '2026-12-28', future: true}],
    [{known: day, day: '2026-12-24'}], 7);
  assert.deepEqual([c.closes, c.recorded, c.upcoming, c.gaps.length], [0, 1, 1, 0]);
});
