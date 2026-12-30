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

export function createSync({ log, google, reconcileLocal, onRows = () => {}, now = Date.now }) {
  let running = null, prepared = null;
  /** On another sheet every row has to go out again. */
  function turnTo(id) { if (log.state().sheet !== id) { log.resend(); log.setState({ sheet: id, wholeAt: 0, lines: 0, lastId: '', headings: null, altered: [], gone: [] }); } return id; }
  // Two devices that start at the same moment can both make a sheet. The oldest is the one that counts.
  async function start() { const found = await google.find(); if (found) return turnTo(found); const made = await google.create(); return turnTo(await google.find() ?? made); }
  const sheetId = async () => log.state().sheet ?? start();
  /** Once in a while: is this still the sheet that counts? */
  async function verify(id) {
    const found = await google.find(); if (found) return turnTo(found);
    await google.prepare(id); throw new Error('The Google Sheet is in the trash of your Drive. Put it back there. If you delete it for good, the app makes a new one');
  }
  /** Read headings and rows together. Moving columns can leave the last ID unchanged. */
  async function readBook(id) {
    const cells = await google.read(id, 'book'), rows = cells.length ? fromCells('book', cells, { needs: ['id', 'made', 'act'] }) : null;
    if (!rows) throw new Error('The headings of the tab Book are gone. Bring them back with File > Version history in Google Sheets');
    checkHeadings('book', cells[0]);
    return { rows, headings: cells[0], lines: cells.length };
  }
  async function once({ whole = false } = {}) {
    const previous = log.state().exchange;
    const started = now(), interrupted = previous?.phase === 'Reading' || previous?.phase === 'Sending';
    const retries = interrupted || previous?.phase === 'Failed' ? (previous.retries ?? 0) + 1 : 0;
    const phase = (name, pending = 0) => log.setState({ exchange: { phase: name, started, retries, pending } });
    phase('Reading');
    let id = await sheetId(); if (whole) id = await verify(id);
    if (prepared !== id) { await google.prepare(id); prepared = id; }
    const seen = await readBook(id), mine = new Map(log.all().map(row => [row.id, row])), fresh = [], altered = [], met = new Set();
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
      if (met.has(row.id)) continue;
      const kept = mine.get(row.id); met.add(row.id);
      if (!kept) fresh.push(row);
      else if (kept.made !== row.made || kept.replaces !== row.replaces || sayingOf(kept) !== sayingOf(row)) altered.push({ mine: kept, theirs: row });
    }
    const unresolved = [...new Map(review.map(row => [JSON.stringify(row), row])).values()];
    log.setState({ review: unresolved });
    for (const row of unresolved) held.add(row.id);
    const aliases = reconcileLocal?.(seen.rows, held) ?? 0;
    const matched = [...met].filter(each => mine.has(each) && !held.has(each) && !altered.some(a => a.mine.id === each));
    const pending = new Set(log.unsent().map(row => row.id));
    const found = matched.filter(each => pending.has(each));
    const recovered = found.length;
    log.sent(matched, { found, started, retries });
    // What came in is taken into the book first, so that a trade both sides have is known before anything goes out.
    if (fresh.length) {
      if (log.receive) await log.receive(fresh, onRows);
      else { log.add(fresh, true); await onRows(fresh); }
    }
    // On a full look, a row that was there once and isn't any more was deleted by hand.
    const gone = [...mine.values()].filter(row => row.sent && !met.has(row.id) && !held.has(row.id));
    // A Book read does not verify which Drive file is canonical. Keep the periodic identity check due.
    log.setState({ headings: seen.headings, lines: seen.lines, lastId: seen.rows.at(-1)?.id ?? '',
      altered: altered.map(item => item.mine.id), gone: gone.map(row => row.id), ...(whole ? { wholeAt: now() } : {}) });
    const waiting = log.unsent().filter(row => !held.has(row.id) && !met.has(row.id));
    for (let at = 0; at < waiting.length; at += BATCH) { const part = waiting.slice(at, at + BATCH); phase('Sending', part.length); await google.append(id, 'book', part, seen.headings); log.sent(part.map(row => row.id)); }
    const at = now();
    log.setState({ at, exchange: { phase: 'Complete', started, retries, pending: 0 }, receipt: { at, recovered, aliases, came: fresh.length, went: waiting.length }, error: null });
    return { review: unresolved.length, came: fresh.length, went: waiting.length, altered: altered.length, gone: gone.length };
  }
  return {
    /** One at a time. A second call waits for the first and gets the same answer. */
    run(options) { running ??= once(options).catch(error => { if (error.status !== 404 || !log.state().sheet) throw error; turnTo(null); return once(options); }).catch(error => { log.setState({ error: error.message, exchange: { ...log.state().exchange, phase: 'Failed' } }); throw error; }).finally(() => { running = null; }); return running; },
    /** Puts back what was changed or deleted in the sheet by hand, from the copy here. */
    async putBack(receipt) {
      const id = await sheetId(), cells = await google.read(id, 'book'), rows = fromCells('book', cells) ?? [], mine = new Map(log.all().map(row => [row.id, row])), { altered = [], gone = [] } = log.state(), at = new Map(rows.map(row => [row.id, row.line]));
      const headings = checkHeadings('book', cells[0]); let count = 0;
      const selected = each => receipt === undefined || each === receipt;
      const repaired = new Set();
      for (const each of altered.filter(selected)) if (mine.has(each) && at.has(each)) {
        const matches = rows.filter(row => row.id === each);
        const reviewed = log.state().review?.find(row => row.id === each && row.line);
        if (matches.length !== 1 || (reviewed && conflictingIds([reviewed, ...matches]).size)) {
          throw new Error('The sheet changed again. Sync before repairing this receipt.');
        }
        repaired.add(each);
        await google.writeRow(id, 'book', at.get(each), mine.get(each), headings); count += 1; }
      const lost = gone.filter(selected).filter(each => mine.has(each) && !at.has(each)).map(each => mine.get(each)); if (lost.length) { await google.append(id, 'book', lost, headings); count += lost.length; }
      for (const row of lost) repaired.add(row.id);
      log.setState({ altered: altered.filter(id => !repaired.has(id)), gone: gone.filter(id => !repaired.has(id)),
        review: (log.state().review ?? []).filter(row => !repaired.has(row.id)) });
      return count;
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
