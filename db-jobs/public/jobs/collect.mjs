/**
 * The regular run: reads what is new, fills gaps of the last days, and writes the files.
 *   node jobs/collect.mjs [--days 3]
 * A backfill reads a stretch of days into one file, and a second step puts such files into the archive:
 *   node jobs/collect.mjs --from 2026-10-01 --to 2026-10-24 --out part.json
 *   node jobs/collect.mjs --add <folder with such files>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBook, readCount } from './book.mjs';
import { readOffices } from './feeds.mjs';
import { QUARTER, readQuarter } from './gdelt.mjs';
import { wantedOutlet } from './outlets.mjs';
import { INDIA, makeStory } from './story.mjs';

const DAY = 86_400_000;
const quartersOf = day => Array.from({ length: 96 }, (_, index) => Date.parse(day) - INDIA + index * QUARTER);
const clock = at => new Date(at + INDIA).toISOString().slice(11, 16);
/** GDELT needs a few minutes to publish a quarter. */
const LATE = 20 * 60_000;
/** A quarter that GDELT still hasn't published after this long never comes. */
const GIVEN_UP = 12 * 3_600_000;

/** Reads the quarters a day still lacks. { stories, entry }: entry says what was read and what is missing. */
export async function readDay(day, known, { now = Date.now(), fetchImpl = fetch, wait, take = 6 } = {}) {
  const due = quartersOf(day).filter(at => at <= now - LATE);
  if (!due.length) return { stories: [], entry: known ?? null };
  const wanted = due.filter(at => !known || clock(at) > known.until || known.missing.includes(clock(at))), stories = [], missing = [], absent = [...(known?.absent ?? [])], queue = [...wanted];
  await Promise.all(Array.from({ length: take }, async () => {
    while (queue.length) {
      const at = queue.shift();
      try {
        const rows = await readQuarter(at, wantedOutlet, { fetchImpl, ...(wait ? { wait } : {}) });
        if (rows) stories.push(...rows.map(makeStory).filter(Boolean)); else (now - at > GIVEN_UP ? absent : missing).push(clock(at));
      } catch { missing.push(clock(at)); }
    }
  }));
  stories.sort((a, b) => (a.at + a.id < b.at + b.id ? -1 : 1));
  return { stories, entry: { until: clock(due.at(-1)), missing: missing.sort(), absent: absent.sort() } };
}
const daysBetween = (from, to) => { const found = []; for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) found.push(new Date(at).toISOString().slice(0, 10)); return found; };

export async function collect(root, { now = Date.now(), days = 3, fetchImpl = fetch, wait, say = console.log } = {}) {
  const book = openBook(root), today = new Date(now + INDIA).toISOString().slice(0, 10), offices = await readOffices({ now, fetchImpl, wait, say });
  let fresh = 0;
  for (const day of daysBetween(new Date(Date.parse(today) - (days - 1) * DAY).toISOString().slice(0, 10), today)) {
    const { stories, entry } = await readDay(day, book.coverage.get(day), { now, fetchImpl, wait });
    if (entry) book.coverage.set(day, entry);
    fresh += book.add(stories);
    if (entry) say(`${day}: ${readCount(entry)} quarters read, ${entry.missing.length} missing, ${entry.absent.length} never published`);
  }
  const releases = book.addReleases(offices.releases), changed = book.write(offices.tables);
  say(`${fresh} new stories, ${releases} new releases, ${changed.length} files changed`);
  return { fresh, releases, changed };
}
export function addParts(root, folder, say = console.log) {
  const book = openBook(root); let fresh = 0;
  for (const name of fs.readdirSync(folder, { recursive: true }).filter(file => file.endsWith('.json')).sort()) for (const [day, { stories, entry }] of Object.entries(JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')))) {
    const known = book.coverage.get(day);
    if (entry && (!known || readCount(entry) > readCount(known))) book.coverage.set(day, entry);
    fresh += book.add(stories);
  }
  const changed = book.write(); say(`${fresh} stories added, ${changed.length} files changed`);
  return { fresh, changed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const option = name => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : null; };
  if (option('add')) addParts('.', option('add'));
  else if (option('from')) {
    const found = {};
    for (const day of daysBetween(option('from'), option('to'))) { found[day] = await readDay(day, null); const { stories, entry } = found[day]; console.log(day, stories.length, 'stories,', entry ? readCount(entry) : 0, 'quarters'); }
    fs.writeFileSync(option('out'), JSON.stringify(found));
  } else await collect('.', { days: Number(option('days') ?? 3) });
}
