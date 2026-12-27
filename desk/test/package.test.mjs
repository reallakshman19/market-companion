import test from 'node:test';
import assert from 'node:assert/strict';
import { crossingEdits } from '../server/reconnect.mjs';
import { growthCases, fieldWindows } from '../../shared/book/windows.js';
import { reconcilePackage } from '../../shared/book/packageReview.js';

test('distinct edits cross only for the same receipt and different meanings', () => {
  const a = { id: 'a', replaces: 'base', name: 'DIVISLAB', qty: 68025, price: 12888 };
  const b = { ...a, id: 'b' };
  assert.deepEqual(crossingEdits([a], [b]), []);
  assert.deepEqual(crossingEdits([a], [{ ...b, replaces: 'other', act: 'delete' }]), []);
  assert.equal(crossingEdits([a], [{ ...b, act: 'delete' }]).length, 1);
});

test('FY23 and FY26 TCS net growth and unavailable metrics remain separate', () => {
  const [r] = growthCases('company,published,net23,net26\nTCS,8,42303,49454');
  assert.deepEqual(r.slice(2), [5.344068, null, null, null, 'No match']);
  assert.throws(() => growthCases('company,published,net23,net26,net26\nTCS,8,42303,49454,49454'));
});

test('duplicate dates, stale closes and future observations cannot raise coverage', () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10), future: i > 0 }));
  const text = 'Date (Muscat),Observation source,Rank date,Evidence gap\n';
  const row = '2026-12-27,NSE,2026-12-24,\n';
  assert.deepEqual(fieldWindows(text + row + row + '2026-12-28,NSE,2026-12-28,', days)[0],
    [7, '2027-01-02', 1, 0, 1, 1, '', 6]);
});

test('ambiguous bank and settlement references cannot count twice', () => {
  const data = { trades: [], fees: [], pools: [], dividends: [], credits: [], vouchers: [] };
  const dividends = ['one', 'two'].map(key => ({ 'Voucher alias': key, 'Bank entry alias': 'same' }));
  assert.throws(() => reconcilePackage({ ...data, dividends }), /Bank entry/);
  assert.throws(() => reconcilePackage({ ...data, trades: [{ 'Trade alias': 'a' }], pools: [{ 'Settlement alias': 'a' }] }), /Ambiguous/);
});
