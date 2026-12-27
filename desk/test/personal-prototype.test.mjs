import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createClock } from '../server/clock.mjs';
import { freezeRun, snapshotOf } from '../server/decisions.mjs';
import { follow } from '../server/follow.mjs';
import { ends, rate, rateFund, START_WEIGHTS } from '../../shared/rank/formula.js';
import { readFacts } from '../../shared/rank/facts.js';
import { toLookUp } from '../../shared/rank/lookup.js';
import { checkAnswer } from '../../shared/rank/answers.js';
import { checkHeadings, fromCells, TABS, toCells } from '../../shared/vault/format.js';
import { toTrade, tradesOf } from '../../shared/vault/log.js';
import { twinOf } from '../../shared/vault/inbox.js';

// Ratios and rounded results from the private 27 Dec 2026 workpapers. No holdings, quotes or credentials.
const today = '2026-12-27';
const tcs = { id: 'F-TCS-0', field: 'Sales growth, 3 years, a year', name: 'TCS', value: 5.801848619364591,
  unit: '%', day: '2026-03-31', made: today, link: 'https://www.screener.in/company/TCS/consolidated/' };
test('FY23–FY26 TCS consolidated sales and invalid variants', () => {
  const read = row => readFacts([row], { today }).figures.sales3y?.value;
  assert.ok(Math.abs(read(tcs) - 100 * (Math.cbrt(267021 / 225458) - 1)) < 1e-9);
  for (const change of [{ day: '' }, { day: '2026-02-30' }, { day: '2026-12-28' }, { unit: 'times' }, { link: '' }]) {
    assert.equal(read({ ...tcs, ...change }), undefined);
  }
});
test('TCS seven fields on their own supply only 30/70 of coverage', () => {
  const values = { sales3y: tcs.value, profit3y: 5.344, roce: 63, cashToProfit: 105.338, liabilityRatio: 37.632, pe: 17.35 };
  const missing = rate(values).missing;
  const wanted = toLookUp({ missing, values });
  assert.equal(wanted.observed, 36);
  assert.equal(wanted.first.length, 0);
  assert.ok(wanted.projected < 75);
  assert.ok(!wanted.more.includes('P/E'));
  assert.equal(rate({ ...values, sectorPe: 22.63 }).data, 43);
});
test('UTI 120716 rolling NAV workpaper has no invented expense or peer rank', () => {
  const result = rateFund({ roll3: 0.14997092505757978, roll3Low: 0.05828095918466891, fall: -0.15913833282954837 });
  assert.deepEqual([result.total, result.data, result.ranked], [70, 65, false]);
});
test('An evidence ID, period and total belong to the same selection', () => {
  const x = { known: true, ranked: true, place: 3, eligible: 'buy', stored: 47, webs: [15], total: 62,
    sell: 55, ids: new Set([tcs.id]), evidence: [tcs], texts: [], points: [] };
  const row = { name: 'TCS', side: 'buy', stored: 47, web: 15, points: 62, rows: tcs.id,
    for: 'Sales 5.80%', against: 'Incomplete price history' };
  assert.equal(checkAnswer(row, x).state, 'good');
  for (const patch of [{ points: 'NaN' }, { rows: 'F-INFY-0' }, { for: 'FY2020 sales 5.80%' }, { for: 'Profit 5.80%' }]) {
    assert.equal(checkAnswer({ ...row, ...patch }, x).state, 'bad');
  }
  assert.equal(checkAnswer(row, { ...x, eligible: 'none', place: 4 }).state, 'bad');
});
test('Reordered tabs preserve column meaning and duplicate headings are flagged', () => {
  for (const [tab, row, field] of [['facts', tcs, 'value'], ['answers', { id: 'A-TCS', name: 'TCS', points: 62 }, 'points']]) {
    const columns = TABS[tab].columns.map(pair => pair[1]).reverse();
    assert.throws(() => checkHeadings(tab, [...columns, columns[0]]));
    const cells = toCells(tab, [row], checkHeadings(tab, columns));
    assert.equal(fromCells(tab, [columns, ...cells])[0][field], row[field]);
  }
});
test('Conflicting receipts remain unposted in either order, opening costs remain unknown', () => {
  const receipt = { id: 'B-TRIVENI', act: 'hold', code: 'NSE_EQ|TRIVENI', day: '2024-12-30', qty: 1508121, account: 'Main' };
  const clash = { ...receipt, account: 'Other' };
  for (const rows of [[receipt, clash], [clash, receipt]]) assert.equal(tradesOf(rows).length, 0);
  assert.equal(tradesOf([receipt, receipt]).length, 1);
  const trade = toTrade(receipt);
  assert.equal(trade.price, null);
  assert.equal(twinOf([trade], toTrade(clash)), null);
  assert.equal(toTrade({ ...receipt, act: 'buy' }), null);
  assert.equal(toTrade({ ...receipt, day: '2026-02-30' }), null);
});
test('The original 53/52/48 decision stays empty after reruns', () => {
  const store = createStore(':memory:');
  try {
    const rows = [53, 52, 48].map((total, i) => ({ id: String(i), total, ranked: true }));
    const state = { weights: START_WEIGHTS, day: '2026-12-24', at: Date.parse(today), rows, inputs: new Map(), funds: [] };
    const run = freezeRun(store, state, 'Replay');
    assert.equal(ends(rows, new Set()).buy.length, 0);
    assert.equal(freezeRun(store, state, 'Retry'), run);
    assert.notEqual(freezeRun(store, { ...state, rows: rows.slice(1) }, 'Later'), run);
    assert.deepEqual(snapshotOf(store, run).rows, rows);
    const report = follow(store, createClock({ now: () => state.at }));
    assert.equal(report.rows.length, 0);
    assert.equal(report.empty.length, 1);
  } finally { store.close(); }
});
