/**
 * The portfolio on this phone: a full copy of the book, kept in this browser. It works without a connection and
 * without Google. With Google it shares one private sheet with Market_Desk.
 */
import { aboutRoot, doubles, fromAbout, fromTrade, lastWords, newRow, rootOf, sayingOf, toAbout, tradesOf, waitingIn } from '../../shared/vault/log.js';
import { fromCells, newId } from '../../shared/vault/format.js';
import { createGoogle } from '../../shared/vault/google.js';
import { conflictingIds } from '../../shared/vault/log.js';
import { createSync } from '../../shared/vault/sync.js';

const BY = 'phone', bare = row => { const out = { ...row }; delete out.sent; return out; };
/** `storage`: load() gives { rows, notes }, putRows(rows), putNotes(notes), and onOther(fn) when another tab of this browser wrote. */
export function createBook({ storage, key, now = Date.now, fetchImpl }) {
  let rows = new Map(), notes = {}, shown = null, trouble = null, busy = false; const listeners = new Set();
  const tell = () => { shown = null; for (const listener of listeners) listener(); }, failed = () => { trouble = 'This browser does not keep your entries. They are gone when you close the page, unless you press Sync first'; tell(); };
  const keepRows = list => storage.putRows(list).catch(failed), keepNotes = patch => { notes = { ...notes, ...patch }; storage.putNotes(notes).catch(failed); };
  const log = {
    all: () => [...rows.values()],
    unsent: () => log.all().filter(row => !row.sent).sort((a, b) => (a.made < b.made ? -1 : a.made > b.made ? 1 : a.id < b.id ? -1 : 1)).map(bare),
    add(list, sent) { const fresh = list.filter(row => !rows.has(row.id)).map(row => ({ ...row, sent })); for (const row of fresh) rows.set(row.id, row); if (fresh.length) { keepRows(fresh); tell(); } return fresh.length; },
    sent(ids) { const changed = ids.map(id => rows.get(id)).filter(row => row && !row.sent).map(row => ({ ...row, sent: true })); for (const row of changed) rows.set(row.id, row); if (changed.length) { keepRows(changed); tell(); } },
    resend() { const all = log.all().map(row => ({ ...row, sent: false })); rows = new Map(all.map(row => [row.id, row])); keepRows(all); },
    state: () => notes.state ?? {}, setState(patch) { keepNotes({ state: { ...notes.state, ...patch } }); tell(); },
  };
  const google = createGoogle({ token: () => key.token(), fetchImpl: fetchImpl ?? ((...all) => fetch(...all)) }), sync = createSync({ log, google, now });
  const say = (saying, before = null, replaces = '') => { const at = now(), row = { ...newRow(saying, { id: newId('B', at), by: BY, now: at, before }), replaces }; log.add([row], false); soon(); return row; };
  let timer = null;
  /** While Google still knows this page, a new entry goes out by itself. */
  function soon() { if (!key.ready()) return; clearTimeout(timer); timer = setTimeout(() => { book.run().catch(() => {}); }, 1_500); }
  async function load() { try { const kept = await storage.load(); rows = new Map(kept.rows.map(row => [row.id, row])); notes = kept.notes ?? {}; tell(); } catch { failed(); } }
  const book = {
    ready: load(), subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
    get() {
      if (shown) return shown; const all = log.all(), last = lastWords(all), without = doubles(all);
      const abouts = new Map([...last.values()].map(toAbout).filter(Boolean).map(about => [about.key, about]));
      shown = { trades: tradesOf(all, without), abouts, ranking: notes.ranking ?? [], rankingAt: notes.rankingAt, sheet: notes.portfolio ?? [], waiting: waitingIn([...(notes.shared ?? []), ...(notes.inbox ?? [])], all), count: all.length, unsent: all.filter(row => !row.sent).length, state: log.state(), linked: Boolean(key.client()), signedIn: key.ready(), trouble, busy }; return shown;
    },
    add: trade => say(fromTrade({ seq: Math.max(0, ...book.get().trades.map(each => each.seq)) + 1, charges: null, ...trade })),
    change(root, trade) { const before = lastWords(log.all()).get(root); if (!before) return null; const saying = fromTrade({ ...tradesOf([before]).at(0), ...trade }); return sayingOf(before) === sayingOf(saying) ? null : say(saying, before, root); },
    remove(root) { const before = lastWords(log.all()).get(root); if (before && before.act !== 'remove') say({ act: 'remove', name: before.name, code: before.code }, before, root); },
    /** What one unit is worth, typed by hand. */
    worth(code, price, day) { const root = aboutRoot(code), before = lastWords(log.all()).get(root), old = before ? toAbout(before) : null; say(fromAbout({ ...old, key: code, price, day }), before ?? null, root); },
    take: (inboxId, proof, trade) => book.add({ ...trade, proof: `Inbox ${inboxId}${proof ? ', ' + proof : ''}`.slice(0, 220) }),
    leave: row => say({ act: 'leave', name: String(row.name ?? ''), proof: 'Inbox ' + row.id }),
    /** Rows read from a file on this device. They wait here like the sheet's own, and a row that is known already is not added again. */
    receive(list) {
      const all = log.all(), kept = waitingIn(notes.shared ?? [], all), known = new Set([...kept, ...(notes.inbox ?? [])].map(row => row.id)), fresh = waitingIn(list, all).filter(row => !known.has(row.id));
      keepNotes({ shared: [...kept, ...fresh].slice(-1_000) }); tell(); return fresh.length;
    },
    /** With `press`, Google may open its window. Without, only while its last answer still counts. */
    async run({ press = false } = {}) {
      if (press && !key.ready()) await key.signIn(); if (!key.ready()) return null; busy = true; tell();
      try {
        const whole = press || now() - (log.state().wholeAt ?? 0) > 20 * 3_600_000, result = await sync.run({ whole }), id = await sync.sheetId(), inbox = await sync.inbox(), cells = await google.read(id, 'portfolio');
        const ranking = await google.read(id, 'ranking').catch(() => null);
        keepNotes({ ...(ranking?.length ? { ranking: fromCells('ranking', ranking, { needs: ['name'] }) ?? [], rankingAt: now() } : {}), inbox: inbox.slice(-500), portfolio: (cells.length ? fromCells('portfolio', cells, { needs: ['code'] }) : null) ?? [] }); return result;
      } finally { busy = false; tell(); }
    },
    putBack: () => sync.putBack(),
    /** For a file of the whole book, and back: rows that are here already stay as they are. */
    rows: () => log.all().map(bare),
    merge(list) { const good = list.filter(row => row && typeof row.id === 'string' && /^[\w-]{3,60}$/.test(row.id) && typeof row.made === 'string' && typeof row.act === 'string' && typeof rootOf(row) === 'string').map(row => Object.fromEntries(Object.entries(row).filter(([, value]) => ['string', 'number'].includes(typeof value)))); const conflicts = conflictingIds([...log.all(), ...good]);
      if (conflicts.size) log.setState({ review: [...(log.state().review ?? []), ...good.filter(row => conflicts.has(row.id))] });
      return log.add(good.filter(row => !conflicts.has(row.id)), false); },
    link(client) { key.link(client); tell(); }, unlink() { key.unlink(); tell(); }, reload: load,
  };
  storage.onOther?.(load); key.onChange?.(tell); return book;
}

/**
 * This browser's own database. It writes a moment later, and a page that is closed at once would lose a new entry.
 * So an entry of this device is first written to the browser's small store, which is done before the page shows it.
 */
export function browserStorage(name = 'market-web-book', quick = globalThis.localStorage) {
  const PENDING = 'newsapp.market-book-pending.v1', pending = () => { try { const kept = JSON.parse(quick?.getItem(PENDING) ?? '{}'); return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {}; } catch { return {}; } };
  const setPending = rows => { try { if (Object.keys(rows).length) quick.setItem(PENDING, JSON.stringify(rows)); else quick.removeItem(PENDING); return true; } catch { return false; } };
  let opening = null; const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name);
  const open = () => (opening ??= new Promise((resolve, reject) => { const ask = indexedDB.open(name, 1); ask.onupgradeneeded = () => { ask.result.createObjectStore('rows', { keyPath: 'id' }); ask.result.createObjectStore('notes'); }; ask.onsuccess = () => resolve(ask.result); ask.onerror = () => reject(ask.error); ask.onblocked = () => reject(new Error('blocked')); }));
  const work = async (mode, task) => { const base = await open(); return new Promise((resolve, reject) => { const turn = base.transaction(['rows', 'notes'], mode), out = task(turn); turn.oncomplete = () => resolve(out); turn.onerror = turn.onabort = () => reject(turn.error); }); };
  return {
    async load() { const [rows, notes] = await work('readonly', turn => [turn.objectStore('rows').getAll(), turn.objectStore('notes').get('all')]); const left = Object.values(pending()); if (left.length) this.putRows(left).catch(() => {}); return { rows: [...rows.result, ...left], notes: notes.result }; },
    async putRows(list) {
      const own = list.filter(row => !row.sent); if (own.length) setPending({ ...pending(), ...Object.fromEntries(own.map(row => [row.id, row])) });
      await work('readwrite', turn => { const store = turn.objectStore('rows'); for (const row of list) store.put(row); });
      const left = pending(); for (const row of list) delete left[row.id]; setPending(left); channel?.postMessage('rows');
    },
    async putNotes(notes) { await work('readwrite', turn => { turn.objectStore('notes').put(notes, 'all'); }); },
    onOther(listener) { if (channel) channel.onmessage = () => listener(); },
  };
}
