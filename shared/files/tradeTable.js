/** Reads a table of trades, as a CSV file of any broker holds it. It runs on the phone and on the PC. */
import { readContract } from '../book/contracts.js';
import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
const plain = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** What a column can hold, with the headings brokers use for it. The most exact ones come first. */
export const COLUMNS = Object.freeze({
  day: ['trade date', 'transaction date', 'date', 'order date', 'execution date', 'execution date and time', 'order execution time', 'nav date', 'day'],
  kind: ['kind', 'trade type', 'transaction type', 'buy sell', 'side', 'type', 'action', 'transaction', 'description'],
  key: ['key'], isin: ['isin', 'isin code', 'isin no'], code: ['scheme code', 'scrip code', 'security code', 'amfi code'],
  symbol: ['symbol', 'trading symbol', 'tradingsymbol', 'scrip', 'stock symbol', 'scheme name', 'scheme', 'scrip name', 'stock name', 'fund name', 'fund', 'company', 'security', 'security name', 'instrument', 'name'],
  qty: ['quantity', 'qty', 'units', 'shares', 'traded qty', 'quantity traded', 'filled quantity', 'no of shares', 'number'],
  price: ['price', 'trade price', 'trade price wght avg price', 'average price', 'avg price', 'avg trade price', 'nav', 'rate', 'price per unit', 'market rate'],
  reported: ['signed net', 'signed settlement', 'signed cash'], amount: ['amount', 'value', 'trade value', 'net amount', 'transaction amount', 'net total'], charges: ['charges', 'fee', 'fees', 'total charges', 'brokerage', 'stamp duty'],
  expiry: ['expiry date', 'expiry', 'contract expiry'], trade: ['trade id', 'trade no', 'trade number'],
  exchange: ['exchange', 'exch'], segment: ['segment', 'instrument type'], bought: ['bought'], account: ['account', 'portfolio'], note: ['note', 'notes', 'remarks'],
});
const NEEDED = ['day', 'kind', 'qty'];
/** A list of holdings has names and quantities, but no buy or sell. */
const OWN = 'That is a list of what you own, not of trades. Open it under Portfolio > Add what I own';

export function readCsv(text) {
  const separator = [',', ';', '\t'].map(mark => [text.slice(0, 4_000).split(mark).length, mark]).sort((a, b) => b[0] - a[0])[0][1];
  let table; try { table = parseCatalogueCsv(separator === ',' ? text : text.split('\n').map(line => line.split(separator).map(cell => (cell.includes(',') && !cell.startsWith('"') ? `"${cell}"` : cell)).join(',')).join('\n')); } catch { refuse('A quote in that file is never closed, so its columns can\'t be read'); }
  table = table.filter(row => !row[0]?.startsWith('#'));
  // Brokers put a few lines about you above the real headings.
  const known = new Set(Object.values(COLUMNS).flat()), at = table.slice(0, 40).findIndex(row => row.filter(cell => known.has(plain(cell))).length >= 3);
  if (at < 0) refuse('No line with headings such as Date, Symbol, Quantity and Price was found');
  if (guess(table[at]).kind === undefined && guess(table[at]).qty !== undefined && guess(table[at]).day === undefined) refuse(OWN);
  const headers = table[at].map(cell => String(cell).trim()), rows = table.slice(at + 1).filter(row => row.length >= Math.min(headers.length, 3));
  if (!rows.length) refuse('That file has headings but no rows');
  return { headers, table: rows, map: guess(headers), order: dateOrder(rows, guess(headers).day) };
}
/** Which column holds what: { day: 2, kind: 6, … }. */
function guess(headers) {
  const names = headers.map(plain), map = {}, taken = new Set();
  for (const [field, words] of Object.entries(COLUMNS)) { const at = words.map(word => names.indexOf(word)).find(index => index >= 0 && !taken.has(index)); if (at !== undefined) { map[field] = at; taken.add(at); } }
  return map;
}
/** 03/04/2026 can be April or March. A day above 12 anywhere in the file settles it. */
function dateOrder(rows, at) {
  for (const row of rows) { const parts = /^\s*(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/.exec(row[at] ?? ''); if (parts && Number(parts[1]) > 12) return 'DMY'; if (parts && Number(parts[2]) > 12) return 'MDY'; }
  return 'DMY';
}
export function readDay(text, order = 'DMY') {
  const clean = String(text ?? '').trim(); let parts = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(clean), year, month, day;
  if (parts) [, year, month, day] = parts.map(Number);
  else if ((parts = /^(\d{1,2})[-/. ]([a-z]{3})[a-z]*[-/. ,]+(\d{2,4})/i.exec(clean))) { day = Number(parts[1]); month = MONTHS.indexOf(parts[2].toLowerCase()) + 1; year = Number(parts[3]); }
  else if ((parts = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/.exec(clean))) { [day, month] = order === 'MDY' ? [Number(parts[2]), Number(parts[1])] : [Number(parts[1]), Number(parts[2])]; year = Number(parts[3]); }
  else if (/^\d{8}$/.test(clean)) { year = Number(clean.slice(0, 4)); month = Number(clean.slice(4, 6)); day = Number(clean.slice(6)); }
  else return null;
  if (year < 100) year += 2000;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day && year >= 1990 && year < 2100 ? year * 10_000 + month * 100 + day : null;
}
export function readNumber(text) {
  const clean = String(text ?? '').replace(/₹|rs\.?|inr|[,\s]/gi, ''), inside = /^\((.+)\)$/.exec(clean), value = Number(inside ? '-' + inside[1] : clean);
  return clean && Number.isFinite(value) ? value : null;
}
export function readKind(text) {
  const word = plain(text);
  if (/reinvest/.test(word)) return 'buy';
  if (/\b(sip|systematic investment|instal\w*)\b/.test(word)) return 'sip';
  if (/^(s|sell|sold|sale)\b|redempt|redeem|switch out|systematic withdrawal|\bswp\b/.test(word)) return 'sell';
  if (/dividend|idcw|payout/.test(word)) return 'dividend';
  if (/^(b|buy|bought|purchase|additional|allot\w*)\b|purchase|switch in|\bnfo\b|\bipo\b/.test(word)) return 'buy';
  if (/^(?:held|hold)$/.test(word)) return 'hold';
  if (/bonus/.test(word)) return 'bonus'; if (/split|sub division/.test(word)) return 'split';
  if (/money in|deposit|payin|pay in|funds added/.test(word)) return 'deposit'; if (/money out|withdraw/.test(word)) return 'withdraw';
  return /charge|fee|brokerage|tax/.test(word) ? 'charge' : null;
}
/** CSV rows with the chosen columns: { row, said, … } or { row, why } when a line can't be used. */
export function csvRows({ headers, table }, { map, order = 'DMY', account = 'Main', charges = 'unknown' }) {
  for (const field of NEEDED) if (!Number.isInteger(map[field]) || !headers[map[field]]) refuse('Choose the columns for the date, buy or sell, and quantity');
  if (!['price', 'amount'].some(field => Number.isInteger(map[field]))) refuse('Choose the column with the price or the amount');
  if (!['key', 'isin', 'code', 'symbol'].some(field => Number.isInteger(map[field]))) refuse('Choose the column with the symbol, fund name or ISIN');
  return table.map((cells, index) => {
    const get = field => (Number.isInteger(map[field]) ? String(cells[map[field]] ?? '').trim() : ''), row = index + 1;
    const day = readDay(get('day'), order), kind = readKind(get('kind')), number = readNumber(get('qty')), segment = plain(get('segment'));
    if (!day && !kind && number === null) return { row, why: 'not a trade', quiet: true };
    const derived = /^(fo|f o|nfo|bfo|cds|bcd|mcx|com|commodity|currency|derivative.*|fut\w*|opt\w*|future.*|option.*)$/.test(segment) || /^(nfo|bfo|cds|bcd|mcx)$/.test(plain(get('exchange'))), contract = readContract(get('symbol'), readDay(get('expiry'), order));
    // A contract is no holding. It comes back beside the trades, and the reader decides where it goes.
    if (derived || (contract && !get('isin'))) return { row, why: contract ? 'a future or an option' : 'commodity contracts and unknown names of contracts are left out', ...(contract && day && ['buy', 'sell'].includes(kind) && number ? { contract: { row, account: get('account').slice(0, 40) || account, day, side: kind === 'sell' || number < 0 ? 'sell' : 'buy', symbol: get('symbol').toUpperCase(), expiry: readDay(get('expiry'), order), qty: Math.abs(number), price: Math.abs(readNumber(get('price')) ?? (readNumber(get('amount')) ?? NaN) / number), charges: readNumber(get('charges')), trade: get('trade') } } : {}) };
    if (!day) return { row, why: `can't read the date "${get('day').slice(0, 30)}"` };
    if (!kind) return { row, why: `can't tell what "${get('kind').slice(0, 30)}" is` };
    const amount = readNumber(get('amount')), money = ['charge', 'deposit', 'withdraw'].includes(kind), qty = money ? 1 : Math.abs(number ?? 0) || (kind === 'dividend' ? 1 : 0), price = readNumber(get('price')) ?? (amount !== null && qty ? Math.abs(amount) / qty : null);
    if (!qty) return { row, why: 'has no quantity' };
    if (price === null && !['split', 'bonus', 'hold'].includes(kind)) return { row, why: 'has no price' };
    const fee = readNumber(get('charges'));
    return { row, reported: readNumber(get('reported')), ...(kind === 'hold' ? { bought: get('bought') } : {}), account: get('account').slice(0, 40) || account, day, kind: kind === 'buy' && number < 0 ? 'sell' : kind, qty, price: price === null ? null : Math.abs(price), charges: fee === null ? (charges === 'none' ? 0 : null) : Math.abs(fee), note: get('note').slice(0, 280), said: money ? null : { key: get('key'), isin: get('isin').toUpperCase(), code: get('code'), symbol: get('symbol'), exchange: get('exchange').toUpperCase() } };
  });
}
/** Many small fills of one order become one row at their average price. Returns and tax stay the same. */
export function joinFills(rows) {
  const out = [], open = new Map();
  for (const row of rows) {
    for (const side of ['buy', 'sell']) if (row.kind !== side) open.delete([row.account, row.day, side, row.key].join('\n'));
    if (!['buy', 'sell'].includes(row.kind)) { out.push(row); continue; }
    const id = [row.account, row.day, row.kind, row.key].join('\n'), held = open.get(id);
    if (!held || (held.charges == null) !== (row.charges == null)) { const copy = { ...row, fills: 1 }; open.set(id, copy); out.push(copy); continue; }
    const qty = held.qty + row.qty; held.price = (held.qty * held.price + row.qty * row.price) / qty; held.qty = qty; held.charges = held.charges === null || row.charges === null ? null : held.charges + row.charges; held.fills += 1;
  }
  return out;
}
