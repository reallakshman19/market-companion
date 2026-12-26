/** The one book of this page. */
import { useSyncExternalStore } from 'react';
import { safeGetJson } from '../../shared/base/safeStorage.js';
import { ASSETS_KEY, cleanAssets } from '../../shared/lists/oldAssets.js';
import { fromTrade } from '../../shared/vault/log.js';
import { istDate } from '../refresh/nseClock.js';
import { browserStorage, createBook } from '../data/bookStore.js';
import { cashOf, goldOf, readEntry } from '../data/bookValue.js';
import { createGoogleKey } from '../data/googleKey.js';

export const googleKey = createGoogleKey(), book = createBook({ storage: browserStorage(), key: googleKey });
export const useBook = () => useSyncExternalStore(book.subscribe, book.get, book.get);
// Gold and cash had a list of their own before. They move into the book, each once, also when an old file is opened twice.
void book.ready.then(() => {
  const old = cleanAssets(safeGetJson(ASSETS_KEY, []));
  for (const row of old) { const what = row.kind === 'gold' ? goldOf(row.karat) : cashOf(row.currency), { trade } = readEntry({ act: 'hold', what, qty: row.quantity, price: row.paid > 0 ? row.paid / row.quantity : '', charges: '', day: istDate(Date.now()) }, istDate(Date.now())); if (trade) book.merge([{ id: `B-old-${row.id}`.replace(/[^\w-]/g, '-').slice(0, 60), made: new Date().toISOString(), by: 'phone', replaces: '', ...fromTrade({ ...trade, seq: 0 }) }]); }
  if (old.length) try { localStorage.removeItem(ASSETS_KEY); } catch { /* Nothing was kept. */ }
});
if (typeof window !== 'undefined') { const again = () => { if (document.visibilityState !== 'hidden') book.run().catch(() => {}); }; window.addEventListener('online', again); document.addEventListener('visibilitychange', again); }
