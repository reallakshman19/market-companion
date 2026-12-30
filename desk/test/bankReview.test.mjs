import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFacts } from '../../shared/rank/facts.js';
import { rank, ends } from '../../shared/rank/formula.js';
import { safetyOf, isAlone } from '../../shared/rank/lenders.js';
import { compareSessions } from '../server/companion.mjs';
import { program } from './program.mjs';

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
  for (const period of ['Q2FY27 standalone', '2QFY27 standalone', 'H1 FY27 standalone', 'H1FY27 standalone', '9MFY27, standalone', 'FY27Q2 standalone', "Sep'26 standalone", 'Sep’26 standalone', 'Sep26 standalone',
    '30th September 2026 standalone', 'half year ended Sep 2026, standalone', 'Standalone — Sep 2026', '[standalone] Sep 2026', 'standalone, unaudited', 'FY2026-27 standalone']) assert.ok(isAlone(period), period);
  for (const period of ['', 'Q2FY27', 'H1FY27 consolidated', 'Q2FY27 standalone group', 'Q5FY27 standalone', 'Q2FY27 standalone and consolidated', 'parent Sep26 standalone', 'nonstandalone Q2FY27', '31xx Sep 2026 standalone']) assert.equal(isAlone(period), false, period);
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
test('two reports of one day on both sides of a limit suspend a buy, whatever the order of the rows', () => {
  const at = (id, value, host, extra = {}) => fact(id, value, { link: `https://${host}/x`, ...extra });
  const loans = [[at('a', 3.4, 'a.in'), at('b', 2.9, 'b.in')], [at('a', 2.9, 'a.in'), at('b', 3.4, 'b.in')], [at('a', 2.9, 'a.in'), at('b', 2.9, 'b.in'), at('c', 3.4, 'c.in')]];
  for (const rows of loans) for (const list of [rows, rows.toReversed()]) {
    const { safety } = decision([capital, ...list]);
    assert.equal(safety.state, 'unchecked');
    assert.deepEqual([safety.missing, safety.conflicts], [['Net bad loans'], ['Net bad loans']]);
    assert.match(safety.words, /2026-09-30 is given as .*2\.9%.* on both sides of the limit$/);
  }
  const thin = extra => ({ field: 'Total capital', ...extra }), sound = at('n', 0.5, 'a.in');
  for (const [x, y] of [[12.5, 13.4], [13.4, 12.5]]) assert.equal(decision([sound, at('a', x, 'a.in', thin()), at('b', y, 'b.in', thin())]).safety.state, 'unchecked');
  const floor = value => at('f' + value, value, value + '.a.in', { field: 'Total capital it needs', link: `https://a${value * 10}.in/x` });
  assert.equal(decision([sound, { ...capital, value: 14 }, floor(12.5), floor(13.5)]).safety.state, 'unchecked');
  // On one side of the limit it makes no difference which one is right. A real failure elsewhere is still a failure.
  assert.equal(decision([capital, at('a', 0.4, 'a.in'), at('b', 0.7, 'b.in')]).safety.state, 'clear');
  assert.equal(decision([capital, at('a', 3.4, 'a.in'), at('b', 3.8, 'b.in')]).safety.state, 'fails');
  assert.equal(decision([{ ...capital, value: 12 }, ...loans[0]]).safety.state, 'fails');
});
test('such a dispute ends with the owner, a correction or a later report', () => {
  const rows = [capital, fact('a', 3.4), fact('b', 2.9, { link: 'https://b.in/x' })], state = (more, trusted) => decision([...rows, ...more], new Set(trusted)).safety;
  assert.equal(state([], ['a']).state, 'fails'); assert.match(state([], ['a']).words, /3\.4%/);
  assert.equal(state([], ['b']).state, 'clear');
  assert.equal(state([fact('c', 2.9, { revises: 'a', revisedAt: 1 })]).state, 'clear');
  assert.equal(state([fact('c', 3.4, { revises: 'b', revisedAt: 1 })]).state, 'fails');
  assert.equal(state([fact('c', 2.8, { day: '2026-10-31' })]).state, 'clear');
  assert.equal(state([fact('c', 2.8, { day: '2026-08-31' })]).state, 'unchecked');
});
test('exactly one point above the minimum is enough, whatever the decimals', () => {
  for (const floor of [15.06, 15.13, 15.24, 15.31, 15.38]) for (const [value, state] of [[Number((floor + 1).toFixed(2)), 'clear'], [Number((floor + 0.99).toFixed(2)), 'fails']])
    assert.equal(safetyOf({ kind: 'bank', symbol: 'PNB', nnpa: 1, capital: value, capitalLeast: floor }).state, state, floor + ' ' + value);
});
test('the program: a dispute waits on the ranking page, and confirming one report settles it', async t => {
  const { app, ask } = await program(t), SBIN = 'NSE_EQ|INE062A01020'; await app.archive.refresh(); await app.announcements.refresh();
  await app.history.days(SBIN, { count: 300 }); await app.companies.load(app.symbols.get(SBIN), {});
  const add = (field, value, host) => ask('/facts', { name: 'SBIN', field, value, link: `https://${host}/x`, day: '2026-09-30', period: 'Q2FY27 standalone' });
  await add('Total capital', 16.09, 'a.in'); const one = await add('Net bad loans', 3.4, 'a.in'), other = await add('Net bad loans', 2.9, 'b.in');
  const waits = seen => seen.notes.filter(note => note.waits && /both sides of the limit/.test(note.why)).map(note => note.id).sort(), bank = seen => seen.rows.find(row => row.id === SBIN);
  const off = await ask('/ranking/run', {}); assert.deepEqual(waits(off), []); assert.ok(!('safety' in bank(off)));
  app.store.putDoc('rank', 'sectors', { on: true }); app.ranking.invalidate(); const seen = await ask('/ranking/run', {});
  assert.equal(bank(seen).safety.state, 'unchecked'); assert.ok(!seen.buy.includes(SBIN)); assert.deepEqual(waits(seen), [one.id, other.id].sort()); assert.equal(bank(seen).total, bank(off).total);
  await ask('/facts/trust', { id: other.id }); const settled = await ask('/ranking/run', {});
  assert.equal(bank(settled).safety.state, 'clear'); assert.deepEqual(waits(settled), []); assert.equal(bank(settled).safety.words.includes('2.9%'), true);
});
