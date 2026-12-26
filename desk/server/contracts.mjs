/** Futures and options on this PC: their trades, what is open, and what each month brought. They stay out of the holdings and out of the sheet. */
import { byMonth, CASH_SETTLED, readContract, replayContracts, unitsOf, worthAtEnd } from '../../shared/book/contracts.js';
import { dayNumber } from './clock.mjs';

const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); }, clean = (text, most) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const lookOf = row => [row.account, row.day, row.side, row.symbol, Number(row.qty.toPrecision(9)), Number(row.price.toPrecision(7))].join('|');

export function createContracts({ store, clock, live }) {
  const rows = account => (account ? store.all('SELECT * FROM contracts WHERE account=? ORDER BY day,seq,id', account) : store.all('SELECT * FROM contracts ORDER BY day,seq,id')), told = () => live.tell('trades', {});
  const kept = name => { const { savedAt: _, ...values } = store.doc('contracts', name) ?? {}; return values; };
  function check({ account, day, side, symbol, expiry = null, qty, price, charges = null, note = '', trade = '' }) {
    const name = clean(symbol, 60).toUpperCase(), contract = readContract(name, expiry), number = value => (value === null || value === undefined || value === '' ? null : Number(value)), when = Number.isInteger(day) ? day : dayNumber(String(day ?? '')), cost = number(charges);
    if (!contract) refuse(`"${name || 'nothing'}" is not a name of a contract, such as NIFTY26DEC24500CE`); if (!(when >= 20_000_101) || when > dayNumber(clock.today())) refuse('Choose the date'); if (!['buy', 'sell'].includes(side)) refuse('Choose buy or sell');
    if (!(number(qty) > 0) || number(qty) > 1e9) refuse('Enter the quantity in units'); if (!(number(price) >= 0) || number(price) > 1e8 || number(price) === null) refuse('Enter the price'); if (cost !== null && !(cost >= 0 && cost < 1e9)) refuse('The charges are not a number');
    return { account: clean(account, 40) || 'Main', day: when, side, symbol: name, expiry: contract.expiry, qty: unitsOf(contract, number(qty)), price: number(price), charges: cost, note: clean(note, 200), trade: clean(trade, 60) };
  }
  /** Which rows of a file are new. A trade number settles it. Without one, equal rows count one by one. */
  function look(list) {
    const known = new Set(), looks = new Map(); for (const row of rows()) { if (row.trade) known.add(row.account + '|' + row.day + '|' + row.trade + '|' + row.symbol); looks.set(lookOf(row), (looks.get(lookOf(row)) ?? 0) + 1); } const fresh = [], bad = [];
    for (const raw of list) {
      let row; try { row = check(raw); } catch (error) { bad.push({ row: raw.row, why: error.message }); continue; } const id = row.account + '|' + row.day + '|' + row.trade + '|' + row.symbol, left = looks.get(lookOf(row)) ?? 0;
      if (row.trade ? known.has(id) : left > 0) { if (!row.trade) looks.set(lookOf(row), left - 1); continue; } if (row.trade) known.add(id); fresh.push(row);
    }
    return { fresh, bad, held: list.length - fresh.length - bad.length };
  }
  const insert = (list, batch = null) => { list.forEach((row, seq) => store.run('INSERT INTO contracts (account,day,seq,side,symbol,expiry,qty,price,charges,note,trade,batch) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', row.account, row.day, seq, row.side, row.symbol, row.expiry, row.qty, row.price, row.charges, row.note, row.trade, batch)); if (list.length) told(); };
  /** The closing value of the index on the last day, or a value typed by hand. */
  function endOf(contract, symbol) {
    const typed = kept('ends')[symbol]; if (typed !== undefined) return typed; const index = CASH_SETTLED[contract.under]; if (!index || !contract.expiry) return null;
    const row = store.get('SELECT close FROM index_value WHERE name=? COLLATE NOCASE AND day=?', index, contract.expiry); return row?.close > 0 ? worthAtEnd(contract, row.close) : null;
  }
  /** The symbol list names contracts its own way, so the live price is found by what the contract is. */
  const keyOf = ({ under, type, strike, expiry }) => (expiry ? store.get("SELECT key FROM instruments WHERE type=? AND expiry=? AND name=? AND COALESCE(strike,0)=? AND segment LIKE '%_FO'", type, expiry, under, strike ?? 0)?.key ?? null : null);
  return {
    look, insert, dropBatch: batch => { const { changes } = store.run('DELETE FROM contracts WHERE batch=?', batch); if (changes) told(); return changes; }, count: () => store.get('SELECT COUNT(*) AS count FROM contracts').count,
    overview(account) {
      const list = rows(account), { open, closed, waiting, results } = replayContracts(list, { today: dayNumber(clock.today()), endOf }), costs = account ? {} : kept('costs'), months = byMonth(results, costs), years = new Map(), short = ({ lots: _, ...item }) => item;
      for (const row of months) { const own = years.get(row.year) ?? { year: row.year, gross: 0, charges: 0, net: 0 }; for (const field of ['gross', 'charges', 'net']) own[field] += row[field]; years.set(row.year, own); }
      return { count: list.length, accounts: [...new Set(rows().map(row => row.account))].sort(), open: open.map(item => ({ ...short(item), key: keyOf(item.contract) })), closed: closed.map(short), waiting: waiting.map(short), months: months.map(row => ({ ...row, typed: costs[row.month] !== undefined })), years: [...years.values()], unknown: list.some(row => row.charges === null && costs[Math.floor(row.day / 100)] === undefined) };
    },
    trades: account => rows(account).reverse(),
    add(row) { const good = check(row); insert([good]); return good; },
    remove(ids) { store.together(() => { for (const id of ids) store.run('DELETE FROM contracts WHERE id=?', Number(id)); }); told(); return { gone: ids.length }; },
    /** What one unit was worth at the end, typed from the broker's report. Empty takes it back. */
    settle(symbol, price) { const name = clean(symbol, 60).toUpperCase(); if (!readContract(name)) refuse('That is not a contract'); const { [name]: _, ...rest } = kept('ends'), value = price === null || price === '' || price === undefined ? null : Number(price); if (value !== null && !(value >= 0 && value < 1e8)) refuse('Enter what one unit was worth at the end, or 0'); store.putDoc('contracts', 'ends', value === null ? rest : { ...rest, [name]: value }); told(); },
    costs(month, amount) { const id = String(month); if (!/^20\d{2}(?:0[1-9]|1[0-2])$/.test(id)) refuse('Choose a month'); const { [id]: _, ...rest } = kept('costs'), value = amount === null || amount === '' || amount === undefined ? null : Number(amount); if (value !== null && !(value >= 0 && value < 1e9)) refuse('Enter the charges of the month in rupees'); store.putDoc('contracts', 'costs', value === null ? rest : { ...rest, [id]: value }); told(); },
  };
}
