import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { createClock } from '../server/clock.mjs';
import { observations } from '../server/observations.mjs';
import { outcomeReader } from '../server/follow.mjs';

const at = Date.parse('2026-12-27T12:00:00+05:30');
const clock = createClock({ now: () => at });

test('calendar gaps and invalid bounds do not create field evidence', t => {
  const db = createStore(':memory:');
  t.after(() => db.close());
  const report = observations(db, clock, '2026-12-14');
  assert.equal(report.records.length, 14);
  assert.equal(report.observed, 0);
  assert.equal(report.aligned, 0);
  assert.deepEqual(report.forward.rows, []);
  for (const day of ['2026-12-28', '2026-02-30', '']) assert.throws(() => observations(db, clock, day));
});

test('a Sunday observation cannot use a Friday or future close as entry', t => {
  const db = createStore(':memory:');
  t.after(() => db.close());
  const read = outcomeReader(db, clock);
  const next = read('NSE_EQ|INE467B01029', at, 'buy');
  assert.equal(next.start, 20261228);
  assert.equal(next.periods.length, 4);
  assert.ok(next.periods.every(p => p.status === 'pending' && p.excess === null));
  const earlier = read('NSE_EQ|INE467B01029', Date.parse('2025-11-05T12:00:00Z'), 'sell');
  assert.ok(earlier.periods.every(p => p.status === 'missing' && p.missing.length === 4 && !p.move));
});

test('the 8 November 2026 Muhurat close counts for entry and maturity without a regular Sunday opening', t => {
  const db = createStore(':memory:');
  t.after(() => db.close());
  const read = outcomeReader(db, clock);
  const entry = read('NSE_EQ|INE467B01029', Date.parse('2026-11-06T13:00:00Z'), 'buy');
  assert.equal(entry.start, 20261108);
  const year = read('NSE_EQ|INE467B01029', Date.parse('2025-11-06T13:00:00Z'), 'buy');
  assert.equal(year.periods[3].end, 20261108);
  assert.equal(year.periods[3].status, 'missing');
  assert.equal(clock.isTradingDay('2026-11-08'), false);
  const morning = createClock({ now: () => Date.parse('2026-11-09T01:00:00Z') });
  assert.equal(observations(db, morning, '2026-11-08').sessions, 1);
});
