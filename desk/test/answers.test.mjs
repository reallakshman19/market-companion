/** Ten questions with known answers, and what an assistant can get wrong. All companies' figures are made up. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { checkAnswer, citedIn, figuresIn, readPasted, sinceThen } from '../../shared/rank/answers.js';
import { FIGURES } from '../../shared/rank/facts.js';
import { measuresFor, rate } from '../../shared/rank/formula.js';
import { toLookUp } from '../../shared/rank/lookup.js';
import { homeFolder } from '../server/config.mjs';
import { EVENING, LOOKUP, SETUP, setupFor, TOP3, withoutSheet } from '../../shared/vault/kit.js';
import { CLIENT, madeUpGoogle, SECRET } from './madeUpGoogle.mjs';
import { program } from './program.mjs';

const x = { known: true, ranked: true, held: true, stored: 56, total: 74, webs: [15, 18], sell: 55, place: 1, points: [15, 7, 3], texts: ['sales +18.2% a year', 'profit −34.1% a year', 'you hold 12', 'price 1520.5', 'P/E 28.2, its sector 23.3', 'Alpha wins order of 450 crore'], ids: new Set(['F-1', 'F-abc-12', 'n0123456789', 'B-9']) };
const good = { side: 'buy', name: 'Alpha', points: 74, stored: 56, web: 18, for: 'Sales grew 18% a year (F-1)', against: 'P/E 28.2 is above its sector, 23.3', rows: 'Ranking row 2; F-abc-12, n0123456789' }, problems = (change, more = {}) => checkAnswer({ ...good, ...change }, { ...x, ...more }).problems.join('|');
test('a good answer passes, and each kind of mistake is named', () => {
  assert.deepEqual(checkAnswer(good, x), { state: 'good', figures: 3, problems: [] });
  for (const [change, pattern, more] of [
    [{ for: 'Sales grew 81% a year' }, /^81% has no record$/], [{ for: 'Sales grew 18% a year and margins are 27.5%' }, /^27.5% has no record$/], [{ for: 'Sales grew 15% a year' }, /^15% has no record$/], [{ for: 'Profit grew 18% a year' }, /^18% has no record$/], [{ for: 'Margins of 15%' }, /^15% has no record$/], [{ for: 'P/E 23' , against: 'Sales −18% a year' }, /−18% has no record$/], [{ for: 'P/E of only 12' }, /^12 has no record$/], [{ points: 80 }, /56 and 18 don't make 80/], [{ stored: 60, points: 78 }, /says 60 stored points, the ranking has 56/], [{ web: 25, points: 81 }, /says 25 web points, the facts give 18/],
    [{ rows: 'F-999' }, /names F-999, and there is no such row/], [{ against: '' }, /leaves out/], [{ side: 'hold' }, /buy or sell/], [{ side: 'sell' }, /your line is 55/], [{}, /no place/, { ranked: false }], [{ side: 'sell', points: 50, stored: 35, web: 15 }, /you don't hold it/, { held: false, stored: 35 }], [{ web: '' }, /leaves out the stored points or the web points/], [{ rows: 'n9999999999' }, /no such row/],
  ]) assert.match(problems(change, more), pattern, JSON.stringify(change)); assert.match(checkAnswer(good, { known: false }).problems[0], /no company/);
  for (const text of ['Profit down 34% against a year ago', 'It holds 12 units at 1,520.50', 'An order of ₹450 crore in December 2026 (Facts row 4, https://a.in/2026/77)', 'On 24 Dec 2026 it won an order of 450 crore, in Q2 FY27', 'Ahead of NIFTY 50 for 6 months', 'It has 15 web points']) assert.equal(problems({ for: text }), '', text);
  assert.deepEqual(figuresIn('−3.5% and 1,20,000 since 2019-06-14').map(item => item.value), [-3.5, 120000]); assert.deepEqual(citedIn('F-1a-b2; I-f00ab, n0123456789, B-1'), ['F-1a-b2', 'I-f00ab', 'n0123456789', 'B-1']);
});
test('a pasted answer, and the way a suggestion went', () => {
  assert.deepEqual(readPasted('Here you are:\n| buy | **INFY** | 74 | 56 | 18 | good | bad | https://a.in |\n|---|---|---|---|---|---|---|\nsell | SBIN | 40 | 25 | 15 | a | b\nbuy more shares').map(row => [row.side, row.name, row.points, row.rows]), [['buy', 'INFY', '74', 'https://a.in'], ['sell', 'SBIN', '40', '']]);
  const own = [[20260101, 100], [20260201, 110], [20260401, 130]].map(([day, c]) => ({ day, c })), index = [[20260101, 1000], [20260201, 1020], [20260402, 1050]].map(([day, c]) => ({ day, c })), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9);
  const month = sinceThen(own, index, 20260103, 20260203); near(month.own, 10); near(month.index, 2); assert.equal(sinceThen(own, index, 20260103, 20260403), null, 'the span is not over'); assert.equal(sinceThen(own, index, 20251201, 20260201), null, 'no price then');
  const skill = fs.readFileSync(new URL('../../assistant-kit/market-vault/SKILL.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n'); assert.ok(skill.includes(SETUP), 'the skill and the text to copy say the same');
  const sheet = 'https://docs.google.com/spreadsheets/d/made-up/edit', links = setupFor(sheet); assert.ok(links.startsWith(SETUP) && links.includes('exactly this one: ' + sheet)); assert.ok(!/null|undefined|docs\.google/.test(setupFor())); for (const file of ['README.md', 'news/latest.json', 'companies/INFY.md', 'mood/market.csv', 'official/latest.json']) assert.ok(setupFor().includes('/Market_DB/main/' + file), file);
  assert.match(fs.readFileSync(new URL('../start-here.txt', import.meta.url), 'utf8'), /LOCALAPPDATA%\\Market_B\b/); assert.ok(homeFolder({ LOCALAPPDATA: 'C:' }, 'win32').endsWith('Market_B'), 'the guide names the folder that is used');
  // The daily task names exactly the figures that bring a company to a place, for a bank and for the others.
  const group = start => LOOKUP.split('\n').find(line => line.includes(start)).split(start)[1].split('; ').map(name => name.trim()), every = group('Every company: ');
  for (const [money, start] of [[false, 'not a bank or lender: '], [true, 'it is a bank or lender: ']]) assert.deepEqual([...every, ...group(start)].sort(), toLookUp({ missing: measuresFor(money).filter(item => ['business', 'price'].includes(item.part) || /^(?:Promoters|Foreign)/.test(item.name)).map(item => item.name), money }).first.sort());
  // One missing figure keeps a company without a place, and the two spare ones bring it back, as the text says.
  const known = { close: 100, sma200: 95, month6: 0.05, high52: 120, atr: 2, announced: { points: 0, words: '' }, tone: { value: 0, count: 1 }, sectorTone: { value: 0 }, sales3y: 10, profit3y: 10, roce: 15, cashToProfit: 90, liabilityRatio: 40, pe: 20 };
  assert.equal(rate({ ...known, sectorPe: 25 }).ranked, true); assert.equal(rate(known).ranked, false); assert.equal(rate({ ...known, promotersChange: 0, foreignChange: 1 }).ranked, true); assert.ok(LOOKUP.includes('Promoters, change in a year; Foreign funds, change in a year'));
  assert.ok([...every, ...group('not a bank or lender: '), ...group('it is a bank or lender: ')].every(name => FIGURES[name]));
  for (const text of [SETUP, TOP3, EVENING, LOOKUP]) assert.ok(text.length > 100 && !/[₹$]|\bRs\b/.test(text));
});
test('ten questions: each answer from the program\'s own list passes, each planted figure is caught, on every path', async t => {
  const google = madeUpGoogle(), { app, ask } = await program(t, { google }); for (const [key, qty] of [['NSE_EQ|INE009A01021', 10], ['NSE_EQ|INE062A01020', 5], ['NSE_EQ|INE467B01029', 7]]) await ask('/trades', { kind: 'buy', key, day: '2026-02-20', qty, price: 1000, account: 'Main' });
  await app.archive.refresh(); await app.announcements.refresh(); for (const share of app.symbols.shares().slice(0, 5)) { await app.history.days(share.key, { count: 300 }); await app.companies.load(share, {}); } await app.history.days('NSE_INDEX|Nifty 50', { count: 300 });
  const seen = await ask('/ranking/run', {}), ranked = seen.rows.filter(row => row.ranked); assert.equal(ranked.length, 5);
  // Cite the exact ranking version and use only eligible sides.
  const line = (row, change = {}) => { const all = { side: row.total >= 55 ? 'buy' : 'sell', symbol: row.symbol, total: row.total, stored: row.stored, web: row.web, for: row.good[0] ?? 'nothing stands out', against: row.bad[0] ?? 'nothing stands out', rows: 'Run ' + seen.run, ...change }; return ['side', 'symbol', 'total', 'stored', 'web', 'for', 'against', 'rows'].map(name => all[name]).join(' | '); }, checked = async text => { const { ids } = await ask('/answers', { text, by: 'Claude' }); return app.answers.unsent().find(row => row.id === ids[0]); };
  for (const row of ranked) {
    const selected = seen.buy.includes(row.id) || seen.sell.includes(row.id);
    const result = await checked(line(row));
    assert.equal(result.state, selected ? 'good' : 'bad');
    if (!selected) assert.match(result.problems.join(), /shortlist/);
    const planted = await checked(line(row, { for: 'Sales grew 987.6% a year' }));
    assert.match(planted.problems.join(), /987\.6% has no record/);
  }
  await assert.rejects(ask('/answers', { text: 'I would buy Infosys.' }), /No line reads/); assert.match((await checked('buy | Unknown Works | 90 | 70 | 20 | a | b | ')).problems[0], /no company/);
  // The same through the sheet: rows of an assistant come in with the next sync, those pasted here go out.
  await ask('/vault/client', { client: CLIENT, secret: SECRET }); const { address } = await ask('/vault/signin', {}); await app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: new URL(address).searchParams.get('state') })); await ask('/vault/sync', {}); const count = google.tab('Answers').length; assert.equal(count, app.answers.view().groups.reduce((sum, group) => sum + group.rows.length, 0) + 1); await ask('/vault/sync', {}); assert.equal(google.tab('Answers').length, count, 'each goes out once');
  const top = ranked[0], cells = change => { const said = { asked: app.clock.today(), by: 'chatgpt', question: 'Top 3', name: top.name, side: 'buy', points: top.total, stored: top.stored, web: top.web, data: top.data, rows: 'Run ' + seen.run, for: top.good[0], against: top.bad[0] ?? 'nothing', price: '', ...change }; return [said.id, said.asked, said.by, said.question, said.name, said.side, said.points, said.stored, said.web, said.data, said.rows, said.for, said.against, said.price]; };
  google.cells('Answers').push(cells({ id: 'A-70' }), cells({ id: 'A-71', for: 'An order worth 7,777 crore' })); await ask('/vault/sync', {}); const mine = app.answers.view().groups.find(group => group.by === 'chatgpt'); assert.deepEqual(mine.rows.map(row => row.state), top.total >= 55 ? ['good', 'bad'] : ['bad', 'bad']); assert.match(mine.rows[1].problems.join(), /7,777 has no record/); assert.equal(mine.bad, top.total >= 55 ? 1 : 2);
  // The verdict stays as it was given, also when points move later. Checked again, it counts by today's data.
  await ask('/facts', { name: top.symbol, field: 'Fraud or default reported', link: 'https://a.in/x', day: '2026-12-21' }); await ask('/ranking/run', {}); await ask('/vault/sync', {}); assert.equal(app.answers.view().groups.find(group => group.by === 'chatgpt').rows[0].state, mine.rows[0].state);
  google.cells('Answers').splice(-1, 1); await ask('/vault/sync', {}); assert.equal(app.answers.view().groups.find(group => group.by === 'chatgpt').rows.length, 1);
  const text = withoutSheet({ day: seen.day, weights: seen.weights, buy: ranked, held: seen.rows.filter(row => row.held), facts: seen.facts }); assert.ok(text.includes(top.symbol)); for (const trade of app.portfolio.trades()) assert.ok(!text.includes(String(trade.qty * trade.price)));
});
test('an answer is checked against the ranking it names, also a day later and after the facts changed', async t => {
  const { app, ask, later } = await program(t); for (const key of ['NSE_EQ|INE009A01021', 'NSE_EQ|INE062A01020', 'NSE_EQ|INE467B01029']) await ask('/trades', { kind: 'buy', key, day: '2026-02-20', qty: 5, price: 1000, account: 'Main' });
  await app.archive.refresh(); await app.announcements.refresh(); for (const share of app.symbols.shares().slice(0, 5)) { await app.history.days(share.key, { count: 300 }); await app.companies.load(share, {}); }
  await ask('/facts', { name: 'INFY', field: 'Large order won', link: 'https://a.in/order', day: '2026-12-20' }); const seen = await ask('/ranking/run', {}), day = app.clock.today(), id = seen.buy[0] ?? seen.sell[0], row = seen.rows.find(each => each.id === id), said = (name, change = {}) => ({ id: name, asked: day, by: 'claude', question: 'Top 3', name: row.name, side: seen.buy.includes(id) ? 'buy' : 'sell', points: row.total, stored: row.stored, web: row.web, rows: 'Run ' + seen.run, for: row.good[0], against: row.bad[0] ?? 'nothing stands out', ...change });
  const state = async (name, change) => { await app.answers.take([said(name, change)]); const { state: is, problems: why } = app.store.doc('answer', name); return [is, why.join('|')]; }; assert.deepEqual(await state('A-1'), ['good', '']);
  // The company itself moves, so today's points are others than those the assistant saw.
  await ask('/facts', { name: row.symbol, field: 'Fraud or default reported', link: 'https://a.in/x', day: '2026-12-21' }); const next = await ask('/ranking/run', {}); assert.notEqual(next.run, seen.run); assert.notEqual(next.rows.find(each => each.id === id).total, row.total);
  assert.deepEqual(await state('A-2'), ['good', ''], 'the same day, on an older version'); later(24 * 3_600_000); assert.deepEqual(await state('A-3'), ['good', ''], 'a day later'); assert.equal((await ask('/answers/check', { id: 'A-3' })).state, 'good'); assert.equal(app.store.doc('answer', 'A-3').run, seen.run);
  // It stays as strict as on the first day.
  for (const [name, change, pattern] of [['A-4', { for: 'Sales grew 987.6% a year' }, /987\.6% has no record/], ['A-5', { points: row.total + 1, stored: row.stored + 1 }, /stored points, the ranking has/], ['A-6', { asked: app.clock.today() }, /no matching dated ranking/], ['A-7', { rows: 'Run 1-abc-1' }, /version differs/], ['A-8', { rows: `Run ${seen.run}; F-999` }, /names F-999/]]) { const [is, why] = await state(name, change); assert.equal(is, 'bad', name); assert.match(why, pattern); }
  const saved = app.store.doc('rankRun', seen.run); app.store.putDoc('rankRun', seen.run, { ...saved, digest: 'altered' }); assert.match((await state('A-9'))[1], /version differs/, 'a version that was altered proves nothing');
});
test('suggestions are followed with this PC\'s own prices, and the formula alone stands beside them', async t => {
  const { app, ask } = await program(t, { pull: false }), INFY = 'NSE_EQ|INE009A01021'; await app.history.days(INFY, { count: 300 }); await app.history.days('NSE_INDEX|Nifty 50', { count: 300 });
  app.store.putDoc('answer', 'A-1', { id: 'A-1', asked: '2026-06-01', by: 'claude', side: 'buy', key: INFY, symbol: 'INFY', state: 'good', figures: 1, problems: [] }); app.store.putDoc('answer', 'A-2', { id: 'A-2', asked: '2026-06-01', by: 'claude', side: 'sell', key: INFY, symbol: 'INFY', state: 'good', figures: 1, problems: [] }); app.store.putDoc('answer', 'A-3', { id: 'A-3', asked: '2026-06-01', by: 'claude', side: 'buy', key: INFY, symbol: 'INFY', state: 'bad', figures: 1, problems: ['x'] }); app.store.run('INSERT INTO ranks VALUES (20260601,?,1,80,60,20,100)', INFY);
  const legacy = await ask('/answers');
  assert.equal(legacy.rows.length, 0, 'legacy decisions have no capture time');
  const at = Date.parse('2026-05-31T12:00:00Z');
  for (const id of ['A-1', 'A-2']) app.store.putDoc('answerDecision', id, { ...app.store.doc('answer', id), checked: at });
  app.store.putDoc('rankRun', 'June', { at, known: '2026-05-31', total: 1, buy: [{ key: INFY, symbol: 'INFY', points: 80 }] });
  const { score, rows, spans } = await ask('/answers'); assert.deepEqual(spans, ['1 month', '3 months', '6 months', '1 year']); assert.deepEqual(score.map(row => [row.by, row.count]), [['The formula alone', 1], ['claude', 2]]); const own = score[1]; assert.deepEqual(own.spans.map(span => span.count), [2, 2, 2, 0]); for (const span of own.spans.slice(0, 3)) { assert.equal(span.hits, 1, 'a purchase and a sale can\'t both be ahead'); assert.ok(Math.abs(span.ahead) < 1e-9); } assert.equal(rows.length, 3);
  const closes = app.store.days(INFY), before = day => closes.filter(row => row.day <= day).at(-1).c; assert.ok(Math.abs(rows[0].moves[0].own - (before(20260701) / before(20260601) - 1) * 100) < 1e-9);
});
