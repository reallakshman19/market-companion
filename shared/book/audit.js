import { readTable } from './windows.js';
import { paise } from './evidence.js';
import { validDay } from '../rank/facts.js';

const numeric = x => /^[+-]?\d+(?:\.\d+)?$/.test(x) && Number.isFinite(+x);
export function publicTrades(text) {
  const keys = ['Date', 'Symbol', 'Buy/Sell', 'Quantity Traded', 'Trade Price / Wght. Avg. Price'];
  return readTable(text, keys).map((r, i) => {
    const [day, symbol, side, qty, price] = keys.map(k => r[k]);
    const valid = symbol && day && ['BUY', 'SELL'].includes(side) && numeric(qty) && numeric(price) && +qty > 0 && +price > 0;
    const gross = valid ? paise(price, qty) * (side === 'BUY' ? -1 : 1) : null;
    const safe = Number.isSafeInteger(gross);
    return [i + 2, day, symbol, side, qty, price, safe ? (gross / 100).toFixed(2) : null, safe ? 'Gross only' : 'Review'];
  });
}

export function quarterChecks(text) {
  const rows = readTable(text, ['quarter', 'provider', 'filed', 'source']);
  const unique = new Set(rows.map(r => r.quarter));
  const ordered = rows.slice().sort((a, b) => a.quarter.localeCompare(b.quarter));
  const stamps = ordered.map(r => Date.parse(r.quarter));
  if (rows.length !== 4 || unique.size !== 4 || ordered.some((r, i) =>
    !validDay(r.quarter) || !/-(03-31|06-30|09-30|12-31)$/.test(r.quarter) ||
    (i && stamps[i] - stamps[i - 1] > 93 * 86400000))) throw Error('Choose four consecutive quarter ends.');
  let a = 0, b = 0, complete = true;
  const out = ordered.map(r => {
    const ok = [r.provider, r.filed].every(v => numeric(v) && /^[-+]?\d+(?:\.\d{1,2})?$/.test(v) && Number.isSafeInteger(paise(v))) && /^https?:\/\//.test(r.source);
    const x = paise(ok ? r.provider : 0), y = paise(ok ? r.filed : 0);
    if (!ok) complete = false;
    a += x; b += y;
    return [r.quarter, r.provider, r.filed, ok ? (y - x) / 100 : null, !ok ? 'Missing evidence' : x === y ? 'Agrees' : 'Review', r.source];
  });
  if (complete) out.push(['Four quarters', a / 100, b / 100, (b - a) / 100, out.some(r => r[4] === 'Review') ? 'Review' : 'Agrees', '']);
  return out;
}

export function decisionPairs(text, days) {
  const rows = readTable(text, ['symbol', 'before', 'after', 'from', 'to', 'receipt']);
  const counts = new Map();
  for (const r of rows) counts.set(r.receipt, (counts.get(r.receipt) || 0) + 1);
  return [7, 14].flatMap(n => {
    const available = new Set(days.slice(0, n).filter(d => !d.future).map(d => d.day));
    return rows.map(r => {
      const valid = r.symbol && r.receipt && counts.get(r.receipt) === 1 && r.from && r.to &&
        available.has(r.before) && available.has(r.after) && r.before < r.after;
      return [n, r.symbol, r.before, r.after, r.from, r.to, r.receipt, !valid ? 'Review' : r.from === r.to ? 'Unchanged' : 'Changed'];
    });
  });
}

export function dividendReferences(text, dividends) {
  const refs = readTable(text, ['symbol', 'record', 'amount', 'source']);
  return dividends.map(d => {
    const events = refs.filter(r => r.symbol === d.Symbol);
    const sameDay = events.filter(r => r.record === d['Record date']);
    const ref = sameDay.length === 1 ? sameDay[0] : events.length === 1 ? events[0] : null;
    const status = !ref ? (events.length ? 'Check multiple events' : 'No reference')
      : !validDay(ref.record) || !numeric(ref.amount) || !numeric(d['Dividend per share']) || !/^https?:\/\//.test(ref.source) ? 'Check reference'
        : !sameDay.length ? 'Different event' : +ref.amount === +d['Dividend per share'] ? 'Same event and amount' : 'Amount differs';
    return [d.Symbol, d['Record date'], d['Dividend per share'], ref?.record, ref?.amount, status, ref?.source];
  });
}
