/**
 * The book as a list to which rows are only ever added. A change is a new row that names the one it replaces, and a
 * row can be removed the same way. Phone and PC can add rows at the same time, in any order: whoever reads all rows
 * gets the same book. Of two changes to one row the later one counts.
 *
 * A log row is { id, made, by, act, kind, name, qty, price, charges, day, bought, account, note, proof, replaces, code, terms, order }.
 * `act` is a kind of the ledger, or: remove, about (how something is grouped, and what it is worth), leave (an inbox row that is not wanted).
 */
import { validDay } from '../rank/facts.js';
import { KINDS } from './../book/ledger.js';

const FIELDS = ['act', 'kind', 'name', 'qty', 'price', 'charges', 'day', 'bought', 'account', 'note', 'proof', 'code', 'terms', 'order'];
const later = (a, b) => (a.made === b.made ? a.id > b.id : a.made > b.made);
export const rootOf = row => row.replaces || row.id;
const inboxOf = row => (row.proof?.startsWith('Inbox ') ? row.proof.slice(6).split(/[ ,]/)[0] : null);
/** Two devices without a connection can take the same inbox row into the book. The first one counts, the others don't. */
export function doubles(rows) {
  const first = new Map(), out = new Set();
  for (const row of rows.filter(each => !each.replaces && each.act !== 'leave' && inboxOf(each)).sort((a, b) => (later(a, b) ? 1 : -1))) { const id = inboxOf(row); if (!first.has(id)) first.set(id, row.id); else if (first.get(id) !== row.id) out.add(row.id); }
  return out;
}
/** The last word on every row: Map from the first id to the row that counts now. */
export function lastWords(rows) {
  const last = new Map(), conflicts = conflictingIds(rows);
  for (const row of rows) { if (conflicts.has(row.id)) continue; const root = rootOf(row), held = last.get(root); if (!held || later(row, held)) last.set(root, row); }
  return last;
}
export function conflictingIds(rows) {
  const seen = new Map(), bad = new Set();
  for (const row of rows) {
    const key = JSON.stringify([row.made, row.replaces || '', sayingOf(row)]);
    if (seen.has(row.id) && seen.get(row.id) !== key) bad.add(row.id);
    seen.set(row.id, key);
  }
  return bad;
}
const number = value => (value === null || value === undefined || (typeof value === 'string' && !value.trim()) ? null : Number(value));
const dayText = day => String(day).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'), dayNumber = text => Number(String(text).slice(0, 10).replaceAll('-', ''));
/** What a row says, without its number and its time. Two rows that say the same are equal here. */
export const sayingOf = row => JSON.stringify(FIELDS.map(field => { const value = row[field]; return value === null || value === undefined ? '' : typeof value === 'number' ? Number(value.toPrecision(12)) : value; }));

/** Account, folio and tax numbers stay on the device that read them. */
export const withoutNumbers = text => String(text ?? '').replace(/\bfolio\s*(?:no\.?)?\s*[:.]?\s*[\d/ ]{4,}/gi, '').replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '').replace(/\b\d{9,}\b/g, '').replace(/^[\s,;.]+|[\s,;]+$/g, '').replace(/\s+/g, ' ');
/** A row of the trade book, as it goes into the log. */
export const fromTrade = trade => ({ act: trade.kind, kind: trade.asset ?? '', name: trade.name ?? '', qty: trade.qty ?? '', price: trade.price ?? '', charges: trade.charges ?? '', day: dayText(trade.day), bought: trade.bought ?? '', account: withoutNumbers(trade.account) || 'Main', note: withoutNumbers(trade.note), proof: trade.proof ?? '', code: trade.key, terms: trade.terms ? JSON.stringify(trade.terms) : '', order: trade.seq ?? 0 });
/** And back. Null for a row that isn't a trade, or that someone wrote so that it can't be read. */
export function toTrade(row, id = rootOf(row)) {
  if (!Object.hasOwn(KINDS, row.act)) return null;
  const qty = number(row.qty), price = number(row.price), charges = number(row.charges), day = dayNumber(row.day); let terms = null;
  try { terms = row.terms ? JSON.parse(row.terms) : null; } catch { return null; }
  // Bonus shares and gifts are bought for 0, as the book allows. A price that is missing is something else, and so is an instalment of 0.
  if (!validDay(row.day) || !Number.isFinite(qty) || (['buy', 'sell'].includes(row.act) && !(price !== null && price >= 0)) || (row.act === 'sip' && !(price > 0))) return null;
  if (!(day >= 19_000_101 && day < 21_000_101) || !(qty > 0) || ![price, charges].every(value => value === null || (Number.isFinite(value) && value >= 0)) || !/^[A-Z_]+\|./.test(row.code)) return null;
  return { uid: id, account: String(row.account || 'Main').slice(0, 40), day, kind: row.act, asset: String(row.kind || 'other'), key: String(row.code), name: String(row.name || row.code), qty, price, charges, note: String(row.note ?? ''), bought: String(row.bought ?? ''), terms, seq: number(row.order) ?? 0, proof: String(row.proof ?? '') };
}
/** What someone set about a holding: its group, how it is taxed, and what it is worth when no source knows. One row a holding counts. */
export const aboutRoot = code => 'about ' + code;
export const fromAbout = ({ key, price, day, mix, tax, currency }) => ({ act: 'about', kind: '', name: key.split('|').at(-1), qty: '', price: price ?? '', charges: '', day: day ? dayText(day) : '', bought: '', account: '', note: '', proof: '', code: key, terms: JSON.stringify({ ...(mix ? { mix } : {}), ...(tax ? { tax } : {}), ...(currency ? { currency } : {}) }), order: 0 });
export function toAbout(row) {
  if (row.act !== 'about' || !/^[A-Z_]+\|./.test(row.code)) return null;
  let terms = {}; try { terms = JSON.parse(row.terms || '{}'); } catch { return null; }
  const price = number(row.price), day = row.day ? dayNumber(row.day) : null; return { key: row.code, ...(price > 0 && day ? { price, day } : {}), ...Object.fromEntries(['mix', 'tax', 'currency'].filter(name => typeof terms[name] === 'string').map(name => [name, terms[name].slice(0, 30)])) };
}
/** A new row for the log. Its time is always after the row it replaces, also when a clock is behind. */
export function newRow(saying, { id, by, now, before = null }) {
  const time = new Date(now).toISOString(), last = before?.made ?? ''; return { id, made: last >= time ? new Date(Date.parse(last) + 1).toISOString() : time, by, replaces: '', ...saying };
}
/** Trades of the whole log, in the order of the ledger. */
export const tradesOf = (rows, without = doubles(rows)) => [...lastWords(rows)].filter(([root]) => !without.has(root)).map(([root, row]) => toTrade(row, root)).filter(Boolean).sort((a, b) => a.day - b.day || a.seq - b.seq || (a.uid < b.uid ? -1 : 1));

/** Inbox rows that nobody has decided about yet: neither taken into the book nor left out. */
export function waitingIn(inbox, rows) {
  const done = new Set(rows.map(inboxOf).filter(Boolean));
  return inbox.filter(row => row.id && !done.has(String(row.id)) && !/^(?:added|left out)/i.test(String(row.state)));
}
