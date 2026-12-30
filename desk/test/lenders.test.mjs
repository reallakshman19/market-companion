/** One safety check before a bank can be a buy, and the group Finance sorted. Switched off, nothing may count differently. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPANIES } from '../../db-jobs/public/jobs/words/match.js';
import { FIGURES, readFacts } from '../../shared/rank/facts.js';
import { ends, rank, rate } from '../../shared/rank/formula.js';
import { ALONE, FINANCE, isAlone, kindOf, leastCapital, NO_VIEW, safetyOf } from '../../shared/rank/lenders.js';
import { lookUpWords, toLookUp } from '../../shared/rank/lookup.js';
import { fromCells } from '../../shared/vault/format.js';
import { CLIENT, madeUpGoogle, SECRET } from './madeUpGoogle.mjs';
import { program } from './program.mjs';

const INFY = 'NSE_EQ|INE009A01021', SBIN = 'NSE_EQ|INE062A01020', growth = (from, to) => ((to / from) ** (1 / 3) - 1) * 100;
/** Seven historical examples. Check inputs are percentages in the original reporting basis. Yes Bank and IndusInd show what it can't see. [name, figures, state, words]. */
const TRIAL = [
  ['Yes Bank, April 2018', { kind: 'bank', sales3y: growth(11572, 20267), profit3y: growth(2005, 4225), roe: 17.7, roa: 1.6, nnpa: 0.64, capital: 18.4, historicalFloor: 10.875, foundBad: 314.96, loanGrowth: 53.9 }, 'clear', /found nothing, .*That is no reason to buy$/],
  ['Lakshmi Vilas Bank, April 2017', { kind: 'bank', sales3y: growth(2187.54, 3349.42), profit3y: growth(59.65, 256.07), roe: 14.39, roa: 0.83, nnpa: 1.76, capital: 10.38, historicalFloor: 10.25 }, 'fails', /total capital of 10\.38%, and it needs 10\.25% with 1 point to spare$/],
  ['IndusInd Bank, April 2024', { kind: 'bank', sales3y: growth(29000, 45748), profit3y: growth(2836, 8950), roe: 15, roa: 1.84, nnpa: 0.57, capital: 17.23 }, 'clear', /found nothing/],
  ['ICICI Bank, May 2018', { kind: 'bank', sales3y: growth(49091, 54966), profit3y: growth(11175, 6777), roe: 7, roa: 0.87, nnpa: 4.77, capital: 18.42, historicalFloor: 10.98 }, 'fails', /^no buy: .* net bad loans of 4\.77%, and 3% is the most$/],
  ['HDFC Bank, April 2018', { kind: 'bank', sales3y: growth(48470, 80241), profit3y: growth(10216, 17487), roe: 18, roa: 1.93, nnpa: 0.4, capital: 14.8, historicalFloor: 11.025 }, 'clear', /found nothing/],
  // DHFL. Angel Broking Q4 FY18, p. 1 (rounded NNPA), and CARE, 8 May 2018, p. 1.
  // https://www.angelone.in/get-co-pdf/AngelBrokingResearch_DHFL%20Result%204QFY2018.pdf
  // https://www.careratings.com/upload/CompanyFiles/PR/Dewan%20Housing%20Finance%20Corporation%20Ltd.-05-08-2018.pdf
  ['DHFL, May 2018', { kind: 'lender', sales3y: growth(5981.6, 10464.5), profit3y: growth(621.3, 1172.1), roe: 14.1, roa: 1.2, nnpa: 0.5, capital: 15.29 }, 'none', /^none is proven for finance companies that lend\./],
  // Bajaj Finance Q4 FY18, p. 12. Three-month overdue basis and total capital including Tier II.
  // https://cms-assets.bajajfinserv.in/is/content/bajajfinance/ip-q4fy18-finalpdf?fmt=pdf&scl=1#page=12
  ['Bajaj Finance, May 2018', { kind: 'lender', sales3y: growth(5392, 13329), profit3y: growth(898, 2647), roe: 20, roa: 3.64, nnpa: 0.38, capital: 24.71 }, 'none', /^none is proven for finance companies that lend\./],
];
test('real lenders: the check gives and takes no points, and says what it found', () => {
  for (const [name, { kind, ...figures }, state, words] of TRIAL) {
    const old = rate({ ...figures, money: true }), { kind: _, safety, blocked, ...own } = rate({ ...figures, money: true, kind }), front = blocked ? [safety.words] : [];
    assert.deepEqual(own, { ...old, bad: [...front, ...old.bad] }, name + ': every point, measure and gap as before'); assert.equal(safety.state, state, name); assert.match(safety.words, words, name); assert.equal(blocked, state === 'fails', name);
  }
});
test('another lender: no check is claimed, nothing is blocked, and the bank\'s limits are not borrowed', () => {
  const x = { id: 'a', symbol: 'AAA', money: true, sales3y: 15, profit3y: 18, roe: 17, roa: 1.9, pe: 10, peMiddle: 14, sectorPe: 14, pb: 2, pbMiddle: 3, close: 120, sma200: 100, month6: 0.2, high52: 122, atr: 2, announced: { points: 4, words: 'x' }, tone: { value: 0.5, count: 3 }, sectorTone: { value: 0.4 }, promotersChange: 0, foreignChange: 1 }, plain = rate(x);
  for (const figures of [{}, { nnpa: 0.55, capital: 15.3 }, { nnpa: 42.7, capital: 13.54 }]) {
    const row = rate({ ...x, ...figures, kind: 'lender' }); assert.deepEqual([row.total, row.ranked, row.blocked, row.safety.state, row.safety.missing.length], [plain.total, true, false, 'none', 0]);
    assert.match(row.safety.words, /only 5 of the 10 .* most of its alarms were false$/); assert.doesNotMatch(row.safety.words, /found nothing|clear|pass|only tried on banks/); assert.deepEqual(row.bad, plain.bad);
  }
  assert.equal(ends(rank([{ ...x, nnpa: 42.7, kind: 'lender' }]), new Set()).buy.length, 1, 'no rule keeps it out, as none held up');
});
test('without a kind nothing counts differently, and a company or a missing view is told apart', () => {
  const x = { id: 'a', symbol: 'AAA', sales3y: 9, profit3y: 7, roce: 14, cashToProfit: 80, liabilityRatio: 50, roe: 14, roa: 1.2, pe: 20, sectorPe: 22, pb: 2, close: 100, sma200: 95 };
  for (const money of [true, false]) { const old = rate({ ...x, money }); assert.deepEqual(rate({ ...x, money, gnpa: 9, nnpa: 5, cet1: 7, capital: 8, foundBad: 300 }), old, 'the new figures alone change nothing'); for (const own of ['kind', 'safety', 'blocked']) assert.ok(!(own in old)); }
  const { kind, ...company } = rate({ ...x, money: false, kind: 'company' }); assert.equal(kind, 'company'); assert.deepEqual(company, rate({ ...x, money: false }));
  const exchange = { ...x, roe: 20, roa: 20 }; assert.notEqual(rate({ ...exchange, money: false, kind: 'company' }).total, rate({ ...exchange, money: true }).total, 'a company of Finance that doesn\'t lend is counted anew');
  for (const none of Object.keys(NO_VIEW)) { const own = rate({ ...x, money: false, kind: none, tone: { value: 0, count: 0 }, sectorTone: { value: 0 }, month6: 0, high52: 100, atr: 2, announced: { points: 0, words: '' } }); assert.equal(own.ranked, false); assert.match(own.bad[0], /^no view/); }
});
test('every company of Banks and Finance is sorted once, and an exchange is never a lender', () => {
  const finance = COMPANIES.filter(row => row.group === 'Finance').map(row => row.symbol), sorted = Object.values(FINANCE).flatMap(set => [...set]);
  assert.deepEqual([...sorted].sort(), [...finance].sort(), 'none missing, none twice, none that is gone'); assert.deepEqual(Object.values(FINANCE).map(set => set.size), [39, 25, 11, 10]);
  for (const [symbol, kind] of [['BSE', 'company'], ['HDFCAMC', 'company'], ['SBILIFE', 'insurer'], ['BAJAJFINSV', 'holding'], ['BAJFINANCE', 'lender'], ['NEWNAME', 'unsorted']]) assert.equal(kindOf(symbol, 'Finance'), kind, symbol);
  for (const row of COMPANIES.filter(item => item.group === 'Banks')) assert.equal(kindOf(row.symbol, row.group), 'bank'); assert.equal(kindOf('INFY', 'IT', 'Banks'), 'company'); assert.deepEqual([kindOf('X', null, 'Private Bank'), kindOf('X', null, 'Life Insurance'), kindOf('X', null, 'NBFC'), kindOf('X', null, null)], ['bank', 'insurer', 'unsorted', 'company']);
});
test('the check only keeps a bank from being a buy: no sale, no lost place, and a gap is never a pass', () => {
  const sound = { money: true, kind: 'bank', nnpa: 0.3, capital: 18, sales3y: 15, profit3y: 18, roe: 17, roa: 1.9, pe: 10, peMiddle: 14, sectorPe: 14, pb: 2, pbMiddle: 3, close: 120, sma200: 100, month6: 0.2, high52: 122, atr: 2, announced: { points: 4, words: 'x' }, tone: { value: 0.5, count: 3 }, sectorTone: { value: 0.4 }, promotersChange: 0, foreignChange: 1 }, weak = { sales3y: 0, profit3y: 0, roe: 6, roa: 0.4, pe: 15, pb: 4, close: 90, month6: -0.2 };
  const list = change => rank([{ ...sound, id: 'a', symbol: 'AAA', ...change }]), at = change => { const { buy, sell, review } = ends(list(change), new Set(['a'])); assert.equal(sell.length, 0); return [buy.length, review.length]; }, total = list({})[0].total;
  assert.deepEqual(at({}), [1, 0]); for (const limit of [{ nnpa: 3 }, { capital: 12.5 }, { capital: 16, capitalLeast: 15 }, { foundBad: 300 }, { loanGrowth: 90 }, { gnpa: 9, cet1: 7, creditCost: 8 }]) assert.deepEqual(at(limit), [1, 0], 'just inside, or no part of the check: ' + JSON.stringify(limit));
  for (const [change, state, words] of [[{ nnpa: 3.01 }, 'fails', /3\.01%/], [{ capital: 12.49 }, 'fails', /12\.49%, and it needs 11\.5%/], [{ nnpa: 4, capital: null }, 'fails', /4%.*; no figure .* total capital$/], [{ nnpa: null }, 'unchecked', /couldn't be made, .* for net bad loans$/], [{ capital: undefined }, 'unchecked', /for total capital$/], [{ nnpa: null, capital: null }, 'unchecked', /for net bad loans and total capital$/]]) {
    const [row] = list(change); assert.deepEqual(at(change), [0, 0], JSON.stringify(change)); assert.deepEqual([row.place, row.total, row.safety.state, row.bad[0]], [1, total, state, row.safety.words]); assert.match(row.safety.words, words); assert.match(row.safety.words, /^no buy/); assert.doesNotMatch(row.safety.words, /pass|found nothing/);
  }
  assert.doesNotMatch(list({})[0].good.join() + list({})[0].bad.join(), /safety/, 'nothing found is no reason for it'); for (const change of [{}, { nnpa: 9 }, { nnpa: null }]) assert.deepEqual(at({ ...weak, ...change }), [0, 1], 'few points bring a review, whatever the check says, and no sale');
  assert.equal(safetyOf({ kind: 'company', nnpa: 9 }), null); assert.deepEqual([['SBIN'], ['HDFCBANK'], ['ICICIBANK'], ['PNB'], ['UJJIVANSFB', 'UJJIVAN SMALL FINANC BANK'], ['NEWSFB', 'NEW SMALL FINANCE BANK LTD'], ['AUBANK', 'x', 11.5]].map(([symbol, name, capitalLeast]) => leastCapital({ symbol, name, capitalLeast })), [12.3, 11.9, 11.7, 11.5, 15, 15, 15]);
});
test('what to look up for a bank begins with what the check needs', () => {
  const start = { close: 100, sma200: 95, month6: 0.1, high52: 120, atr: 2, roe: 14, money: true, kind: 'bank' }, wanted = change => { const x = { ...start, ...change }, own = rate(x); return toLookUp({ missing: own.missing, money: true, safety: own.safety, values: x }); };
  assert.deepEqual(wanted({}).check, ['Net bad loans', 'Total capital']); assert.match(lookUpWords(wanted({ nnpa: 1 })), /^For the safety check: Total capital\. /); for (const change of [{ nnpa: 1, capital: 17 }, { kind: undefined }, { kind: 'lender' }]) assert.ok(!('check' in wanted(change))); for (const name of wanted({}).check) assert.ok(FIGURES[name]);
});
test('bank figures: the lender\'s own accounts only, no zero that means blank, no wrong unit', () => {
  const today = '2026-12-26', row = (field, value, more = {}) => ({ id: 'F-1', field, value, unit: '%', link: 'https://a-paper.in/x', day: '2026-09-30', points: '', period: 'Sep 2026, standalone', ...more }), read = (item, more) => readFacts([item], { today, ...more }), why = (item, more) => read(item, more).notes.map(note => note.why).join();
  assert.equal(read(row('Gross bad loans', 1.45)).figures.gnpa.value, 1.45); for (const period of ['', undefined, 'Sep 2026', 'Sep 2026, consolidated', 'standalone and consolidated']) { const item = row('Gross bad loans', 1.45, { period }); assert.match(why(item), /standalone/, String(period)); assert.equal(read(item, { trusted: new Set(['F-1']) }).figures.gnpa, undefined); }
  assert.equal(isAlone('Sep 2026, unconsolidated'), true); for (const field of ['Gross bad loans', 'Net bad loans', 'Core capital', 'Total capital']) { const item = row(field, 0); assert.match(why(item), /mostly means blank/); assert.equal(read(item).notes[0].waits, true); assert.deepEqual(read(item).figures, {}); }
  assert.equal(read(row('Net bad loans', 0), { trusted: new Set(['F-1']) }).figures.nnpa.value, 0, 'unless the owner says it is right'); assert.match(why(row('Core capital', 0.1277)), /anything usual/, '12.77% written as a fraction'); assert.match(why(row('Gross bad loans', 167495)), /anything usual/, 'an amount instead of a share');
  assert.match(why(row('Gross bad loans', 1.45, { day: '2026-07-01' })), /out of date/); assert.equal(read(row('Bad loans the Reserve Bank added', 0, { period: 'FY 2026', day: '2026-03-31' })).figures.foundBad.value, 0, 'none found is an answer'); assert.equal(read(row('Profit a share growth, 3 years, a year', 6.2, { period: 'FY 2026, consolidated', day: '2026-03-31' })).figures.eps3y.value, 6.2);
  assert.match(why(row('Total capital it needs', 9, { period: 'FY 2026' })), /anything usual/, '9% leaves out the buffer, and would let too much through');
  for (const field of ALONE) assert.ok(Object.values(FIGURES).some(([name]) => name === field), field);
});
test('the program: off, the new facts are checked and change no points; on, a bank is checked and no point moves', async t => {
  const google = madeUpGoogle(), { app, ask } = await program(t, { google }); await ask('/trades', { kind: 'buy', key: SBIN, day: '2026-06-01', qty: 5, price: 700, account: 'Main' }); await app.archive.refresh(); await app.announcements.refresh();
  for (const key of [INFY, SBIN]) { await app.history.days(key, { count: 300 }); await app.companies.load(app.symbols.get(key), {}); } const row = (seen, id) => seen.rows.find(item => item.id === id), counted = item => ({ ...item, was: null, sources: null, recent: null }), before = await ask('/ranking/run', {}), day = '2026-09-30', add = (field, value, more = {}) => ask('/facts', { name: 'SBIN', field, value, link: 'https://a.in/x', day, period: 'Sep 2026, standalone', ...more });
  await assert.rejects(add('Gross bad loans', 1.6, { period: 'Sep 2026' }), /standalone/); for (const [field, value] of [['Gross bad loans', 1.6], ['Net bad loans', 0.4]]) await add(field, value);
  const off = await ask('/ranking/run', {}); assert.deepEqual(counted(row(off, SBIN)), counted(row(before, SBIN)), 'switched off'); assert.deepEqual(counted(row(off, INFY)), counted(row(before, INFY))); assert.ok(!('kind' in row(off, SBIN)));
  app.store.putDoc('rank', 'sectors', { on: true }); app.ranking.invalidate(); const points = ({ total, parts, web, data, ranked, place, measures, good }) => ({ total, parts, web, data, ranked, place, measures, good }), on = await ask('/ranking/run', {}), bank = row(on, SBIN), one = () => ask('/ranking/one?key=' + encodeURIComponent(SBIN));
  assert.equal(bank.safety.state, 'unchecked'); assert.equal(bank.blocked, true); assert.deepEqual(bank.wanted.check, ['Total capital']); assert.deepEqual(points(bank), points(row(before, SBIN)), 'not a point moves'); assert.deepEqual((({ kind: _, ...rest }) => rest)(counted(row(on, INFY))), counted(row(before, INFY)), 'no other company moves');
  await add('Total capital', 16.09); const clear = row(await ask('/ranking/run', {}), SBIN); assert.deepEqual([clear.safety.state, clear.blocked, clear.wanted.check], ['clear', false, undefined]); assert.match((await one()).safety.words, /total capital of 16\.09% where it needs 12\.3%/); assert.ok(![...clear.good, ...clear.bad].some(words => /safety/.test(words)));
  await add('Total capital', 13.1, { day: '2026-10-31' }); const failed = await ask('/ranking/run', {}); assert.match(row(failed, SBIN).bad[0], /^no buy: it fails the safety check with total capital of 13\.1%/); assert.ok(!failed.buy.includes(SBIN)); assert.deepEqual(points(row(failed, SBIN)), points(row(before, SBIN)));
  await ask('/vault/client', { client: CLIENT, secret: SECRET }); const { address } = await ask('/vault/signin', {}); await app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: new URL(address).searchParams.get('state') })); await ask('/vault/sync', {});
  assert.match(fromCells('ranking', google.tab('Ranking'), { needs: ['name'] }).find(item => item.isin === 'INE062A01020').against, /^no buy: it fails the safety check/);
  app.store.putDoc('rank', 'sectors', { on: false }); app.ranking.invalidate(); assert.deepEqual(counted(row(await ask('/ranking/run', {}), SBIN)), counted(row(before, SBIN)), 'and off again');
});
