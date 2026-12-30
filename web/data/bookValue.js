/** What the book is worth today, from the prices this page can get, and from Market_Desk's last run for the rest. */
import { replay, together } from '../../shared/book/ledger.js';
import { KARATS } from '../../shared/book/metal.js';
import { addsMoney, worthOn } from '../../shared/book/terms.js';
import { amountOf } from '../../shared/vault/inbox.js';
import { metalIn } from './metals.js';
import { NSE_NAMES } from './nseNames.js';
import { CURRENCIES, latestRate } from './rates.js';

export const GROUPS = Object.freeze([['share', 'Shares'], ['fund', 'Funds'], ['gold', 'Gold and silver'], ['interest', 'Deposits'], ['cash', 'Cash'], ['coin', 'Coins'], ['other', 'Other']]);
const dayNumber = text => Number(text.replaceAll('-', '')), dayText = day => String(day).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
const groupOf = (kind, asset) => ({ GOLD: 'gold', SILVER: 'gold', FUND: 'fund', CASH: 'cash', COIN: 'coin', DUE: 'interest', LOAN: 'loan', SYMBOL: 'share' })[kind] ?? (/_EQ$/.test(kind) ? 'share' : asset === 'etf' ? 'share' : 'other');
/** What the page has to fetch to price these holdings. */
export function needsOf(trades) {
  const keys = [...new Set(trades.map(trade => trade.key))], any = pattern => keys.some(key => pattern.test(key));
  return [...keys.filter(key => /^FUND\|\d{3,8}$/.test(key)).map(key => 'fund:' + key.slice(5)), ...(any(/^GOLD/) ? ['metal:XAU'] : []), ...(any(/^SILVER/) ? ['metal:XAG'] : []), ...(any(/^(?:GOLD|SILVER|CASH|OWN)/) ? ['rates'] : [])];
}
export function valueBook({ trades, abouts, sheet, read, today }) {
  const day = dayNumber(today), result = replay(trades.map(trade => ({ ...trade, id: trade.uid }))), fromDesk = new Map(sheet.filter(row => Number(row.price) > 0).map(row => [row.code, row])), rates = read('rates'), names = new Map(sheet.map(row => [row.code, row.name]));
  const lotsWorth = lots => lots.reduce((all, lot) => all + (lot.terms ? worthOn(lot, day) : lot.qty), 0);
  function priceOf(item) {
    const [kind, code] = item.key.split('|'), typed = abouts.get(item.key), desk = fromDesk.get(item.key), own = (price, by, when = null) => (price > 0 && Number.isFinite(price) ? { price, by, when } : null);
    if (kind === 'DUE') return { price: lotsWorth(item.lots) / item.qty, by: 'interest', when: null };
    if (kind === 'CASH') return code === 'INR' ? { price: 1, by: '', when: null } : own(latestRate(rates, code, 'INR'), 'rate', rates?.dates.at(-1)) ?? (desk ? own(Number(desk.price), 'desk', desk.day) : null);
    const live = kind === 'FUND' ? (value => own(value?.nav, 'NAV', value?.date))(read('fund:' + code)) : kind === 'GOLD' ? own(metalIn(read('metal:XAU'), rates, 'INR', 1, KARATS[code]), 'gold') : kind === 'SILVER' ? own(metalIn(read('metal:XAG'), rates, 'INR', 1), 'silver') : null;
    if (live) return live; const hand = typed?.price > 0 ? own(typed.currency ? typed.price * (latestRate(rates, typed.currency, 'INR') ?? NaN) : typed.price, 'typed', dayText(typed.day)) : null;
    const far = desk ? own(Number(desk.price), 'desk', desk.day) : null; return hand && (!far || hand.when > String(far.when).slice(0, 10)) ? hand : far ?? hand;
  }
  const rows = together(result.holdings.filter(item => !item.key.startsWith('LOAN|'))).filter(item => item.qty > 0 || item.broken).map(item => {
    const [kind, code] = item.key.split('|'), known = item.lots.every(lot => lot.cost !== null && !addsMoney(lot.terms)), now = item.broken ? null : priceOf(item), value = now ? item.qty * now.price : null, paid = known ? item.cost : null;
    return { key: item.key, kind, group: groupOf(kind, item.asset), name: (kind === 'FUND' && read('fund:' + code)?.name) || (item.name && item.name !== item.key ? item.name : names.get(item.key)) || code, qty: item.qty, paid, value, gain: value !== null && paid > 0 ? value / paid - 1 : null, by: now?.by ?? null, when: now?.when ?? null, broken: item.broken, noCharges: item.noCharges, accounts: item.accounts };
  });
  const money = result.accounts.filter(item => item.funded).reduce((all, item) => all + item.cash, 0); if (Math.abs(money) > 0.005) rows.push({ key: 'ACCOUNT', kind: 'CASH', group: 'cash', name: 'Money at brokers', qty: money, paid: null, value: money, gain: null, by: '', when: null, accounts: [] });
  const loans = result.holdings.filter(item => item.key.startsWith('LOAN|') && item.qty > 0).map(item => ({ key: item.key, name: item.key.slice(5), owed: lotsWorth(item.lots) })), sum = (list, of) => list.reduce((all, each) => all + of(each), 0);
  const priced = rows.filter(row => row.value !== null), costed = priced.filter(row => row.paid > 0), own = sum(priced, row => row.value), owe = sum(loans, item => item.owed), paid = sum(costed, row => row.paid);
  const latest = sheet.map(row => String(row.day)).filter(text => /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(text)).sort().at(-1) ?? null;
  return {
    rows: rows.sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name)), loans, problems: result.problems, latest,
    groups: GROUPS.map(([id, name]) => ({ id, name, value: sum(priced.filter(row => row.group === id), row => row.value), count: rows.filter(row => row.group === id).length })).filter(group => group.count).sort((a, b) => b.value - a.value),
    total: { own, owe, net: own - owe, priced: priced.length, all: rows.length, gain: paid ? sum(costed, row => row.value) / paid - 1 : null },
  };
}

const simple = text => String(text ?? '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(?:limited|ltd|the|equity|shares?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** The holding or company that a name means here. Only an exact match counts, because nobody is asked. */
export function findNamed({ name, isin, kind }, { trades, sheet }) {
  const fund = /fund|mf/i.test(kind ?? ''), wanted = simple(name), known = [...sheet.map(row => ({ key: row.code, name: row.name, isin: row.isin })), ...trades.map(trade => ({ key: trade.key, name: trade.name }))].filter(row => /\|/.test(row.key) && !/^(?:LOAN|CASH)/.test(row.key));
  const mine = known.find(row => isin && row.isin === isin) ?? known.find(row => wanted && simple(row.name) === wanted && (!fund || row.key.startsWith('FUND'))); if (mine) return { key: mine.key, name: mine.name, asset: mine.key.startsWith('FUND') ? 'fund' : 'share' };
  if (fund || !wanted) return null; const company = NSE_NAMES.find(row => row.symbol === String(name).trim().toUpperCase() || simple(row.name) === wanted); if (company) return shareOf(company.symbol, { sheet, trades });
  // The PC knows every company by this number, so a paper that prints it says enough.
  return /^INE[0-9A-Z]{8}\d$/.test(isin ?? '') ? { key: 'NSE_EQ|' + isin, name: String(name).trim(), asset: 'share' } : null;
}
/** The PC knows a share by its number, this page by its symbol. When the sheet or an earlier trade has told the number, that is used. */
export const shareOf = (symbol, { sheet, trades }) => ({ key: sheet.find(row => row.name === symbol && /_EQ\|/.test(row.code))?.code ?? trades.findLast(trade => trade.name === symbol && /_EQ\|/.test(trade.key))?.key ?? 'SYMBOL|' + symbol, name: symbol, asset: 'share' });

/** A checked entry, or words for what is missing. */
import { validDay } from '../../shared/rank/facts.js';
export function readEntry({ act, what, qty, price, charges, day, account, bought = '' }, today) {
  const no = error => ({ error }), many = amountOf(qty), each = price === '' ? null : amountOf(price), extra = charges === '' ? null : amountOf(charges);
  if (!what?.key) return no('Choose what it is.'); if (!(many > 0) || many > 1e12) return no('Enter how much.'); if (act !== 'hold' && !(each > 0)) return no('Enter the price.'); if (each !== null && !(each >= 0 && each < 1e12)) return no('The price is not a number.'); if (Number.isNaN(extra) || extra < 0) return no('The charges are not a number.');
  if (!validDay(day)) return no('Enter the date.'); if (day > today) return no('The date is in the future.');
  return { trade: { kind: act, asset: what.asset, key: what.key, name: what.name, qty: many, price: each, charges: extra, day: dayNumber(day), account: String(account || 'Main').trim().slice(0, 40), bought, note: '', terms: null } };
}
export const cashOf = code => ({ key: 'CASH|' + code, name: `Cash, ${code}`, asset: 'cash' }), goldOf = karat => (karat === 'silver' ? { key: 'SILVER|999', name: 'Silver', asset: 'gold' } : { key: 'GOLD|' + karat, name: `Gold ${karat}K`, asset: 'gold' }), CURRENCY_NAMES = CURRENCIES;
