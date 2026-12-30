import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustedMultiple, rollingEarnings, settlement, deduction } from '../../shared/book/evidence.js';
import { sessionSummary } from '../server/continuity.mjs';
import { createStore } from '../server/store.mjs';
import { rememberRemoval, missingProjections } from '../server/restore.mjs';
import { createDeskLog } from '../server/vault.mjs';

test('TRIVENI receipt is recoverable after loss of projection, explicit delete is different', () => {
  const db = createStore(':memory:');
  try {
    const log = createDeskLog(db);
    const row = { id: 'B-my5de8fx-0ese', made: '2026-12-27T04:50:39.549Z', act: 'buy', name: 'TRIVENI',
      code: 'SYMBOL|TRIVENI', qty: 1508121, price: 493.89, day: '2024-12-30', account: 'Main' };
    log.add([row], true);
    const gaps = () => missingProjections(db, log.all(), log.state());
    assert.equal(gaps().length, 1);
    rememberRemoval(db, [row.id]);
    assert.equal(gaps().length, 0);
    log.add([{ ...row, id: 'B-my5de9x3-3ijs', replaces: row.id, account: 'Graviton', made: '2026-12-27T04:50:41.463Z' }], true);
    assert.equal(gaps()[0].account, 'Graviton');
    log.setState({ altered: [row.id] });
    assert.equal(gaps().length, 0);
  } finally { db.close(); }
});

test('Signed cash reconciles against disclosed gross and blank fees remain unresolved', () => {
  const buy = { kind: 'buy', qty: 3487671, price: 7.34, reported: -25599505.14 };
  const rows = settlement([buy, { ...buy, charges: 0 }, { ...buy, charges: 0.01 }]);
  assert.deepEqual(rows.map(r => r.gap), [null, 0, 0.01]);
});

test('Deductions require separate amounts and do not change the dividend posting', () => {
  const event = { gross: 180, charges: 0.43 };
  const inputs = { credit: 179.57, withheld: 0.43, otherFees: 0 };
  assert.equal(deduction(event, { ...inputs, otherFees: '' }), null);
  assert.deepEqual(deduction(event, inputs), { creditGap: 0, feeGap: 0 });
  assert.equal(deduction(event, { ...inputs, credit: 179.56 }).creditGap, -0.01);
});

test('TECHM half-year diluted EPS and November bonus keep their original units', () => {
  assert.equal(rollingEarnings(54.19, 26.32, 34.34, 2).toFixed(3), '31.105');
  assert.equal(rollingEarnings(54.19, '', 34.34, 2), null);
  const book = adjustedMultiple(890.7, 296729 / 886, { factor: 2, adjustment: 0, reference: 167.45 });
  assert.equal(book.adjusted.toFixed(2), '167.45');
  assert.equal(book.ratio.toFixed(2), '5.32');
});

test('Repeated closing dates produce no decision pairs', () => {
  const runs = [1, 2, 3].map(sequence => ({ sequence, day: '2026-12-24' }));
  assert.deepEqual(sessionSummary(null, runs), { comparisons: [], moves: 0 });
});
