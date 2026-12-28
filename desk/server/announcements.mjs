import {recordFeed} from './receipts.mjs';
/** What companies tell the exchange, from the feed NSE offers for reading on one's own PC. It is kept here and goes nowhere else. */
import { markOf, readFeed, sumMarks } from '../../shared/rank/announcements.js';
import { request, SourceError } from './net.mjs';

const FEED = 'https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml', DAY = 86_400_000, KEEP = 200, COUNTS = 90;
const plain = name => String(name).toLowerCase().replace(/&/g, ' and ').replace(/\b(?:limited|ltd|the|company|co)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

export function createAnnouncements({ store, clock, symbols, health, fetchImpl = fetch }) {
  let names = null, namesFor = null;
  /** The address of a paper mostly starts with the symbol. Else the full name has to match one share, and only one. */
  function shareOf(row) {
    const found = row.symbol && symbols.bySymbol(row.symbol); if (found?.isin) return found; const list = symbols.shares();
    if (namesFor !== list) { names = new Map(); namesFor = list; for (const share of list) { const name = plain(share.name); names.set(name, names.has(name) ? null : share); } }
    return names.get(plain(row.name)) ?? null;
  }
  async function refresh() {
    try {
      const reply = await request(FEED, { fetchImpl, maxBytes: 8 * 1024 * 1024 }); if (reply.status !== 200) throw new SourceError('NSE answered ' + reply.status);
      const rows = readFeed(reply.bytes.toString('utf8')); if (!rows.length) throw new SourceError('The feed holds nothing that can be read'); let fresh = 0, mapped = 0;
      store.together(() => { for (const row of rows) { const share = row.at <= clock.now() ? shareOf(row) : null; if (share?.isin) mapped++; if (share?.isin) fresh += store.run('INSERT OR IGNORE INTO announcements VALUES (?,?,?,?,?,?)', row.id, share.isin, row.at, row.subject, row.text, row.link).changes; } store.run('DELETE FROM announcements WHERE at<?', clock.now() - KEEP * DAY); });
      recordFeed(store,clock.now(),rows.length,mapped);
      const { since } = store.doc('progress', 'announcements') ?? {}; store.putDoc('progress', 'announcements', { since: since ?? clock.now(), last: clock.now() }); health.ok('announcements'); return `${rows.length} in the feed, ${fresh} new`;
    } catch (error) { health.failed('announcements', error); throw error; }
  }
  return {
    refresh,
    /** Null when nobody has read the feed for a week: then nothing is known, and that isn't the same as no news. */
    marks() {
      const state = store.doc('progress', 'announcements'); if (!state || clock.now() - state.last > 7 * DAY) return null; const by = new Map();
      for (const row of store.all('SELECT * FROM announcements WHERE at>=? AND at<=? ORDER BY at,id', clock.now() - COUNTS * DAY,clock.now())) { const mark = markOf(row); if (mark) (by.get(row.isin) ?? by.set(row.isin, []).get(row.isin)).push({ ...mark, at: row.at, link: row.link, subject: row.subject, text: row.text }); }
      return { since: state.since, of: isin => { const rows = by.get(isin) ?? []; const all = sumMarks(rows); return { ...all, rows: all.rows.slice(-10).reverse() }; } };
    },
    of: isin => store.all('SELECT at,subject,text,link FROM announcements WHERE isin=? ORDER BY at DESC LIMIT 60', isin),
  };
}
