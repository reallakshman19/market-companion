/** Puts a list of what you own into the book: finds what each name means, says what is missing, and keeps the clear rows. */
import { addsMoney, cleanTerms, TERM_KINDS } from '../../shared/book/terms.js';
import { middleOf, rangeOf, sayWhen } from '../../shared/book/when.js';
import { OWN_WORTH, readOwnRow, TERM_WORDS } from '../../shared/book/ownList.js';
import { CURRENCIES } from '../../web/data/rates.js';
import { COINS } from '../../web/data/crypto.js';
import { replay } from '../../shared/book/ledger.js';
import { dayNumber, dayText } from './clock.mjs';

const TINY = 1e-6, units = value => Number(value.toFixed(4)).toLocaleString('en-IN', { maximumFractionDigits: 4 });
const simple = text => String(text ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(?:the|limited|ltd|india|company|co|corporation|corp|plc|inc)\b/g, ' ').replace(/\s+/g, ' ').trim();
/** How many letters differ, up to `most`. */
export function apart(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let row = 1; row <= a.length; row += 1) {
    const now = [row]; let least = row;
    for (let at = 1; at <= b.length; at += 1) { now[at] = Math.min(before[at] + 1, now[at - 1] + 1, before[at - 1] + (a[row - 1] === b[at - 1] ? 0 : 1)); least = Math.min(least, now[at]); }
    if (least > most) return most + 1; before = now;
  }
  return before[b.length];
}

export function createOwnList({ store, clock, symbols, fundBook, history, find, describe, check, keepBatch, rows: bookRows, docId }) {
  const option = row => ({ key: row.key, name: row.key.startsWith('FUND|') ? row.name : `${row.symbol}, ${row.name}` });
  /** The same paper on NSE and BSE is one, and NSE goes first. */
  const onePaper = rows => { const by = new Map(); for (const row of rows) { const isin = row.key.split('|')[1], had = by.get(isin); if (!had || (!had.key.startsWith('NSE') && row.key.startsWith('NSE'))) by.set(isin, row); } return [...by.values()]; };
  /** Lists write Limited or Ltd as they like. When the full name finds nothing, it is looked for without that. */
  const lookFor = (...names) => { for (const name of names) { const found = onePaper(symbols.search(name, 12).filter(row => /_EQ\|/.test(row.key))); if (found.length) return found; } return []; };
  /** One sure meaning, or a few to choose from. */
  function mean({ name, isin, kind }) {
    if (isin) { const key = find({ isin }); if (key) return { key }; }
    const wantsFund = kind === 'fund', wantsShare = ['share', 'etf', 'gold bond'].includes(kind);
    if (!wantsFund) { const key = find({ symbol: name.includes(' ') ? name.replace(/ /g, '') : name }); if (key && (!name.includes(' ') || simple(symbols.get(key)?.name) === simple(name))) return { key }; }
    else { const key = find({ symbol: name }); if (key?.startsWith('FUND|')) return { key }; }
    const wanted = simple(name), papers = wantsFund ? [] : lookFor(name, wanted), exact = papers.filter(row => simple(row.name) === wanted);
    if (exact.length === 1) return { key: exact[0].key };
    const funds = wantsShare ? [] : fundBook.search(name, 6); if (funds.length === 1 && wantsFund) return { key: funds[0].key };
    let near = [...papers.slice(0, 6), ...funds];
    // A typing mistake: the nearest names, among shares only.
    if (!near.length && !wantsFund && wanted.length > 3) {
      const most = wanted.length > 7 ? 2 : 1, first = wanted.replaceAll(' ', '');
      near = onePaper(symbols.shares().map(row => [Math.min(apart(first, row.symbol.toLowerCase(), most), apart(wanted, simple(row.name).slice(0, wanted.length + 3), most), apart(wanted, simple(row.name).split(' ')[0], most)), row]).filter(([off]) => off <= most).sort((a, b) => a[0] - b[0] || a[1].symbol.length - b[1].symbol.length).map(([, row]) => row)).slice(0, 6);
    }
    return { options: near.slice(0, 8).map(option) };
  }
  /** What a foreign amount was in rupees on a day. Null when no source knows. */
  async function inRupees(value, currency, day) {
    if (value === null || !currency || currency === 'INR') return value;
    const past = await history.days(`FX|${currency}/INR`).catch(() => []), rate = past.filter(row => row.day <= day).at(-1);
    return rate && past[0].day <= day ? value * rate.c : null;
  }

  async function readRow(row, asOf) {
    const said = readOwnRow(row, asOf); if (said.why) return { state: 'bad', text: said.why };
    let { kind } = said, key = null; const docs = [], account = said.account || 'Main';
    // Kept by name only: it has no market price, so it goes the way of a flat or a policy.
    if (String(row.key ?? '').startsWith('OWN|')) kind = Object.hasOwn(OWN_WORTH, kind) ? kind : 'other';
    else if (row.key) key = find({ key: row.key });
    else if (!kind || ['share', 'etf', 'fund', 'gold bond'].includes(kind)) {
      const found = mean(said); key = found.key ?? null;
      if (!key && !kind && said.hint) kind = said.hint;
      if (!key && (!kind || ['share', 'etf', 'fund', 'gold bond'].includes(kind))) return { state: 'ask', text: found.options.length ? 'which one?' : kind ? 'no source knows this name' : 'what is it? Fill in the kind', options: found.options, byName: true };
    }
    let { qty, terms } = said, currency = said.currency ?? 'INR'; const notes = [];
    if (!key && ['gold', 'silver'].includes(kind)) { key = kind === 'gold' ? 'GOLD|' + (said.karat ?? '24') : 'SILVER|999'; if (kind === 'gold' && !said.saidKarat) notes.push('counted as 24K'); }
    else if (!key && kind === 'coin') { const code = Object.keys(COINS).find(each => each === said.name.toUpperCase() || COINS[each].toLowerCase() === said.name.toLowerCase()); if (!code) return { state: 'bad', text: `is not one of the coins with a price: ${Object.keys(COINS).join(', ')}` }; key = 'COIN|' + code; }
    else if (!key && kind === 'cash') {
      const code = said.currency ?? Object.keys(CURRENCIES).find(each => new RegExp(`\\b${each}\\b`, 'i').test(`${row.what} ${row.kind}`)) ?? 'INR';
      if (code === 'INR') { kind = 'savings'; terms = { kind, rate: 0 }; } else if (!Object.hasOwn(CURRENCIES, code)) return { state: 'bad', text: `no source has a rate for ${code}` }; else { key = 'CASH|' + code; if (said.paid === null || !row.paid) currency = 'INR'; }
    }
    if (!key && TERM_WORDS.has(kind)) {
      if (currency !== 'INR') return { state: 'bad', text: 'needs its amount in rupees' };
      terms = cleanTerms(terms); key = (TERM_KINDS[kind].owed ? 'LOAN|' : 'DUE|') + (TERM_KINDS[kind].owed ? '' : kind + '|') + said.name;
      if (!terms.rate && !TERM_KINDS[kind].owed && kind !== 'savings') notes.push('no rate, so it stays the same');
      if (TERM_KINDS[kind].owed && !terms.monthly) notes.push('no monthly payment, so it stays the same');
    } else terms = null;
    if (!key && Object.hasOwn(OWN_WORTH, kind)) {
      key = 'OWN|' + said.name;
      const code = said.worth?.currency ?? said.currency, more = said.worth ? { price: said.worth.value / qty, day: asOf, ...(code && code !== 'INR' ? { currency: code } : {}) } : {};
      if (more.currency && !Object.hasOwn(CURRENCIES, more.currency)) return { state: 'bad', text: `no source has a rate for ${more.currency}` };
      docs.push({ key, ...OWN_WORTH[kind], ...more }); if (!said.worth && !store.doc('holding', docId(key))?.price) notes.push('no value yet');
    }
    if (!key) return { state: 'bad', text: 'could not be understood' };
    const range = rangeOf(said.bought), balance = terms && TERM_KINDS[terms.kind].balance;
    // Money put into a deposit is what it cost. What is in an account now is not.
    let paid = said.paid ?? (terms && !balance && !TERM_KINDS[terms.kind].owed ? qty : null);
    if (terms && TERM_KINDS[terms.kind].owed) paid = null;
    if (terms && addsMoney(terms)) paid = null;
    if (paid !== null && currency !== 'INR') { paid = await inRupees(paid, currency, range.from ? middleOf(range, asOf) : asOf); if (paid === null) notes.push(`no ${currency} rate for that day`); }
    let clean; try { clean = check({ kind: 'hold', key, name: said.name, account, day: asOf, qty, price: paid === null ? null : paid / qty, charges: 0, bought: said.bought, terms, note: said.note }); } catch (error) { return { state: 'bad', text: error.message.toLowerCase() }; }
    if (terms?.end) notes.push(`ends ${sayWhen(terms.end)}`);
    else if (!(terms && TERM_KINDS[terms.kind].owed)) { if (paid === null) { if (!terms) notes.push('gain unknown'); } else if (range.level !== 'day') notes.push({ none: 'date unknown', year: 'only the year', month: 'only the month' }[range.level]); }
    return { state: 'ok', text: ['OK', ...notes].join(', '), clean, docs, name: describe(key, said.name).name };
  }

  async function read(list, asOfText) {
    const today = dayNumber(clock.today()), asOf = dayNumber(String(asOfText || clock.today())); if (!(asOf >= 19_900_101) || asOf > today) throw Object.assign(new Error('Choose the day of this list, today or earlier'), { status: 400 });
    if (!Array.isArray(list) || list.length > 2_000) throw Object.assign(new Error('A list can have 2,000 rows'), { status: 400 });
    const out = []; for (const row of list) out.push(await readRow(row ?? {}, asOf));
    // What the book already has on that day, account by account.
    const held = new Map(replay(bookRows().filter(row => row.day <= asOf)).holdings.map(item => [item.account + '\n' + item.key, item.qty])), groups = new Map();
    for (const row of out) if (row.state === 'ok') { const id = row.clean.account + '\n' + row.clean.key; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(row); }
    for (const [id, group] of groups) {
      const have = held.get(id) ?? 0, wanted = group.reduce((all, row) => all + row.clean.qty, 0); if (have <= TINY) continue;
      if (Math.abs(have - wanted) <= Math.max(TINY, wanted * 1e-6)) for (const row of group) Object.assign(row, { state: 'here', text: 'already in your book' });
      else if (have > wanted) for (const row of group) Object.assign(row, { state: 'bad', text: `your trades give ${units(have)} on that day, more than this list` });
      else for (const row of group) row.text += `, adds ${units(wanted - have)} to the ${units(have)} in your book`;
    }
    return { asOf, rows: out };
  }
  return {
    mean,
    async look(list, asOf) { const seen = await read(list, asOf); return { asOf: dayText(seen.asOf), rows: seen.rows.map(({ clean, docs: _, ...row }) => ({ ...row, key: clean?.key ?? null })), ready: seen.rows.filter(row => row.state === 'ok').length }; },
    async take(list, asOf, name) {
      const seen = await read(list, asOf), good = seen.rows.filter(row => row.state === 'ok'); if (!good.length) throw Object.assign(new Error('No row is ready yet'), { status: 400 });
      const result = keepBatch(name || `What I own, ${sayWhen(dayText(seen.asOf))}`, good.map(row => row.clean), () => {
        const made = []; for (const doc of good.flatMap(row => row.docs)) { const id = docId(doc.key), old = store.doc('holding', id); if (old && doc.price === undefined) continue; store.putDoc('holding', id, { ...doc, ...old, ...(doc.price === undefined ? {} : { price: doc.price, day: doc.day, currency: doc.currency }) }); if (!old) made.push(['holding', id]); }
        return made;
      });
      return { ...result, taken: seen.rows.map(row => row.state === 'ok') };
    },
  };
}
