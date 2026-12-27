/** What a row of the Inbox means, before anyone looks up which share or fund it is. The same on phone and PC. */
import { validDay } from '../rank/facts.js';
import { KINDS } from '../book/ledger.js';

const WORDS = { purchase: 'buy', bought: 'buy', purchased: 'buy', sold: 'sell', sale: 'sell', redeem: 'sell', redemption: 'sell', held: 'hold', holding: 'hold', own: 'hold' }, MONEY = ['deposit', 'withdraw', 'charge'];
export const amountOf = value => (typeof value === 'number' ? value : /^\s*-?[\d,]*\.?\d+\s*$/.test(String(value)) ? Number(String(value).replaceAll(',', '')) : null);
/** `bad` says in words what is missing. Nothing is guessed. */
export function readInboxRow(row, change = {}) {
  const said = { ...row, ...change }, word = String(said.act ?? '').toLowerCase().trim(), act = WORDS[word] ?? word, money = MONEY.includes(act), day = String(said.day ?? '').trim().slice(0, 10), currency = String(said.currency || 'INR').toUpperCase().trim();
  const [qty, price] = money ? [1, amountOf(said.price === '' ? said.qty : said.price)] : [amountOf(said.qty), amountOf(said.price)], charges = said.charges === '' || said.charges === undefined || said.charges === null ? '' : amountOf(said.charges);
  const bad = !Object.hasOwn(KINDS, act) ? `says "${word || 'nothing'}" as its action` : currency !== 'INR' ? `has its price in ${currency}. Enter it in rupees` : !money && !said.name && !said.isin ? 'has no name' : !(qty > 0) ? 'has no quantity' : act !== 'hold' && act !== 'split' && act !== 'bonus' && !(price > 0) ? 'has no price' : !validDay(day) ? 'has no full date' : charges === null ? 'has charges that are not a number' : null;
  return { ...said, act, money, day, qty: qty ?? said.qty, price: price ?? '', charges: charges ?? '', bad };
}
const near = value => Number(Number(value ?? 0).toPrecision(8)), alike = kind => (kind === 'sip' ? 'buy' : kind);
/** The same day, thing, quantity and price: most likely the same trade from another place. */
export const twinOf = (trades, trade) => trades.find(each => (each.account || 'Main') === (trade.account || 'Main') && each.day === trade.day && each.key === trade.key && alike(each.kind) === alike(trade.kind) && near(each.qty) === near(trade.qty) && near(each.price) === near(trade.price)) ?? null;
