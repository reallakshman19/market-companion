import { lastWords } from './log.js';

const describe = row => row && ({
  id: row.id, by: row.by, name: row.name, action: row.act, day: row.day,
  account: row.account, price: row.price, quantity: row.qty, replaces: row.replaces,
  code: row.code, charges: row.charges, made: row.made,
});

/** Exclude free-text notes, proofs and credentials from the reconciliation view. */
export function reconcile(rows, state) {
  const latest = new Set([...lastWords(rows).values()].map(row => row.id));
  const changed = new Set(state.altered), gone = new Set(state.gone);
  const ids = new Map(rows.map(row => [row.id, row]));
  const sheet = new Map();
  for (const row of state.review ?? []) {
    if (row.line) sheet.set(row.id, [...(sheet.get(row.id) ?? []), describe(row)]);
  }
  const items = [...new Set([...ids.keys(), ...sheet.keys()])].map(id => {
    const local = ids.get(id);
    const status = gone.has(id) ? 'Deleted on sheet' : changed.has(id) ? 'Changed on sheet' :
      sheet.has(id) ? 'Disputed or invalid' : !local?.sent ? 'Pending' : latest.has(id) ? 'Synced' : 'Replaced';
    return { id, active: latest.has(id), local: describe(local), variants: sheet.get(id) ?? [], status,
      repair: gone.has(id) || (changed.has(id) && sheet.get(id)?.length === 1) };
  });
  return { items, exchange: state.exchange, pending: rows.filter(r => !r.sent).length, corrected: rows.filter(row => row.replaces).length,
    disputed: items.filter(item => item.variants.length || gone.has(item.id)).length,
    last: state.receipt ?? null, at: state.at ?? null, error: state.error ?? null };
}
