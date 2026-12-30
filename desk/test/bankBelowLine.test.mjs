/** A held bank or lender below the owner's line is up for review and no sale. Every other company, and every bank while the switch is off, as before. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAnswer, readPasted } from '../../shared/rank/answers.js';
import { ends, rank } from '../../shared/rank/formula.js';
import { reviewWords } from '../../shared/rank/lenders.js';
import { fromCells, rulesFor } from '../../shared/vault/format.js';
import { withoutSheet } from '../../shared/vault/kit.js';
import { compareSessions } from '../server/companion.mjs';
import { recordDecision } from '../server/follow.mjs';
import { CLIENT, madeUpGoogle, SECRET } from './madeUpGoogle.mjs';
import { program } from './program.mjs';

const x = { money: true, sales3y: 6, profit3y: 6, roe: 10, roa: 0.9, nnpa: 0.5, capital: 16, pe: 12, peMiddle: 11, sectorPe: 11, pb: 1.5, pbMiddle: 1.4, close: 100, sma200: 100, month6: 0, high52: 125, atr: 2.5, announced: { points: 0, words: 'x' }, tone: { value: 0, count: 1 }, sectorTone: { value: 0 }, promotersChange: 0, foreignChange: 0 };
const ids = list => list.map(row => row.id), sides = (list, said, held = ids(list)) => Object.fromEntries(Object.entries(ends(rank(list, said), new Set(held), said)).map(([name, rows]) => [name, ids(rows)]));
const one = (id, kind, more = {}) => ({ ...x, id, symbol: id.toUpperCase(), ...(kind && { kind }), ...more });

test('banks and other lenders go to review, a company stays on the sell list, and without the switch nothing changes', () => {
  assert.deepEqual(sides([one('bank', 'bank')]), { buy: [], sell: [], review: ['bank'] });
  assert.deepEqual(sides([one('nbfc', 'lender')]), { buy: [], sell: [], review: ['nbfc'] });
  assert.deepEqual(sides([one('works', 'company')]), { buy: [], sell: ['works'], review: [] });
  assert.deepEqual(sides([one('bank')]), { buy: [], sell: ['bank'], review: [] }, 'switched off');
  assert.deepEqual(sides([one('bank', 'bank')], {}, []), { buy: [], sell: [], review: [] }, 'not held');
  assert.deepEqual(sides([one('bank', 'bank', { roe: null, roa: null, sales3y: null, profit3y: null, pe: null })]), { buy: [], sell: [], review: [] }, 'too little data for a place');
});
test('the line stands where it stood: a bank on it is no review, and a review takes no sale from others', () => {
  const [{ total }] = rank([one('bank', 'bank')]);
  assert.deepEqual(sides([one('bank', 'bank')], { sell: total }), { buy: ['bank'], sell: [], review: [] });
  assert.deepEqual(sides([one('bank', 'bank')], { sell: total + 1 }), { buy: [], sell: [], review: ['bank'] });
  const banks = ['b1', 'b2', 'b3', 'b4'].map(id => one(id, 'bank')), works = ['w1', 'w2', 'w3'].map(id => one(id, 'company'));
  const { sell, review } = sides([...banks, ...works]); assert.deepEqual([sell.sort(), review.sort()], [['w1', 'w2', 'w3'], ['b1', 'b2', 'b3', 'b4']], 'every such bank is named, not only three');
});
test('the more serious review comes first, and says so', () => {
  const list = [one('clear', 'bank', { roe: 6 }), one('gap', 'bank', { capital: null }), one('fails', 'bank', { nnpa: 4 })], rows = ends(rank(list), new Set(ids(list))).review;
  assert.deepEqual(ids(rows), ['fails', 'gap', 'clear']); const [fails, gap, clear] = rows.map(row => reviewWords({ ...row, total: 48 }, 55));
  assert.equal(fails, 'Review this one first: it fails the safety check with net bad loans of 4%, and 3% is the most. It has 48 points, and your line is 55');
  assert.equal(gap, 'Review, and complete the safety check first: the safety check couldn\'t be made, with no figure of its own, or only an old one, for total capital. It has 48 points, and your line is 55');
  assert.equal(clear, 'Review, no sale on points alone: 48 points, and your line is 55. The safety check found nothing, with net bad loans of 0.5% and total capital of 16% where it needs 11.5%');
});
test('an answer: review passes for an eligible lender, sell doesn\'t, and review is no word for anything else', () => {
  const known = { known: true, ranked: true, held: true, stored: 33, total: 48, webs: [15], sell: 55, place: 9, points: [], texts: [], ids: new Set(), run: 'r1', evidence: [], reasons: ['up', 'down'] };
  const said = { side: 'review', points: 48, stored: 33, web: 15, for: 'up', against: 'down', rows: 'Run r1' }, why = (side, eligible) => checkAnswer({ ...said, side }, { ...known, eligible }).problems.join('|');
  assert.equal(why('review', 'review'), ''); assert.equal(why('sell', 'review'), 'says sell, but a bank or other lender you hold below your line is up for review'); assert.match(why('buy', 'review'), /shortlist/);
  assert.equal(why('sell', 'sell'), ''); for (const eligible of ['sell', 'buy', 'none']) assert.match(why('review', eligible), /shortlist.*doesn't say buy or sell/);
  assert.equal(readPasted('review | SBIN | 48 | 33 | 15 | up | down | Run r1')[0].side, 'review');
  const kept = []; recordDecision({ doc: () => null, putDoc: (...row) => kept.push(row) }, { state: 'good', run: 'r1', key: 'k', side: 'review' }); assert.equal(kept.length, 0, 'a review has no direction to follow');
});
test('the daily changes name a bank that comes up for review or leaves it, and the rules speak of it only when it is on', () => {
  const [row] = rank([one('bank', 'bank')]), up = { ...row, review: 'Review' }, reason = (a, b) => compareSessions({ rows: [a] }, { rows: [b] })[0]?.reason;
  assert.equal(reason(row, up), 'Up for review'); assert.equal(reason(up, row), 'No longer up for review'); assert.equal(reason(up, up), undefined);
  const text = said => rulesFor(said).flat().join('\n'); assert.equal(text({}), text({ review: false })); assert.doesNotMatch(text({}), /review/); assert.match(text({ review: true }), /Note begins with "Review"/);
});
test('the program: every place that says sell for a held bank says review once it is on', async t => {
  const google = madeUpGoogle(), { app, ask } = await program(t, { google }), SBIN = 'NSE_EQ|INE062A01020';
  await ask('/trades', { kind: 'buy', key: SBIN, day: '2026-06-01', qty: 5, price: 700, account: 'Main' }); await app.archive.refresh(); await app.announcements.refresh(); await app.history.days(SBIN, { count: 300 }); await app.companies.load(app.symbols.get(SBIN), {});
  const add = (field, value) => ask('/facts', { name: 'SBIN', field, value, link: 'https://a.in/x', day: '2026-09-30', period: 'Q2FY27 standalone' }); await add('Net bad loans', 0.4); await add('Total capital', 16.09);
  const bank = seen => seen.rows.find(row => row.id === SBIN), first = await ask('/ranking/run', {}); await ask('/ranking/weights', { ...first.weights, sell: 100 });
  const answer = async (seen, side) => { const row = bank(seen), { ids: [id] } = await ask('/answers', { text: [side, 'SBIN', row.total, row.stored, row.web, row.good[0] ?? 'nothing', row.review ?? row.bad[0] ?? 'nothing', 'Run ' + seen.run].join(' | '), by: 'Claude' }); return app.answers.unsent().find(item => item.id === id); };
  const without = seen => withoutSheet({ ...seen, buy: [], held: [bank(seen)] });
  const off = await ask('/ranking/run', {}); assert.deepEqual([off.sell, off.review, bank(off).review], [[SBIN], undefined, undefined]); assert.equal((await answer(off, 'sell')).state, 'good'); assert.equal((await answer(off, 'review')).state, 'bad'); assert.doesNotMatch(without(off), /review: a bank|sell or review/i); assert.ok(!('review' in app.store.doc('rankRun', off.run)));
  app.store.putDoc('rank', 'sectors', { on: true }); app.ranking.invalidate(); const on = await ask('/ranking/run', {}), run = app.store.doc('rankRun', on.run);
  assert.deepEqual([on.sell, on.review], [[], [SBIN]]); assert.deepEqual([run.sell, run.review.map(item => item.key)], [[], [SBIN]]); assert.deepEqual([bank(on).total, bank(on).place, bank(on).parts], [bank(off).total, bank(off).place, bank(off).parts]); assert.match(bank(on).review, /^Review, no sale on points alone: \d+ points, and your line is 100\. The safety check found nothing/);
  assert.deepEqual((await answer(on, 'review')).problems, []); assert.match((await answer(on, 'sell')).problems.join(), /up for review/); assert.match((await ask('/ranking/one?key=' + encodeURIComponent(SBIN))).reason, /up for review and no sale/); assert.match(without(on), /buy, sell or review \|/); assert.ok(without(on).includes(bank(on).review));
  await ask('/vault/client', { client: CLIENT, secret: SECRET }); const { address } = await ask('/vault/signin', {}); await app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: new URL(address).searchParams.get('state') })); await ask('/vault/sync', {});
  assert.ok(fromCells('ranking', google.tab('Ranking'), { needs: ['name'] }).find(row => row.isin === 'INE062A01020').note.startsWith(bank(on).review)); assert.match(google.tab('Read me first').flat().join('\n'), /say review/);
  app.store.putDoc('rank', 'sectors', { on: false }); app.ranking.invalidate(); const back = await ask('/ranking/run', {}); assert.deepEqual([back.sell, back.review], [[SBIN], undefined]); await ask('/vault/sync', {}); assert.doesNotMatch(google.tab('Read me first').flat().join('\n'), /say review/);
});
