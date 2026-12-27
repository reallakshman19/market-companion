import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate } from '../../shared/rank/financial.js';
import { replay } from '../../shared/book/ledger.js';
import { calcXirr } from '../../shared/math/xirrSolver.js';

// TCS consolidated statements FY23–26, https://www.screener.in/company/TCS/consolidated/
test('TCS growth and cash conversion retain unrounded statement values', () => {
  const cases = [
    ['sales3y', [225458, 267021], 5.80184861936459],
    ['profit3y', [42303, 49454], 5.344068128880438],
    ['cashToProfit', [52094, 49454], 105.3382941723622],
  ];
  for (const [code, inputs, expected] of cases) {
    assert.ok(Math.abs(calculate(code, inputs) - expected) < 1e-10);
    assert.equal(calculate(code, inputs.slice(1)), null);
  }
});

// NSE bulk disclosure 24 Dec 2026, WESTLIFE. Buy-first gross replay, no opening inventory inferred.
test('Five units remain after a partial disposal at the disclosed price', () => {
  const common = { day: 20261224, asset: 'share', key: 'WESTLIFE', name: 'WESTLIFE', price: 572.6, charges: null };
  const buy = { ...common, kind: 'buy', qty: 6875261 };
  const sell = { ...common, kind: 'sell', qty: 6875256 };
  const result = replay([buy, sell]);
  assert.equal(result.holdings[0].qty, 5);
  assert.ok(Math.abs(result.holdings[0].cost - 2863) < 0.005);
  assert.ok(Math.abs(result.sales[0].gain) < 0.005);
  assert.ok(replay([sell]).problems.length);
});

// Upstox NSE_EQ|INE467B01029 daily closes, price return excluding dividends.
test('Annualize TCS dated closes using the stated ACT/365.25 convention', () => {
  const result = calcXirr([{ date: '2024-01-01', amount: -3811.1 }, { date: '2026-12-24', amount: 2474.9 }]);
  assert.ok(Math.abs(result.rate + 0.13491803745100375) < 1e-9);
});
