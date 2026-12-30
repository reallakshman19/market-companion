import {issuerMention} from '../../shared/rank/context.js';
import { events } from '../../shared/rank/events.js';
/**
 * News for the ranking: the days of Market_DB, the public archive, kept here for good. Where a day is missing there, the headlines
 * this program reads itself step in, with the tone counted from the same words.
 */
import { archiveFile } from '../../shared/config/publicStore.js';
import { COMPANIES, companiesIn } from '../../db-jobs/public/jobs/words/match.js';
import { toneOf } from '../../db-jobs/public/jobs/words/tone.js';
import { addDays, dayNumber, istDate } from './clock.mjs';
import { request, SourceError } from './net.mjs';

const DAYS = 30, alike = title => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), wellFormed = row => /^n[0-9a-f]{10}$/.test(row?.id ?? '') && typeof row.title === 'string' && /^https:\/\//.test(row.url ?? '') && Number.isInteger(row.tone) && Math.abs(row.tone) <= 3;
/** Few headlines say little, so their average is pulled towards 0. */
const pulled = (tones, by) => tones.reduce((sum, value) => sum + value, 0) / (tones.length + by);

export function createArchive({ store, clock, health, fetchImpl = fetch }) {
  const done = () => store.doc('progress', 'archive')?.days ?? {}, lastDays = () => Array.from({ length: DAYS }, (_, back) => addDays(clock.today(), -back));
  /** A finished day is asked for once. Today and yesterday can still grow. */
  async function refresh() {
    const days = { ...done() }; let fresh = 0, failed = null;
    for (const day of lastDays()) {
      if (days[day] === 'whole') continue; let reply;
      try { reply = await request(archiveFile(`news/${day.slice(0, 4)}/${day}.jsonl`), { fetchImpl, maxBytes: 8 * 1024 * 1024 }); if (![200, 404].includes(reply.status)) throw new SourceError('Market_DB answered ' + reply.status); }
      catch (error) { failed = error; health.failed('archive', error); break; }
      if (reply.status === 404) { delete days[day]; continue; }
      const rows = reply.bytes.toString('utf8').split('\n').flatMap(line => { try { const row = JSON.parse(line); return wellFormed(row) ? [row] : []; } catch { return []; } }); if (!rows.length) continue;
      store.together(() => { for (const row of rows) fresh += store.run('INSERT OR IGNORE INTO archive VALUES (?,?,?,?,?,?,?)', row.id, dayNumber(day), row.title.slice(0, 300), String(row.site ?? '').slice(0, 80), row.url.slice(0, 500), row.tone, (Array.isArray(row.companies) ? row.companies : []).join(',')).changes; });
      days[day] = day < addDays(clock.today(), -1) ? 'whole' : 'growing';
    }
    if (!failed) health.ok('archive'); store.putDoc('progress', 'archive', { days: Object.fromEntries(Object.entries(days).filter(([day]) => day >= addDays(clock.today(), -DAYS - 5))) });
    if (failed) throw failed; return `${Object.keys(days).length} days there, ${fresh} new headlines`;
  }
  /** Headlines of 30 days by symbol. The same headline counts once a day, however many outlets carry it. */
  function stories() {
    const since = addDays(clock.today(), 1 - DAYS), days = done(), out = [], seen = new Set(), add = row => { const id = row.day + alike(row.title); if (!row.companies.length || seen.has(id)) return; seen.add(id); out.push(row); }, covered = new Set(Object.keys(days).filter(day => day >= since));
    for (const row of store.all('SELECT * FROM archive WHERE day>=? AND day<=? ORDER BY day,id', dayNumber(since), dayNumber(clock.today()))) add({ ...row, from: 'Market_DB', companies: row.companies.split(',').filter(Boolean) });
    for (const row of store.all('SELECT id,t,title,url,source FROM news WHERE t>=? ORDER BY t,id', Date.parse(since + 'T00:00:00+05:30'))) { const day = istDate(row.t); if (days[day] || day > clock.today()) continue; covered.add(day); add({ id: row.id, day: dayNumber(day), title: row.title, site: row.source, url: row.url, tone: toneOf(row.title), from: 'this PC', companies: companiesIn(row.title) }); }
    return { rows: out, days: covered.size };
  }
  /** { days, bySymbol: Map(symbol, { count, value, rows }), byGroup: Map(group, { count, value }) } */
  function tones() {
    const { rows, days } = stories(), bySymbol = new Map(), byGroup = new Map(), groups = new Map(COMPANIES.map(row => [row.symbol, row.group]));
    for (const row of events(rows)) {
      const seen=new Set();
      for (const symbol of new Set(row.companies)) {
        if (!groups.has(symbol)||!issuerMention(symbol,row.title)) continue;
        (bySymbol.get(symbol) ?? bySymbol.set(symbol, []).get(symbol)).push(row);
        const group=groups.get(symbol);
        if (seen.has(group)) continue;
        seen.add(group);
        (byGroup.get(group) ?? byGroup.set(group, []).get(group)).push(row.tone);
      }
    }
    return { days, bySymbol: new Map([...bySymbol].map(([symbol, list]) => [symbol, { count: list.length, value: pulled(list.map(row => row.tone), 3), rows: list.slice(-20).reverse() }])), byGroup: new Map([...byGroup].map(([group, list]) => [group, { unique: list.length, count: list.length, value: pulled(list, 8) }])) };
  }
  return { refresh, tones, companies: COMPANIES };
}
