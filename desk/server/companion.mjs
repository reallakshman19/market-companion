import { dayNumber, dayText, latestPriceSession, addDays, hasPriceSession } from './clock.mjs';
import { snapshotOf } from './decisions.mjs';
import { COMPANIES } from '../../db-jobs/public/jobs/words/match.js';
import { isExact } from '../../shared/book/ledger.js';

export function compareSessions(old, current) {
  const prior = new Map(old?.rows.map(row => [row.id, row]) ?? []);
  const changes = [];
  for (const row of current?.rows ?? []) {
    const before = prior.get(row.id);
    prior.delete(row.id);
    if (!before) {
      if (old) changes.push({ symbol: row.symbol, reason: 'New coverage' });
      continue;
    }
    const parts = Object.keys(row.parts).filter(k => row.parts[k] !== before.parts[k]);
    if (row.web !== before.web) parts.push('web');
    const from = before.safety?.state ?? 'off', to = row.safety?.state ?? 'off';
    if (from !== to) parts.push(`Bank check: ${from} → ${to}`);
    if (Boolean(before.blocked) !== Boolean(row.blocked)) parts.push(row.blocked ? 'Buy blocked' : 'Buy restriction lifted');
    if (Boolean(before.review) !== Boolean(row.review)) parts.push(row.review ? 'Up for review' : 'No longer up for review');
    if (before.ranked !== row.ranked) parts.push(row.ranked ? 'Ranked' : 'Unranked');
    if (!parts.length && before.place === row.place && before.data === row.data && before.total === row.total) continue;
    changes.push({ symbol: row.symbol, from: before.place, to: row.place, delta: row.total - before.total,
      reason: parts.join(', ') || (before.data !== row.data ? 'Coverage' : 'Relative order') });
  }
  for (const row of prior.values()) changes.push({ symbol: row.symbol, reason: 'No longer covered' });
  return changes;
}

export function marketDay(store, clock, selected, holdings) {
  const versions = store.docs('rankRun').sort((a, b) => b.sequence - a.sequence);
  const ranked = versions.map(v => v.day).sort().reverse();
  const sessions = store.all("SELECT day FROM candles_day WHERE key='NSE_INDEX|Nifty 50' AND day<=?", dayNumber(latestPriceSession(clock)));
  const days = [...new Set([...ranked, ...sessions.map(s => dayText(s.day))])].sort().reverse();
  const latest = latestPriceSession(clock);
  const day = days.includes(selected) ? selected : latest;
  const version = versions.find(v => v.day === day);
  const earlier = ranked.find(d => d < day);
  const previous = versions.find(v => v.day === earlier) ?? versions.find(v => v.day === day && v.run !== version?.run);
  const current = version && snapshotOf(store, version.run);
  const prior = previous && current && snapshotOf(store, previous.run);
  let last = addDays(day, -1);
  while (!hasPriceSession(clock, last)) last = addDays(last, -1);
  const names = new Map((current?.rows ?? []).map(r => [r.id, r]));
  if (!current) {
    const groups = new Map(COMPANIES.map(c => [c.symbol, c.group]));
    const tracked = store.all(`SELECT i.key,i.symbol FROM instruments i WHERE i.segment='NSE_EQ'
      AND EXISTS (SELECT 1 FROM candles_day c WHERE c.key=i.key AND c.day IN (?,?))`, dayNumber(day), dayNumber(last));
    for (const item of tracked) names.set(item.key, { symbol: item.symbol, group: groups.get(item.symbol) });
  }
  const owned = new Map();
  for (const h of holdings) if (h.asset === 'share') {
    owned.set(h.key, { ...h, qty: (owned.get(h.key)?.qty ?? 0) + h.qty });
  }
  const keys = new Set([...names.keys(), ...owned.keys()]);
  const sectors = new Map(), impact = [], gaps = [], developments = [];
  const series = store.all('SELECT key,day,c FROM candles_day WHERE day IN (?,?)', dayNumber(day), dayNumber(last));
  const prices = new Map(series.map(r => [r.key + '/' + r.day, r.c]));
  const totals = { up: 0, down: 0, flat: 0, missing: 0 };
  for (const key of keys) {
    const held = owned.get(key), row = names.get(key), symbol = row?.symbol || held?.name;
    const close = prices.get(key + '/' + dayNumber(day)), was = prices.get(key + '/' + dayNumber(last));
    if (!(close > 0 && was > 0)) { totals.missing++; gaps.push(symbol); continue; }
    totals[close > was ? 'up' : close < was ? 'down' : 'flat']++;
    const group = row?.group || 'Unclassified', values = sectors.get(group) ?? [];
    values.push(100 * (close / was - 1)); sectors.set(group, values);
    if (held) impact.push({ key, symbol, qty: held.qty, close, was, change: held.qty * (close - was) });
  }
  for (const [key, x] of current?.inputs ?? []) {
    if (!owned.has(key)) continue;
    for (const item of [...(x.announced?.rows ?? []), ...(x.tone?.rows ?? [])]) {
      developments.push({ symbol: x.symbol, title: item.title || item.subject, at: item.at ?? Date.parse(dayText(item.day) + 'T00:00:00+05:30'), url: item.url || item.link });
    }
  }
  const index = 'NSE_INDEX|Nifty 50/';
  const a = prices.get(index + dayNumber(last)), b = prices.get(index + dayNumber(day));
  return { day, last, latest, days, captured: current?.at, previous: prior?.day, universe: keys.size, totals, gaps,
    index: a > 0 && b > 0 ? (b / a - 1) * 100 : null,
    impact: impact.sort((x, y) => Math.abs(y.change) - Math.abs(x.change)), held: owned.size,
    sectors: [...sectors].map(([name, values]) => ({ name, count: values.length, mean: values.reduce((x, y) => x + y) / values.length })).sort((x, y) => y.mean - x.mean),
    changes: compareSessions(prior, current), developments: developments.sort((x, y) => y.at - x.at),
    attention: (current?.rows ?? []).filter(r => owned.has(r.id) && (!r.ranked || r.support?.closeDay !== day))
      .map(r => ({ symbol: r.symbol, reason: r.support?.closeDay !== day ? 'Check closing date' : r.wanted?.first?.join(', ') || 'Limited coverage' })) };
}

export function positions(result, overview, groups, trades) {
  const timeline = trades.map(t => ({ id: t.id, account: t.account, day: dayText(t.day), name: t.name, kind: t.kind, qty: t.qty, price: t.price, charges: t.charges }));
  const deposits = result.accounts.filter(a => a.funded);
  const allocations = new Map();
  const holdings = overview.holdings.filter(h => h.value !== null).map(h => {
    const sector = groups.get(h.key) || (h.asset === 'share' ? 'Unclassified shares' : h.mix || h.asset);
    allocations.set(sector, (allocations.get(sector) ?? 0) + h.value);
    return { name: h.name, value: h.value, sector, average: h.average, gain: h.gain, qty: h.qty };
  });
  const paid = overview.totals.paid;
  const interest = overview.holdings.filter(h => h.asset === 'interest' && h.gain !== null);
  return { timeline: timeline.reverse(), holdings: holdings.sort((a, b) => b.value - a.value),
    accounts: deposits.map(a => ({ name: a.name, cash: a.cash })),
    cash: deposits.length ? deposits.reduce((n, a) => n + a.cash, 0) : null,
    interest: interest.length ? interest.reduce((n, h) => n + h.gain, 0) : null,
    openReturn: paid > 0 ? 100 * overview.totals.gain / paid : null,
    sectors: [...allocations].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    sales: result.sales.map(s => ({ ...s, day: dayText(s.day), parts: s.parts.map(l => ({ ...l, bought: l.bought && dayText(l.bought) })) })).reverse(), gaps: result.problems,
    lots: result.holdings.flatMap(h => h.lots.map(l => ({ name: h.name, account: h.account, qty: l.qty, day: l.day && dayText(l.day), cost: l.cost, exact: isExact(l) }))) };
}
