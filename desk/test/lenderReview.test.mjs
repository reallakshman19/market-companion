import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ends, rank, START_WEIGHTS } from '../../shared/rank/formula.js';
import { kindOf, reviewWords, safetyOf } from '../../shared/rank/lenders.js';
import { checkAnswer } from '../../shared/rank/answers.js';
import { rulesFor } from '../../shared/vault/format.js';
import { savedSide } from '../server/decisions.mjs';
import { withoutSheet } from '../../shared/vault/kit.js';

// Published research scores from the 30 Dec 2026 sector plan. These are inputs to
// the decision step only. Test both possible holding states without using a portfolio.
const sample = [['SBICARD', 54], ['IIFL', 55], ['M&MFIN', 56], ['IFCI', 48], ['SAMMAANCAP', 32], ['IRFC', 49]];
function decisionRow([symbol, total], enabled) {
  const kind = enabled ? kindOf(symbol, 'Finance') : undefined;
  return { id: symbol, symbol, total, ranked: true, ...(kind && { kind, safety: safetyOf({ kind }) }) };
}
const symbols = rows => rows.map(row => row.symbol);
test('held lenders below the configured line only move to Review when sectors are on', () => {
  assert.equal(START_WEIGHTS.sell, 55);
  for (const enabled of [false, true]) {
    for (const item of sample.slice(0, 3)) {
      const row = decisionRow(item, enabled), held = new Set([row.id]);
      for (const sell of [54, 55, 56, 57]) {
        const decision = ends([row], held, { sell });
        const expected = row.total >= sell ? 'buy' : enabled ? 'review' : 'sell';
        for (const side of ['buy', 'review', 'sell']) {
          assert.deepEqual(symbols(decision[side]), side === expected ? [row.symbol] : []);
        }
        assert.equal(ends([row], new Set(), { sell }).review.length, 0);
        assert.deepEqual(ends([{ ...row, ranked: false }], held, { sell }), { buy: [], sell: [], review: [] });
      }
    }
  }
});
test('reviews include all low lenders without displacing failed or unchecked bank checks', () => {
  const lenders = sample.map(item => decisionRow(item, true));
  // The ICICI score comes from the plan's May 2018 example. Omit the second
  // bank's safety inputs to exercise the missing-input path on a low score.
  const banks = [['ICICIBANK', 42, 4.77, 18.42], ['YESBANK', 45, null, null]].map(([symbol, total, nnpa, capital]) => ({
    id: symbol, symbol, kind: 'bank', ranked: true, total, safety: safetyOf({ kind: 'bank', nnpa, capital }),
  }));
  const rows = [...lenders, ...banks].sort((a, b) => b.total - a.total);
  const held = new Set(symbols(rows)), result = ends(rows, held);
  assert.deepEqual(symbols(result.review), ['ICICIBANK', 'YESBANK', 'SAMMAANCAP', 'IFCI', 'IRFC', 'SBICARD']);
  assert.deepEqual(result.sell, []);
  assert.deepEqual(symbols(result.buy), ['M&MFIN', 'IIFL']);
  assert.deepEqual(symbols(ends(sample.map(item => decisionRow(item, false)).sort((a, b) => b.total - a.total), held).sell),
    ['SAMMAANCAP', 'IFCI', 'IRFC']);
});
test('the lender review is explicit in both assistant paths and never implies a successful check', () => {
  const row = decisionRow(sample[0], true), review = reviewWords(row, 55);
  assert.match(review, /^Review this lender.*54 points.*55.*No safety check is proven/);
  assert.match(rulesFor({ review: true }).flat().join(' '), /bank or other lender/);
  assert.doesNotMatch(rulesFor({}).flat().join(' '), /say review/);
  const held = [{ ...row, review, held: true, good: [], bad: [], missing: [] }];
  const words = withoutSheet({ weights: START_WEIGHTS, held, buy: [], facts: [], day: '2026-12-30', run: 'run1' });
  assert.ok(words.includes(review));
  assert.match(words, /bank or other lender/);
  const known = { known: true, ranked: true, held: true, eligible: 'review', total: 54, stored: 39, webs: [15],
    sell: 55, run: 'run1', points: [], ids: new Set(), texts: [], evidence: [], reasons: [review] };
  const answer = side => checkAnswer({ side, points: 54, stored: 39, web: 15, for: 'growth', against: review, rows: 'Run run1' }, known);
  assert.deepEqual(answer('review').problems, []);
  assert.match(answer('sell').problems.join(), /up for review/);
});
test('a failed lender with sparse data cannot trigger a decision or gain a safety pass', () => {
  // CARE, 8 May 2018, and Angel Broking, 10 May 2018. RBI superseded DHFL's board on 20 November 2019.
  const facts = { id: 'DHFL', symbol: 'DHFL', money: true, nnpa: 0.5, capital: 15.29, roe: 14.1, roa: 1.2 };
  const [off] = rank([facts]), [on] = rank([{ ...facts, kind: 'lender' }]);
  assert.equal(on.safety.state, 'none');
  assert.equal(on.blocked, false);
  assert.equal(on.ranked, false);
  assert.deepEqual([on.total, on.parts, on.data], [off.total, off.parts, off.data]);
  assert.deepEqual(ends([on], new Set(['DHFL'])), { buy: [], sell: [], review: [] });
});

test('a cited prior sale remains a sale even after this issuer moves to review', () => {
  const [key, points] = sample[0], pick = { key, symbol: key, points };
  const before = { buy: [], sell: [pick] }, after = { buy: [], sell: [], review: [pick] };
  assert.equal(savedSide(before, key), 'sell');
  assert.equal(savedSide(after, key), 'review');
  assert.equal(savedSide(after, 'IFCI'), 'none');
  assert.equal(savedSide(before, key), 'sell');
});
