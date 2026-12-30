import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createClock } from '../server/clock.mjs';
import { fundedReturn, journal, median, watch } from '../server/research.mjs';
import { replay } from '../../shared/book/ledger.js';
import { calculate } from '../../shared/rank/financial.js';

// NSE_EQ|INE467B01029, daily Upstox closes. Replays at historical prices, no fees or distributions.
const key = 'NSE_EQ|INE467B01029';
const clock = createClock({ now: () => Date.parse('2026-12-27T12:00+05:30') });
const closes = [[20261223, 2544, 2552, 2490.1, 2500, 2248501, 0], [20261224, 2506, 2509.6, 2456.9, 2474.9, 2006973, 0]];

test('Statement multiples and central value retain precision', () => {
  assert.ok(Math.abs(calculate('pe', [2474.9, 142.64]) - 17.350673022995) < 1e-9);
  assert.ok(Math.abs(calculate('pb', [2474.9, 329]) - 7.522492401216) < 1e-9);
  assert.equal(median(closes.map(c => c[4])), 2487.45);
  assert.equal(median([]), null);
});

test('A missing session cannot trigger a move flag or fill a future observation', t => {
  const store = createStore(':memory:');
  t.after(() => store.close());
  store.putDoc('list', 'prices', { keys: [key] });
  store.putDays(key, closes.slice(0, 1));
  const view = () => watch(store, clock, 'prices', '', 1).rows[0];
  assert.equal(view().status, 'Stale close');
  assert.equal(view().flagged, false);
  store.putDays(key, closes);
  assert.ok(Math.abs(view().move + 1.004) < 1e-10);
  assert.equal(view().flagged, true);
  assert.equal(journal(store, clock, '2026-12-27', 'TCS').days.filter(d => d.future).length, 13);
});

test('Dated funding, crossed lots and missing terminal close', t => {
  const store = createStore(':memory:');
  t.after(() => store.close());
  const trades = [
    [20240202, 'deposit', 1, 39663], [20240202, 'buy', 10, 3966.3],
    [20250403, 'deposit', 1, 68063], [20250403, 'buy', 20, 3403.15],
    [20260701, 'sell', 15, 1982.6], [20260701, 'withdraw', 1, 29739],
  ].map(([day, kind, qty, price]) => ({ account: 'TCS', key, asset: 'share', name: 'TCS', day, kind, qty, price, charges: 0 }));
  const ledger = replay(trades);
  const read = () => fundedReturn(store, ledger.accounts[0], ledger, '2026-12-24', trades);
  assert.equal(read().why, 'Missing close');
  store.putDays(key, closes);
  assert.equal(read().terminal, 37123.5);
  assert.ok(Math.abs(read().rate + 22.111336742064) < 1e-8);
  assert.equal(ledger.holdings[0].cost, 51047.25);
});
