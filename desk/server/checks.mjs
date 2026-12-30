import { replay } from '../../shared/book/ledger.js';
import { dayText } from './clock.mjs';

export function importTotals(rows) {
  const groups = new Map();
  for (const row of rows) {
    const { account, kind, held } = row;
    const id = JSON.stringify([account, kind, held]);
    const group = groups.get(id) ?? { account, kind, held, lines: 0, entries: 0, gross: 0, fees: 0, missing: 0 };
    groups.set(id, group);
    group.lines += row.fills || 1;
    group.entries++;
    const sign = { buy: -1, sip: -1, sell: 1, dividend: 1, deposit: 1, charge: -1, withdraw: -1 }[kind];
    if (!sign) { group.gross = null; group.net = null; continue; }
    group.gross += sign * row.qty * row.price;
    if (['buy', 'sip', 'sell', 'dividend'].includes(kind)) {
      group.missing += row.charges == null ? row.fills || 1 : 0;
      group.fees += row.charges ?? 0;
    }
    group.net = group.missing ? null : group.gross - group.fees;
  }
  return [...groups.values()];
}

// Replay only the affected account and security. Keep the original sequence on equal dates.
export function actionHistory(trades) {
  const groups = new Map(), events = [];
  for (const t of trades) {
    const id = JSON.stringify([t.account, t.key]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(t);
  }
  for (const group of groups.values()) {
    if (!group.some(t => ['dividend', 'bonus', 'split'].includes(t.kind))) continue;
    const history = [], snapshots = new Map();
    const result = replay(group, (row, h) => snapshots.set(row.id, {
      qty: h.qty, cost: h.lots.some(l => l.cost == null) ? null : h.cost,
    }));
    const errors = new Set(result.problems.map(r => r.id));
    let before = { qty: 0, cost: 0 };
    for (const t of group) {
      if (t.kind === 'dividend') {
        events.push({ id: t.id, account: t.account, name: t.name, date: dayText(t.day), kind: t.kind,
          gross: t.qty * t.price, charges: t.charges, history: history.slice() });
        continue;
      }
      const after = { ...(snapshots.get(t.id) ?? before), warning: before.warning || errors.has(t.id) };
      if (['bonus', 'split'].includes(t.kind)) events.push({ id: t.id, account: t.account, name: t.name,
        date: dayText(t.day), kind: t.kind, ratio: t.qty, before, after });
      history.push({ date: dayText(t.day), qty: after.qty, warning: after.warning });
      before = after;
    }
  }
  return events;
}
