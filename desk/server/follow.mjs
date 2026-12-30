import { addMonths } from './calc/tax.mjs';
import { addDays, dayNumber, dayText, firstPriceSession, istDate, latestPriceSession } from './clock.mjs';
import { sinceThen, SPANS } from '../../shared/rank/answers.js';

/** Freeze one independent decision per issuer, direction and assistant per day. */
export function recordDecision(store, row) {
  // A review names no direction, so nothing about it can be right or wrong later.
  if (/^\s*review\s*$/i.test(row.side)) return;
  if (row.state !== 'good' || !row.run || !row.key || row.key.startsWith('FUND|')) return;
  const key = JSON.stringify([row.asked, row.by, row.side, row.key]);
  if (!store.doc('answerDecision', key)) store.putDoc('answerDecision', key, row);
}
export function follow(store, clock) {
  const runs = store.docs('rankRun').sort((a, b) => a.sequence - b.sequence);
  const seen = new Set(), picks = [], empty = [];
  for (const run of runs) {
    const month = run.known.slice(0, 7);
    if (seen.has(month) || !run.total) continue;
    seen.add(month);
    if (!run.buy.length) empty.push({ run: run.run, day: run.known, floor: run.floor });
    for (const item of run.buy) picks.push({ ...item, id: run.run + item.key, run: run.run, asked: run.known,
      checked: run.at, by: 'The formula alone', side: 'buy' });
  }
  const decisions = [...store.docs('answerDecision'), ...picks];
  const measure = outcomeReader(store, clock);
  const rows = decisions.map(row => {
    const { start, periods } = measure(row.key, row.checked, row.side);
    return { id: row.id, by: row.by, side: row.side, asked: row.asked, symbol: row.symbol, key: row.key,
      run: row.run, captured: row.checked, start, periods, moves: periods.map(p => p.move) };
  });
  const score = [...new Set(rows.map(row => row.by))].sort().map(by => {
    const own = rows.filter(row => row.by === by);
    const spans = SPANS.map((_, i) => {
      const changes = own.map(row => row.periods[i].excess).filter(Number.isFinite);
      const count = changes.length, pending = own.filter(row => row.periods[i].status === 'pending').length;
      return { count, pending, missing: own.length - count - pending, hits: changes.filter(v => v > 0).length,
        ahead: count ? changes.reduce((sum, v) => sum + v, 0) / count : null };
    });
    return { by, count: own.length, spans };
  });
  return { rows: rows.reverse(), score, empty, spans: SPANS.map(([name]) => name) };
}

export function outcomeReader(store, clock) {
  const latest = dayNumber(latestPriceSession(clock));
  // Only exact endpoint closes are needed, even for a long local history.
  const quotes = new Map();
  function point(key, day) {
    if (day > latest) return null;
    const id = key + '/' + day;
    if (!quotes.has(id)) quotes.set(id, store.get('SELECT day,c FROM candles_day WHERE key=? AND day=?', key, day) ?? null);
    return quotes.get(id);
  }
  const index = 'NSE_INDEX|Nifty 50';
  return (key, captured, side) => {
    const start = dayNumber(firstPriceSession(clock, addDays(istDate(captured), 1)));
    const periods = SPANS.map(([, months]) => {
      const target = dayText(addMonths(start, months));
      const end = dayNumber(firstPriceSession(clock, target));
      const missing = [];
      for (const [label, table] of [['asset', key], ['index', index]]) {
        for (const date of [start, end]) if (date <= latest && !(point(table, date)?.c > 0)) missing.push(label + ' ' + dayText(date));
      }
      const status = missing.length ? 'missing' : end > latest ? 'pending' : 'measured';
      const prices = [key, index].map(code => [start, end].map(date => point(code, date)));
      const move = status === 'measured' ? sinceThen(prices[0], prices[1], start, end) : null;
      return { months, end, missing, status, move,
        closes: prices.map(pair => pair.map(bar => bar?.c ?? null)),
        excess: move ? (move.own - move.index) * (side === 'sell' ? -1 : 1) : null };
    });
    return { start, periods };
  };
}
