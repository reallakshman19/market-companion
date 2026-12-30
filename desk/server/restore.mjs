import { doubles, lastWords, toTrade, toAbout, aboutRoot } from '../../shared/vault/log.js';

// A missing projection can result from a partial backup. Only an explicit local edit is a deletion.
export function rememberRemoval(store, roots) {
  const wanted = new Set(roots.filter(Boolean));
  if (!wanted.size) return;
  const last = lastWords(store.all('SELECT json FROM book_log').map(r => JSON.parse(r.json)));
  for (const root of wanted) {
    const row = last.get(root);
    if (row && row.act !== 'remove') store.putDoc('pendingRemoval', root, { receipt: row.id });
  }
}

export function dropHolding(store, id) {
  const item = store.doc('holding', id);
  if (item?.key) rememberRemoval(store, [aboutRoot(item.key)]);
  return store.dropDoc('holding', id);
}

export function missingProjections(store, rows, state) {
  const trades = new Set(store.all('SELECT uid FROM trades').map(r => r.uid));
  const holdings = new Set(store.docs('holding').map(r => aboutRoot(r.key)));
  const ignored = doubles(rows);
  const conflicts = new Set([...(state.review ?? []).map(r => r.id), ...(state.altered ?? [])]);
  const missing = [];
  for (const [root, row] of lastWords(rows)) {
    if (ignored.has(root) || conflicts.has(root) || conflicts.has(row.id)) continue;
    const about = root.startsWith('about ');
    if (about ? holdings.has(root) || !toAbout(row) : trades.has(root) || !toTrade(row)) continue;
    if (store.doc('pendingRemoval', root)?.receipt === row.id) continue;
    missing.push({ root, id: row.id, name: row.name, account: row.account, date: row.day, kind: row.act, qty: row.qty, price: row.price });
  }
  return missing;
}
