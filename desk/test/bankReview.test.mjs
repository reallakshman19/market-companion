import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFacts } from '../../shared/rank/facts.js';
import { rank, ends } from '../../shared/rank/formula.js';
import { safetyOf, isAlone } from '../../shared/rank/lenders.js';
import { compareSessions } from '../server/companion.mjs';

const today = '2026-12-29';
const fact = (id, value, extra = {}) => ({ id, field: 'Net bad loans', value, unit: '%', day: '2026-09-30',
  period: 'Sep 2026, standalone', link: 'https://a.in/x', ...extra });
const prior = fact('old', 1, { day: '2026-08-31' }), jump = fact('jump', 4);
const capital = fact('cap', 16, { field: 'Total capital' });
function decision(rows, trusted = new Set()) {
  const { figures, pendingSafety } = readFacts(rows, { today, trusted });
  const values = Object.fromEntries(Object.entries(figures).map(([name, item]) => [name, item.value]));
  const ranked = rank([{ id: 'b', symbol: 'SBIN', kind: 'bank', money: true, sales3y: 20, profit3y: 20, roe: 20, roa: 2,
    pe: 10, sectorPe: 20, peMiddle: 14, pb: 2, pbMiddle: 3, announced: { points: 4, words: 'x' },
    tone: { value: 0.5, count: 3 }, sectorTone: { value: 0.4 }, promotersChange: 0, foreignChange: 1, close: 120, sma200: 100, month6: 0.2, high52: 130, atr: 2, ...values, pendingSafety }]);
  const { buy, sell } = ends(ranked, new Set(['b']));
  const [row] = ranked;
  assert.equal(sell.length, 0);
  assert.equal(buy.length, row.safety.state === 'clear' ? 1 : 0);
  return row;
}
test('disputed deterioration suspends a buy until confirmed, corrected or superseded', () => {
  const rows = [capital, prior, jump], pending = decision(rows);
  assert.equal(pending.safety.state, 'unchecked');
  assert.match(pending.safety.words, /2026-09-30.*2026-08-31/);
  assert.equal(decision(rows, new Set(['jump'])).safety.state, 'fails');
  assert.equal(decision([...rows, fact('b', 4, { link: 'https://b.in' })]).safety.state, 'fails');
  assert.equal(decision([...rows, fact('b', 4, { link: 'https://a.in/y' })]).safety.state, 'unchecked');
  assert.equal(decision([...rows, fact('fix', 1, { revises: 'jump', revisedAt: 1 })]).safety.state, 'clear');
  assert.equal(decision([...rows, fact('c', 1, { day: '2026-10-31' })]).safety.state, 'clear');
});
test('a rejected new figure cannot silently fall back to an older pass', () => {
  for (const extra of [{ unit: 'x' }, { value: 0 }, { link: '' }, { period: 'not standalone' }, { value: 101 }]) {
    assert.equal(decision([prior, capital, { ...jump, ...extra }]).safety.state, 'unchecked');
  }
  assert.equal(decision([prior, capital, { ...capital, id: 'c', day: '2026-10-01', value: 5 }]).safety.state, 'unchecked');
});
test('a lower imported minimum cannot weaken the floor and a higher one binds', () => {
  const lower = fact('floor', 11.5, { field: 'Total capital it needs' });
  const fail = decision([prior, { ...capital, value: 12.6 }, lower]);
  assert.equal(fail.safety.state, 'fails');
  assert.match(fail.safety.words, /11.5%.*12.3%/);
  assert.equal(decision([prior, capital, lower]).safety.state, 'unchecked');
  assert.equal(decision([prior, capital, { ...lower, value: 15.1 }]).safety.state, 'fails');
});
test('only explicit, unambiguous standalone periods qualify', () => {
  for (const period of ['not standalone', 'non-standalone', 'standalone and consolidated', 'not unconsolidated',
    'standalone?', 'standalone excluded', 'group standalone', 'standalone/unconsolidated']) assert.equal(isAlone(period), false, period);
  for (const period of ['Q2 FY27 standalone', 'Sep 2026, unconsolidated', 'Standalone (30/09/2026)']) assert.ok(isAlone(period));
});
test('compare unrounded margins on both sides of all five capital boundaries', () => {
  for (const [symbol, edge] of [['SBIN', 13.3], ['ICICIBANK', 12.7], ['HDFCBANK', 12.9], ['PNB', 12.5], ['AUBANK', 16]]) {
    const check = (value, nnpa = 3) => safetyOf({ kind: 'bank', symbol, capital: value, nnpa });
    assert.equal(check(edge - 0.004).state, 'fails');
    assert.equal(check(edge).state, 'clear');
    assert.equal(check(edge + 0.001).state, 'clear');
    assert.equal(check(edge, 3.001).state, 'fails');
  }
  assert.match(decision([prior, { ...capital, value: 13.296 }]).safety.words, /13\.296%/);
});
test('session history records expiry, failure and recovery at constant points', () => {
  const clear = decision([prior, capital]), failed = decision([jump, capital]);
  const expired = decision([prior, { ...capital, day: '2026-07-01' }]);
  for (const [a, b] of [[clear, failed], [failed, expired], [expired, clear]]) {
    const [change] = compareSessions({ rows: [a] }, { rows: [b] });
    assert.equal(change.delta, 0);
    assert.ok(change.reason.includes(a.safety.state + ' → ' + b.safety.state));
  }
  assert.deepEqual(compareSessions({ rows: [clear] }, { rows: [clear] }), []);
});
test('future reports and unrelated disputed fields leave the valid decision intact', () => {
  assert.equal(decision([prior, capital, { ...jump, day: '2027-01-01' }, fact('other', 0, { field: 'Gross bad loans' })]).safety.state, 'clear');
});
