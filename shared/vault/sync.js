/**
 * Brings this device's copy of the book and the Google Sheet together. Both only ever gain rows.
 *
 * `log` keeps this device's copy: all(), unsent(), add(rows, sent), sent(ids), state(), setState(patch).
 * What the sheet has and this device doesn't comes in, and the other way round. A row counts once, by its id,
 * so a lost answer or a second try does no harm.
 */
import { checkHeadings, fromCells, TABS } from './format.js';
import { conflictingIds, sayingOf, toTrade } from './log.js';

const BATCH = 400;
const letterOf = index => (index > 25 ? String.fromCharCode(64 + Math.floor(index / 26)) : '') + String.fromCharCode(65 + index % 26);

export function createSync({ log, google, onRows = () => {}, now = Date.now }) {
  let running = null, prepared = null;
  /** On another sheet every row has to go out again. */
  function turnTo(id) { if (log.state().sheet !== id) { log.resend(); log.setState({ sheet: id, lines: 0, lastId: '', headings: null, altered: [], gone: [] }); } return id; }
  // Two devices that start at the same moment can both make a sheet. The oldest is the one that counts.
  async function start() { const found = await google.find(); if (found) return turnTo(found); const made = await google.create(); return turnTo(await google.find() ?? made); }
  const sheetId = async () => log.state().sheet ?? start();
  /** Once in a while: is this still the sheet that counts? */
  async function verify(id) {
    const found = await google.find(); if (found) return turnTo(found);
    await google.prepare(id); throw new Error('The Google Sheet is in the trash of your Drive. Put it back there. If you delete it for good, the app makes a new one');
  }
  /** New lines only, as long as the last line this device knows is still in its place. Otherwise the whole tab. */
  async function readBook(id, whole) {
    const { lines = 0, lastId = '', headings } = log.state();
    if (!whole && lines > 1 && headings) {
      const cells = await google.read(id, 'book', lines), rows = fromCells('book', cells, { headings, first: lines });
      if (rows?.[0]?.id === lastId && rows[0].line === lines) return { rows: rows.slice(1), headings, lines: lines + cells.length - 1, whole: false };
    }
    const cells = await google.read(id, 'book'), rows = cells.length ? fromCells('book', cells, { needs: ['id', 'made', 'act'] }) : null;
    if (!rows) throw new Error('The headings of the tab Book are gone. Bring them back with File > Version history in Google Sheets');
    return { rows, headings: cells[0], lines: cells.length, whole: true };
  }
  async function once({ whole = false } = {}) {
    let id = await sheetId(); if (whole) id = await verify(id);
    if (prepared !== id) { await google.prepare(id); prepared = id; }
    const seen = await readBook(id, whole), mine = new Map(log.all().map(row => [row.id, row])), fresh = [], altered = [], met = new Set();
    const conflicts = conflictingIds([...mine.values(), ...seen.rows]);
    const repeated = conflictingIds(seen.rows);
    // A single edited sheet line can still be repaired from the original receipt.
    for (const id of conflicts) if (!repeated.has(id) && mine.has(id)) altered.push({ mine: mine.get(id) });
    const disputed = [...mine.values(), ...seen.rows].filter(row => conflicts.has(row.id));
    const invalid = seen.rows.filter(row => !['about', 'remove', 'leave'].includes(row.act) && !toTrade(row));
    const review = [...disputed, ...invalid];
    const held = new Set(review.map(row => row.id));
    for (const { line: _, ...row } of seen.rows) {
      if (held.has(row.id)) { met.add(row.id); continue; }
      const kept = mine.get(row.id); met.add(row.id);
      if (!kept) { if (!fresh.some(item => item.id === row.id)) fresh.push(row); }
      else if (kept.made !== row.made || kept.replaces !== row.replaces || sayingOf(kept) !== sayingOf(row)) altered.push({ mine: kept, theirs: row });
    }
    const prior = seen.whole ? [] : log.state().review ?? [];
    const unresolved = [...new Map([...prior, ...review].map(row => [JSON.stringify(row), row])).values()];
    log.setState({ review: unresolved });
    for (const row of unresolved) held.add(row.id);
    log.sent([...met].filter(each => mine.has(each) && !held.has(each)));
    // What came in is taken into the book first, so that a trade both sides have is known before anything goes out.
    if (fresh.length) { log.add(fresh, true); await onRows(fresh); }
    // On a full look, a row that was there once and isn't any more was deleted by hand.
    const gone = seen.whole ? [...mine.values()].filter(row => row.sent && !met.has(row.id) && !held.has(row.id)) : [];
    const last = seen.rows.at(-1); log.setState({ headings: seen.headings, lines: seen.lines, ...(last ? { lastId: last.id } : {}), ...(seen.whole ? { altered: altered.map(item => item.mine.id), gone: gone.map(row => row.id), wholeAt: now() } : {}) });
    const waiting = log.unsent().filter(row => !held.has(row.id));
    if (waiting.length) checkHeadings('book', seen.headings);
    for (let at = 0; at < waiting.length; at += BATCH) { const part = waiting.slice(at, at + BATCH); await google.append(id, 'book', part, seen.headings); log.sent(part.map(row => row.id)); }
    log.setState({ at: now(), error: null });
    return { review: unresolved.length, came: fresh.length, went: waiting.length, altered: altered.length, gone: gone.length };
  }
  return {
    /** One at a time. A second call waits for the first and gets the same answer. */
    run(options) { running ??= once(options).catch(error => { if (error.status !== 404 || !log.state().sheet) throw error; turnTo(null); return once(options); }).catch(error => { log.setState({ error: error.message }); throw error; }).finally(() => { running = null; }); return running; },
    /** Puts back what was changed or deleted in the sheet by hand, from the copy here. */
    async putBack() {
      const id = await sheetId(), cells = await google.read(id, 'book'), rows = fromCells('book', cells) ?? [], mine = new Map(log.all().map(row => [row.id, row])), { altered = [], gone = [] } = log.state(), at = new Map(rows.map(row => [row.id, row.line]));
      const headings = cells[0]; let count = 0;
      for (const each of altered) if (mine.has(each) && at.has(each)) { await google.writeRow(id, 'book', at.get(each), mine.get(each), headings); count += 1; }
      const lost = gone.filter(each => mine.has(each) && !at.has(each)).map(each => mine.get(each)); if (lost.length) { await google.append(id, 'book', lost, headings); count += lost.length; }
      log.setState({ altered: [], gone: [], review: (log.state().review ?? []).filter(row => !altered.includes(row.id)) }); return count;
    },
    /** The Inbox as it is now, and a word in its State column for the person who looks at the sheet. */
    async inbox() { const id = await sheetId(), cells = await google.read(id, 'inbox'); return cells.length ? (fromCells('inbox', cells, { needs: ['id', 'name'] }) ?? []).map(row => ({ ...row, id: String(row.id) })) : []; },
    /** The tab Facts as it is now. */
    async facts() { const id = await sheetId(), cells = await google.read(id, 'facts'); return cells.length ? fromCells('facts', cells, { needs: ['name', 'field'] }) : []; },
    async answers() { const id = await sheetId(), cells = await google.read(id, 'answers'); return cells.length ? fromCells('answers', cells, { needs: ['name', 'side'] }) : []; },
    async mark(ids, word) {
      const id = await sheetId(), cells = await google.read(id, 'inbox'), column = (cells[0] ?? []).findIndex(text => text === TABS.inbox.columns.find(([field]) => field === 'state')[1]); if (column < 0) return;
      for (const row of fromCells('inbox', cells) ?? []) if (ids.includes(String(row.id))) await google.write(id, 'inbox', letterOf(column) + row.line, word);
    },
    sheetId,
  };
}
