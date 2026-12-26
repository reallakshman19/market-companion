/** The reader's own data: holdings, fund figures, notes, stock names. All prices are made up. */
import { describe, expect, it } from 'vitest';
import { cleanAssets } from '../../shared/lists/oldAssets.js';
import { findNamed, needsOf, readEntry, valueBook } from './bookValue.js';
import { compareFunds, houseOf, kindOf, sipValue, sliceRange, worstFall } from './fundViews.js';
import { mineMatcher } from './news.js';
import { NSE_NAMES, searchStocks, stockName } from './nseNames.js';
import { targetIn } from './notes.js';

const DAY = '2026-12-21';
const rates = { dates: ['2026-12-18', DAY], rates: { INR: [90, 92], OMR: [0.3845, 0.3845] } };

describe('the portfolio on this page', () => {
  const INFY = 'NSE_EQ|INE009A01021', trade = (uid, kind, key, qty, price, more = {}) => ({ uid, account: 'Main', day: 20250110, kind, asset: 'share', key, name: key, qty, price, charges: 0, note: '', bought: '', terms: null, seq: 0, proof: '', ...more });
  const items = { rates, 'metal:XAU': { symbol: 'XAU', usd: 31.1034768 * 100, at: 5 }, 'fund:122639': { nav: 60, date: DAY, name: 'Sample Flexi' } }, value = (trades, more = {}) => valueBook({ trades, abouts: new Map(), sheet: [], read: id => items[id] ?? null, today: DAY, ...more });

  it('prices funds, gold and cash itself, and takes share prices from the PC', () => {
    const trades = [trade('a', 'buy', 'FUND|122639', 100, 50, { asset: 'fund' }), trade('b', 'buy', INFY, 2, 1000, { name: 'INFY' }), trade('c', 'hold', 'GOLD|22', 10, 5000, { asset: 'gold' }), trade('d', 'hold', 'CASH|OMR', 100, null, { asset: 'cash' })];
    const { rows, total, groups } = value(trades), by = Object.fromEntries(rows.map(row => [row.key, row]));
    expect(by['FUND|122639']).toMatchObject({ value: 6000, by: 'NAV', name: 'Sample Flexi' }); expect(by['FUND|122639'].gain).toBeCloseTo(0.2, 6); expect(by['GOLD|22'].value).toBeCloseTo(100 * 92 * 10 * 22 / 24, 0);
    expect(by['CASH|OMR'].value).toBeCloseTo(100 * 92 / 0.3845, 2); expect(by['CASH|OMR'].paid).toBeNull(); expect(by[INFY].value).toBeNull(); expect(total).toMatchObject({ priced: 3, all: 4 }); expect(total.gain).toBeCloseTo((6000 + by['GOLD|22'].value) / 55_000 - 1, 6); expect(groups.map(group => group.id)).toContain('share');
    const priced = value(trades, { sheet: [{ code: INFY, name: 'INFY', price: 1100, day: '2026-12-21 15:41' }] }); expect(priced.rows.find(row => row.key === INFY)).toMatchObject({ value: 2200, by: 'desk' }); expect(priced.latest).toBe('2026-12-21 15:41');
    expect(needsOf(trades)).toEqual(['fund:122639', 'metal:XAU', 'rates']);
  });
  it('a typed price counts until the PC has a newer one', () => {
    const at = day => value([trade('a', 'buy', INFY, 1, 1)], { abouts: new Map([[INFY, { key: INFY, price: 70, day: 20261218 }]]), sheet: [{ code: INFY, name: 'INFY', price: 60, day }] }).rows[0];
    expect(at('2026-12-17 15:00')).toMatchObject({ by: 'typed', value: 70 }); expect(at('2026-12-18 15:00')).toMatchObject({ by: 'desk', value: 60 });
  });
  it('deposits grow, loans count against what you own', () => {
    const { total, loans } = value([trade('a', 'hold', 'DUE|deposit|Bank', 1000, 1, { asset: 'interest', bought: '2025-12-21', day: 20251221, terms: { kind: 'deposit', rate: 8 } }), trade('b', 'hold', 'LOAN|Car', 400, 1, { asset: 'loan', day: 20261221, terms: { kind: 'loan', rate: 10, monthly: 10 } })]);
    expect(total.own).toBeCloseTo(1000 * 1.02 ** 4, 0); expect(loans).toHaveLength(1); expect(total.net).toBeCloseTo(total.own - 400, 6);
  });
  it('a name counts only when it fits exactly', () => {
    const book = { trades: [], sheet: [{ code: INFY, name: 'INFY', isin: 'INE009A01021' }] };
    expect(findNamed({ name: 'Infosys Ltd' }, book)).toMatchObject({ key: INFY }); expect(findNamed({ name: 'RELIANCE' }, book)).toMatchObject({ key: 'SYMBOL|RELIANCE' }); expect(findNamed({ name: 'x', isin: 'INE009A01021' }, book)).toMatchObject({ key: INFY });
    expect(findNamed({ name: 'TCS' }, { sheet: [], trades: [{ key: 'NSE_EQ|X', name: 'TCS' }] })).toMatchObject({ key: 'NSE_EQ|X' });
    for (const name of ['Relianse', '', 'Bank']) expect(findNamed({ name }, book)).toBeNull(); expect(findNamed({ name: 'Reliance', kind: 'fund' }, book)).toBeNull();
  });
  it('an entry says what is missing', () => {
    const what = { key: INFY, name: 'INFY', asset: 'share' }, read = more => readEntry({ act: 'buy', what, qty: '10', price: '5', charges: '', day: DAY, ...more }, DAY);
    expect(read().trade).toMatchObject({ kind: 'buy', qty: 10, price: 5, charges: null, day: 20261221, account: 'Main' }); expect(read({ act: 'hold', price: '' }).trade.price).toBeNull();
    for (const [more, words] of [[{ what: null }, /what/], [{ qty: '0' }, /how much/], [{ price: '' }, /price/], [{ price: 'x' }, /price/], [{ day: '2027-01-01' }, /future/], [{ day: '' }, /date/], [{ charges: '-1' }, /charges/]]) expect(read(more).error).toMatch(words);
  });
  it('the old list of gold and cash is still read', () => {
    expect(cleanAssets([{ id: 'g', kind: 'gold', karat: 22, quantity: 10, paid: 50_000 }, { id: 'c', kind: 'cash', currency: 'OMR', quantity: 100, paid: null }, { id: 'bad', kind: 'gold', karat: 9, quantity: 5, paid: null }]).map(row => row.id)).toEqual(['g', 'c']);
  });
});

describe('fund figures', () => {
  // One NAV a day for four years, rising 0.02% a day, with one 20% fall and recovery.
  const start = Date.parse('2022-12-21T00:00:00Z');
  const days = Array.from({ length: 1462 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10), nav: 100 * 1.0002 ** index * (index >= 700 && index < 720 ? 0.8 : 1),
  }));

  it('cuts a range from its first day, and keeps short histories whole', () => {
    expect(sliceRange(days, '1Y')[0].date).toBe('2025-12-21');
    expect(sliceRange(days, '5Y')).toHaveLength(days.length);
    expect(sliceRange(days, 'ALL')).toHaveLength(days.length);
  });
  it('finds the worst fall', () => {
    const fall = worstFall(days);
    expect(fall.fall).toBeCloseTo(-0.2, 2);
    expect(fall.from < fall.to).toBe(true);
    expect(worstFall(days.slice(0, 50))).toBeNull();
  });
  it('a monthly plan buys on each month\'s first NAV day, and needs enough history', () => {
    const flat = days.map(point => ({ ...point, nav: 50 }));
    expect(sipValue(flat, 10_000, 3)).toEqual({ paid: 360_000, value: 360_000 });
    expect(sipValue(days, 10_000, 3).value).toBeGreaterThan(360_000);
    expect(sipValue(days, 10_000, 5)).toBeNull();
  });
  it('compares funds from the same first day', () => {
    const other = days.map(point => ({ ...point, nav: 200 }));
    const result = compareFunds([{ code: '1001', name: 'A', history: days }, { code: '1002', name: 'B', history: other }], '1Y');
    expect(result.rows.map(row => row.points[0].value)).toEqual([100, 100]);
    expect(result.rows[0].gain).toBeCloseTo(1.0002 ** 365 - 1, 3);
    expect(result.rows[1].gain).toBeCloseTo(0, 6);
    expect(compareFunds([{ code: '1001', name: 'A', history: days }, { code: '1002', name: 'B', history: [] }], '1Y')).toBeNull();
  });
  it('reads the fund house and category from a name', () => {
    expect(houseOf('Franklin India Flexi Cap Fund')).toBe('Franklin India');
    expect(houseOf('Somebody Else Fund')).toBe('Other');
    expect(kindOf('SBI Small Cap Fund - Direct')).toBe('Small cap');
    expect(kindOf('UTI Nifty 50 Index Fund')).toBe('Index fund or ETF');
  });
});

describe('stock names and notes', () => {
  it('every name has a usable, unique symbol', () => {
    const symbols = NSE_NAMES.map(row => row.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols.length).toBeGreaterThan(200);
    for (const symbol of symbols) expect(symbol).toMatch(/^[A-Z0-9&-]{1,20}$/);
  });
  it('finds by symbol, name and other words', () => {
    expect(searchStocks('relian', 5)[0].symbol).toBe('RELIANCE');
    expect(searchStocks('state bank', 5)[0].symbol).toBe('SBIN');
    expect(searchStocks('sbi', 5).map(row => row.symbol)).toContain('SBIN');
    expect(searchStocks('', 5)).toEqual([]);
    expect(stockName('NOTREAL')).toBeNull();
  });
  it('reads a target from a note', () => {
    expect(targetIn('Buy below 1,150. Target 1,500')).toBe(1500);
    expect(targetIn('target price: Rs 2,000.50 by March')).toBe(2000.5);
    expect(targetIn('No number, target soon')).toBeNull();
    expect(targetIn(null)).toBeNull();
  });
  it('"Mine" matches names and short symbols, not parts of other words', () => {
    const mine = mineMatcher(['NSE:RELIANCE', 'NSE:LT', 'NSE:BEL'], ['Parag Parikh Flexi Cap Fund - Direct']);
    for (const title of ['Reliance Industries to raise funds', 'LT wins order', 'BEL up 3%', 'Parag Parikh fund adds stocks']) expect(mine(title), title).toBe(true);
    for (const title of ['Belgium votes', 'Results lt expectations', 'Label maker lists today', 'Markets fall']) expect(mine(title), title).toBe(false);
    expect(mineMatcher([], [])('Reliance')).toBe(false);
  });
});
