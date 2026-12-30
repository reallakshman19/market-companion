import { sessionSummary } from './continuity.mjs';
import { addDays, dayNumber, dayText, hasPriceSession, latestPriceSession } from './clock.mjs';
import { calcXirr } from '../../shared/math/xirrSolver.js';
import { snapshotOf } from './decisions.mjs';
import { observations } from './observations.mjs';
import { validDay } from '../../shared/rank/facts.js';

const finite = Number.isFinite;
const positive = n => finite(n) && n > 0;
export function median(numbers) {
  const list = numbers.filter(finite).sort((a, b) => a - b);
  const i = Math.floor(list.length / 2);
  return list.length ? list.length % 2 ? list[i] : (list[i - 1] + list[i]) / 2 : null;
}

export function comparePeers(inputs) {
  const measures = ['sales3y', 'profit3y', 'roe', 'roa', 'roce', 'cashToProfit', 'liabilityRatio', 'pe', 'pb'];
  const groups = new Map();
  const rows = inputs.map(x => {
    const metrics = {};
    for (const field of measures) {
      const fact = x.facts?.[field];
      if (!finite(fact?.value) || fact.value !== x[field]) continue;
      const key = JSON.stringify([x.group, x.money, field, fact.day, fact.period, fact.unit]);
      const bucket = groups.get(key) ?? [];
      if (x.group && fact.day && fact.period) bucket.push([x.id, fact.value]);
      groups.set(key, bucket);
      metrics[field] = { value: fact.value, day: fact.day, unit: fact.unit, period: fact.period, link: fact.link, key };
    }
    return { id: x.id, symbol: x.symbol, group: x.group, metrics };
  });
  for (const row of rows) {
    for (const metric of Object.values(row.metrics)) {
      const others = groups.get(metric.key).filter(([id]) => id !== row.id).map(([, v]) => v);
      delete metric.key;
      metric.n = others.length;
      metric.median = median(others);
      metric.delta = others.length ? metric.value - metric.median : null;
    }
  }
  return rows.filter(r => Object.keys(r.metrics).length);
}

export function universe(store) {
  const latest = store.doc('rankingHistory', 'latest');
  if (!latest) return [];
  const inputs = snapshotOf(store, latest.run).inputs.map(([, x]) => x);
  return comparePeers(inputs).map(row => {
    const bar = store.get('SELECT c,day FROM candles_day WHERE key=? AND day<=? ORDER BY day DESC LIMIT 1', row.id, dayNumber(latest.day));
    for (const field of ['pe', 'pb']) {
      const metric = row.metrics[field];
      if (metric && validDay(metric.day) && metric.day <= latest.day) {
        metric.quote = store.get('SELECT c FROM candles_day WHERE key=? AND day=?', row.id, dayNumber(metric.day))?.c;
      }
    }
    const wanted = new Set([bar?.day, ...['pe', 'pb'].map(k => row.metrics[k]?.day).filter(validDay).map(dayNumber)]);
    const closes = store.all('SELECT day,c FROM candles_day WHERE key=? AND day<=? ORDER BY day DESC LIMIT 60', row.id, dayNumber(latest.day))
      .map(p => ({ day: dayText(p.day), close: p.c }));
    for (const date of wanted) {
      if (!date || closes.some(c => c.day === dayText(date))) continue;
      const value = store.get('SELECT c FROM candles_day WHERE key=? AND day=?', row.id, date);
      if (value) closes.push({ day: dayText(date), close: value.c });
    }
    return { ...row, closes, close: bar?.c, day: bar && dayText(bar.day) };
  });
}

function sessionBefore(clock, day) {
  do { day = addDays(day, -1); } while (!hasPriceSession(clock, day));
  return day;
}

export function watch(store, clock, list, selected, threshold) {
  const latest = latestPriceSession(clock);
  const sessions = store.all("SELECT day FROM candles_day WHERE key='NSE_INDEX|Nifty 50' AND day<=? ORDER BY day DESC", dayNumber(latest)).map(x => dayText(x.day));
  const day = sessions.includes(selected) ? selected : latest;
  const before = sessionBefore(clock, day);
  const keys = new Set(store.doc('list', list)?.keys ?? []);
  const rows = [...keys].map(key => {
    const symbol = store.get('SELECT symbol FROM instruments WHERE key=?', key)?.symbol ?? key;
    const bar = store.get('SELECT day,c FROM candles_day WHERE key=? AND day<=? ORDER BY day DESC LIMIT 1', key, dayNumber(day));
    const prior = store.get('SELECT c FROM candles_day WHERE key=? AND day=?', key, dayNumber(before))?.c;
    const status = !positive(bar?.c) ? 'Missing close' : bar.day !== dayNumber(day) ? 'Stale close' : !positive(prior) ? 'Missing prior' : 'Current';
    const move = status === 'Current' ? 100 * (bar.c / prior - 1) : null;
    return { key, symbol, status, prior, close: bar?.c, asOf: bar && dayText(bar.day), move,
      flagged: finite(move) && positive(threshold) && Math.abs(move) >= threshold };
  });
  const movers = rows.filter(r => finite(r.move)).sort((a, b) => b.move - a.move || a.symbol.localeCompare(b.symbol));
  movers.forEach((r, i) => { r.place = i + 1; });
  rows.sort((a, b) => Number(b.flagged) - Number(a.flagged) || Math.abs(b.move) - Math.abs(a.move));
  return { day, before, sessions, rows };
}

export function fundedReturn(store, account, result, day, trades) {
  if (!account.funded) return { why: 'No transfers' };
  if (trades.some(t => t.account === account.name && t.day > dayNumber(day))) return { why: 'Trades after close' };
  if (result.openings.some(o => o.account === account.name)) return { why: 'Opening holdings need dated funding' };
  let terminal = account.cash;
  for (const h of result.holdings.filter(item => item.account === account.name)) {
    if (h.broken) return { why: 'Check inventory' };
    if (!h.qty) continue;
    if (h.asset !== 'share') return { why: 'Other assets · see Returns' };
    const bar = store.get('SELECT c FROM candles_day WHERE key=? AND day=?', h.key, dayNumber(day));
    if (!positive(bar?.c)) return { why: 'Missing close' };
    terminal += h.qty * bar.c;
  }
  const cash = account.flows.filter(f => f.funding).map(f => ({ date: dayText(f.day), amount: f.amount }));
  const answer = calcXirr([...cash, { date: day, amount: terminal }]);
  return { terminal, rate: answer.ok ? answer.ratePercent : null, why: answer.ok ? '' : answer.message };
}

export function risk(store, clock, holdings, result, window, trades) {
  const day = latestPriceSession(clock);
  const since = addDays(day, -window);
  const shares = holdings.filter(h => h.asset === 'share').map(h => {
    const bars = store.all('SELECT c,day FROM candles_day WHERE key=? AND day BETWEEN ? AND ? AND c>0 ORDER BY day', h.key, dayNumber(since), dayNumber(day));
    let peak = 0, worst = 0;
    for (const b of bars) { peak = Math.max(peak, b.c); worst = Math.min(worst, b.c / peak - 1); }
    const end = bars.at(-1), current = end?.day === dayNumber(day);
    return { name: h.name, key: h.key, count: bars.length, start: bars.length ? dayText(bars[0].day) : null, end: end && dayText(end.day),
      worst: bars.length > 1 ? 100 * worst : null, fromPeak: current && bars.length > 1 ? 100 * (end.c / peak - 1) : null,
      stress: current && bars.length > 1 ? h.qty * end.c * worst : null };
  });
  return { day, since, shares, funding: result.accounts.map(a => {
    const transfers = a.flows.filter(f => f.funding);
    return { ...fundedReturn(store, a, result, day, trades), account: a.name, flows: transfers.length, net: a.funded ? -transfers.reduce((n, f) => n + f.amount, 0) : null,
      cash: a.funded ? a.cash : null, fees: a.charges, income: a.dividends };
  }) };
}

export function journal(store, clock, start, symbol) {
  const today = clock.today();
  if (!validDay(start) || start > today) start = addDays(today, -13);
  const end = addDays(start, 13);
  const stop = today < end ? today : end;
  const days = observations(store, clock, start, stop).records;
  while (days.length < 14) days.push({ day: addDays(start, days.length), future: true });
  const stories = store.all("SELECT id,day,title,site,url,companies FROM archive WHERE day BETWEEN ? AND ? AND instr(','||companies||',', ','||?||',')>0 ORDER BY day DESC,id",
    dayNumber(start), dayNumber(stop), symbol).filter(s => /^https?:\/\//i.test(s.url)).map(s => ({ ...s, day: dayText(s.day) }));
  const runs = store.docs('rankRun').filter(r => r.known >= start && r.known <= stop)
    .sort((a, b) => b.sequence - a.sequence).map(r => ({ run: r.run, day: r.day, known: r.known, sequence: r.sequence,
      ranked: r.ranked, total: r.total, top: r.buy.map(i => i.symbol).join(', ') }));
  return { start, end, days, stories, runs, ...sessionSummary(store, runs), sessions: new Set(runs.map(r => r.day)).size };
}
