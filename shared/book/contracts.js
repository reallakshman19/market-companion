/**
 * Futures and options. They are no holdings: one can sell first and buy later, and every contract ends on a day.
 *
 * A row is { id, account, day, seq, side: 'buy' | 'sell', symbol, expiry, qty, price, charges }. `qty` is in units, not in lots.
 */
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '), TINY = 1e-8;
const real = (year, month, day) => { const date = new Date(Date.UTC(year, month - 1, day)); return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? year * 10_000 + month * 100 + day : null; };
const lastDay = month => { const year = Math.floor(month / 100), date = new Date(Date.UTC(year, month % 100, 0)); return month * 100 + date.getUTCDate(); };
/** The indices whose contracts end in cash, with the name NSE uses for their closing value. */
export const CASH_SETTLED = Object.freeze({ NIFTY: 'Nifty 50', BANKNIFTY: 'Nifty Bank', FINNIFTY: 'Nifty Financial Services', MIDCPNIFTY: 'Nifty Midcap Select', NIFTYNXT50: 'Nifty Next 50', SENSEX: null, BANKEX: null, SENSEX50: null });
const CURRENCY = /^(?:USD|EUR|GBP|JPY)(?:INR|USD|JPY)$/;

/**
 * What a broker's name for a contract means: NIFTY26DEC24500CE, NIFTY26D2424500PE (a weekly one), RELIANCE26DECFUT, or
 * "NIFTY 24500 CE 29 DEC 2026". `expiry` is the last day when the file says it. Null when it isn't a contract.
 */
export function readContract(text, expiry = null) {
  const clean = String(text ?? '').toUpperCase().trim().replace(/\s+/g, ' '); let under, type, strike = null, month = null, day = expiry, parts;
  if ((parts = /^([A-Z][A-Z0-9&-]*?)(\d{2})([A-Z]{3})(?:(FUT)|(\d+(?:\.\d+)?)(CE|PE))$/.exec(clean)) && MONTHS.includes(parts[3])) { under = parts[1]; month = (2000 + Number(parts[2])) * 100 + MONTHS.indexOf(parts[3]) + 1; type = parts[4] ?? parts[6]; strike = parts[5] ? Number(parts[5]) : null; }
  else if ((parts = /^([A-Z][A-Z0-9&-]*?)(\d{2})([1-9OND])(\d{2})(\d+(?:\.\d+)?)(CE|PE)$/.exec(clean))) { under = parts[1]; day ??= real(2000 + Number(parts[2]), { O: 10, N: 11, D: 12 }[parts[3]] ?? Number(parts[3]), Number(parts[4])); if (!day) return null; month = Math.floor(day / 100); strike = Number(parts[5]); type = parts[6]; }
  else if ((parts = /\b(\d{1,2})[ -]?([A-Z]{3})[A-Z]*[ -]?(\d{4}|\d{2})\b/.exec(clean)) && MONTHS.includes(parts[2])) {
    const words = clean.replace(parts[0], ' ').split(' ').filter(word => word && !/^(?:OPT|FUT)(?:IDX|STK|CUR)$/.test(word)); type = words.map(word => ({ CE: 'CE', CALL: 'CE', PE: 'PE', PUT: 'PE', FUT: 'FUT', FUTURE: 'FUT' })[word]).find(Boolean) ?? (/FUT(?:IDX|STK|CUR)/.test(clean) ? 'FUT' : undefined);
    day ??= real((Number(parts[3]) % 100) + 2000, MONTHS.indexOf(parts[2]) + 1, Number(parts[1])); if (!day || !type) return null; month = Math.floor(day / 100); under = words[0]; strike = type === 'FUT' ? null : Number(words.find(word => /^\d+(?:\.\d+)?$/.test(word)));
  } else return null;
  if (!/^[A-Z][A-Z0-9&-]*$/.test(under ?? '') || (type !== 'FUT' && !(strike > 0)) || month < 200001) return null;
  if (day && Math.abs(Math.floor(day / 100) - month) > 1) day = null;
  return { under, type, strike, month, expiry: day ?? null, currency: CURRENCY.test(under), cash: Object.hasOwn(CASH_SETTLED, under) || CURRENCY.test(under) };
}
export const contractName = ({ under, type, strike, expiry, month }) => { const day = String(expiry ?? month), when = `${expiry ? Number(day.slice(6)) + ' ' : ''}${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(day.slice(4, 6)) - 1]} ${day.slice(0, 4)}`; return `${under} ${type === 'FUT' ? 'future' : `${strike} ${type === 'CE' ? 'call' : 'put'}`}, ${when}`; };
/** What one unit is worth at the end, when the thing underneath closed at `close`. */
export const worthAtEnd = ({ type, strike }, close) => (type === 'FUT' ? close : Math.max(0, type === 'CE' ? close - strike : strike - close));
/** NSE's currency contracts are for 1,000 units, yen for 100,000. Brokers count them in lots, so a quantity that is no multiple is one. */
export const unitsOf = ({ under, currency }, qty) => { if (!currency) return qty; const lot = under.startsWith('JPY') ? 100_000 : 1_000; return qty % lot === 0 ? qty : qty * lot; };

/**
 * Rows become open positions and closed results, first in, first out. After its last day a contract is closed at what it
 * was worth then: `endOf(contract, symbol)` gives that, or null when nobody knows it. Those stay in `waiting`.
 */
export function replayContracts(rows, { today, endOf = () => null }) {
  const book = new Map(), results = [];
  // A monthly name says no day. Another row of the same contract may.
  const dates = new Map(); for (const row of rows) { const found = readContract(row.symbol, row.expiry); if (found?.expiry) dates.set(row.symbol, found.expiry); }
  for (const row of [...rows].sort((a, b) => a.day - b.day || a.seq - b.seq || a.id - b.id)) {
    const contract = readContract(row.symbol, dates.get(row.symbol) ?? null); if (!contract) continue; const id = [row.account, contract.under, contract.type, contract.strike ?? '', contract.expiry ?? contract.month].join('|');
    if (!book.has(id)) book.set(id, { id, account: row.account, symbol: row.symbol, contract, name: contractName(contract), qty: 0, lots: [], gross: 0, charges: 0, unknown: false, first: row.day, last: row.day, trades: 0 });
    const item = book.get(id), sign = row.side === 'sell' ? -1 : 1; let left = row.qty, gross = 0; item.last = row.day; item.trades += 1;
    while (left > TINY && item.lots.length && Math.sign(item.lots[0].qty) !== sign) { const lot = item.lots[0], units = Math.min(left, Math.abs(lot.qty)); gross += units * (row.price - lot.price) * -sign; lot.qty += sign * units; left -= units; if (Math.abs(lot.qty) < TINY) item.lots.shift(); }
    if (left > TINY) item.lots.push({ qty: sign * left, price: row.price, day: row.day }); item.qty = item.lots.reduce((sum, lot) => sum + lot.qty, 0); item.gross += gross; item.charges += row.charges ?? 0; if (row.charges === null || row.charges === undefined) item.unknown = true;
    results.push({ account: row.account, day: row.day, gross, charges: row.charges ?? 0 });
  }
  const open = [], closed = [], waiting = [];
  for (const item of book.values()) {
    const { contract } = item, over = contract.expiry ? contract.expiry < today : lastDay(contract.month) < today; item.paid = item.lots.reduce((sum, lot) => sum + lot.qty * lot.price, 0); item.average = item.qty ? item.paid / item.qty : null;
    if (item.qty && over) {
      const end = endOf(contract, item.symbol); if (end === null || end === undefined) { waiting.push(item); continue; }
      const gross = item.lots.reduce((sum, lot) => sum + lot.qty * (end - lot.price), 0), day = contract.expiry ?? lastDay(contract.month); item.gross += gross; results.push({ account: item.account, day, gross, charges: 0 }); Object.assign(item, { ended: end, held: item.qty, qty: 0, last: day });
    }
    (item.qty ? open : closed).push(item);
  }
  return { open: open.sort((a, b) => (a.contract.expiry ?? a.contract.month * 100 + 31) - (b.contract.expiry ?? b.contract.month * 100 + 31) || a.name.localeCompare(b.name)), closed: closed.sort((a, b) => b.last - a.last), waiting, results };
}
/** India's tax year starts in April. */
export const yearOf = day => { const year = Math.floor(day / 10_000) - (Math.floor(day / 100) % 100 < 4 ? 1 : 0); return `${year}-${String(year + 1).slice(2)}`; };
/** Results by month, the newest first. `costs` are the charges someone typed for a whole month, such as those on the broker's report. */
export function byMonth(results, costs = {}) {
  const months = new Map(), at = month => { if (!months.has(month)) months.set(month, { month, year: yearOf(month * 100 + 1), gross: 0, charges: 0 }); return months.get(month); };
  for (const row of results) { const own = at(Math.floor(row.day / 100)); own.gross += row.gross; own.charges += row.charges; } for (const [month, amount] of Object.entries(costs)) if (months.has(Number(month)) && amount >= 0) at(Number(month)).charges = amount;
  return [...months.values()].map(row => ({ ...row, net: row.gross - row.charges })).sort((a, b) => b.month - a.month);
}
