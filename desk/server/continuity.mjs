import { actionHistory } from './checks.mjs';
import { dayNumber, dayText, latestPriceSession, addDays, hasPriceSession } from './clock.mjs';
import { compareSessions } from './companion.mjs';
import { snapshotOf } from './decisions.mjs';

/** Reconcile cash from individual ledger entries, independently of the FIFO accounting totals. */
export function statement(trades, ledger) {
  const invalid = new Set(ledger.problems.map(p => p.id));
  const rows = ledger.accounts.map(account => {
    const lines = [];
    let balance = 0, fees = 0, charges = 0, income = 0, unknown = 0;
    for (const t of trades) {
      if (t.account !== account.name || invalid.has(t.id)) continue;
      const gross = t.price * t.qty;
      const sign = { deposit: 1, withdraw: -1, buy: -1, sip: -1, sell: 1, dividend: 1, charge: -1 }[t.kind];
      if (!sign) continue;
      const embedded = ['buy', 'sell', 'sip', 'dividend'].includes(t.kind);
      const fee = embedded ? t.charges ?? 0 : 0;
      if (embedded && t.charges == null) unknown++;
      const net = sign * gross - fee;
      balance += net;
      fees += fee;
      if (t.kind === 'charge') charges += gross;
      if (t.kind === 'dividend') income += net;
      lines.push({ id: t.id, date: dayText(t.day), account: t.account, name: t.name, kind: t.kind,
        gross: sign * gross, fee, net, balance: account.funded ? balance : null });
    }
    return { name: account.name, lines, fees, charges, income, unknown, funded: account.funded,
      balance: account.funded ? balance : null, delta: account.funded ? balance - account.cash : null };
  });
  return { rows, actions: actionHistory(trades), warnings: ledger.problems };
}

export function changedRanks(store, before, after) {
  const a = snapshotOf(store, before), b = snapshotOf(store, after);
  if (a.sequence >= b.sequence) throw Object.assign(new Error('Choose an earlier version first'), { status: 400 });
  const changes = compareSessions(a, b);
  const ranked = x => Number.isFinite(x) && x > 0;
  return { before: a.day, after: b.day, changes,
    added: changes.filter(r => r.reason === 'New coverage').length,
    removed: changes.filter(r => r.reason === 'No longer covered').length,
    eligibility: changes.filter(r => ranked(r.from) !== ranked(r.to)).length,
    transitions: changes.filter(r => ranked(r.from) && ranked(r.to) && r.from !== r.to).length };

}

/** A price-only replay on the current list. Never writes to saved decision history. */
export function movementHistory(store, clock, list, selected, count) {
  const latest = latestPriceSession(clock);
  const dates = [selected && selected <= latest && hasPriceSession(clock, selected) ? selected : latest];
  let day = dates[0];
  while (dates.length <= count) {
    day = addDays(day, -1);
    if (hasPriceSession(clock, day)) dates.push(day);
  }
  dates.reverse();
  const rows = [...new Set(store.doc('list', list)?.keys ?? [])].map(key => {
    const symbol = store.get('SELECT symbol FROM instruments WHERE key=?', key)?.symbol ?? key;
    const prices = store.all('SELECT day,c FROM candles_day WHERE key=? AND day BETWEEN ? AND ?', key, dayNumber(dates[0]), dayNumber(dates.at(-1)));
    const bars = new Map(prices.map(p => [dayText(p.day), p.c]));
    return { symbol, key, moves: dates.slice(1).map((date, i) => {
      const a = bars.get(dates[i]), b = bars.get(date);
      return { date, move: a > 0 && b > 0 ? 100 * (b / a - 1) : null };
    }) };
  });
  for (let i = 0; i < count; i++) {
    const ranked = rows.filter(r => r.moves[i].move != null).sort((a, b) => b.moves[i].move - a.moves[i].move || a.symbol.localeCompare(b.symbol));
    ranked.forEach((r, index) => {
      const old = r.moves[i - 1]?.place;
      r.moves[i].place = index + 1;
      if (old) r.moves[i].change = old - index - 1;
    });
  }
  return { dates: dates.slice(1), rows };
}

/** Count the latest saved version per closing day. Only compare successive observed closes. */
export function sessionSummary(store, runs) {
  const byClose = new Map();
  for (const r of runs) if (!byClose.has(r.day) || byClose.get(r.day).sequence < r.sequence) byClose.set(r.day, r);
  const ordered = [...byClose.values()].sort((a, b) => a.day.localeCompare(b.day));
  const comparisons = ordered.slice(1).map((r, i) => {
    const earlier = ordered[i];
    if (earlier.sequence >= r.sequence) return { before: earlier.day, after: r.day, warning: 'Out-of-order capture' };
    try {
      const { changes: _, ...totals } = changedRanks(store, earlier.run, r.run);
      return totals;
    } catch (error) {
      return { before: earlier.day, after: r.day, warning: error.message };
    }
  });
  return { comparisons, moves: comparisons.reduce((sum, c) => sum + (c.transitions ?? 0), 0) };
}
