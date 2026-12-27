import { addMonths } from './calc/tax.mjs';
import { dayNumber, dayText, istDate } from './clock.mjs';
import { sinceThen, SPANS } from '../../shared/rank/answers.js';

/** Freeze one independent decision per issuer, direction and assistant per day. */
export function recordDecision(store, row) {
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
  const latest = dayNumber(clock.latestClose());
  const series = new Map();
  function read(key) {
    if (!series.has(key)) series.set(key, new Map(store.all('SELECT day,c FROM candles_day WHERE key=? AND day<=? ORDER BY day', key, latest).map(bar => [bar.day, bar])));
    return series.get(key);
  }
  const index = read('NSE_INDEX|Nifty 50');
  const rows = decisions.map(row => {
    const asset = read(row.key);
    const start = dayNumber(clock.nextTradingDay(istDate(row.checked)));
    const periods = SPANS.map(([, months]) => {
      const target = dayText(addMonths(start, months));
      const end = dayNumber(clock.isTradingDay(target) ? target : clock.nextTradingDay(target));
      const missing = [];
      for (const [label, table] of [['asset', asset], ['index', index]]) {
        for (const date of [start, end]) if (date <= latest && !(table.get(date)?.c > 0)) missing.push(label + ' ' + dayText(date));
      }
      const status = missing.length ? 'missing' : end > latest ? 'pending' : 'measured';
      const move = status === 'measured' ? sinceThen([asset.get(start), asset.get(end)], [index.get(start), index.get(end)], start, end) : null;
      return { end, missing, status, move };
    });
    return { id: row.id, by: row.by, side: row.side, asked: row.asked, symbol: row.symbol, key: row.key,
      run: row.run, start, periods, moves: periods.map(p => p.move) };
  });
  const score = [...new Set(rows.map(row => row.by))].sort().map(by => {
    const own = rows.filter(row => row.by === by);
    const spans = SPANS.map((_, i) => {
      const changes = own.filter(row => row.moves[i]).map(row => (row.moves[i].own - row.moves[i].index) * (row.side === 'sell' ? -1 : 1));
      const count = changes.length, pending = own.filter(row => row.periods[i].status === 'pending').length;
      return { count, pending, missing: own.length - count - pending, hits: changes.filter(v => v > 0).length,
        ahead: count ? changes.reduce((sum, v) => sum + v, 0) / count : null };
    });
    return { by, count: own.length, spans };
  });
  return { rows: rows.reverse(), score, empty, spans: SPANS.map(([name]) => name) };
}
