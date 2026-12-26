/** The archive's files. Everything but news/ and official/ is worked out from those two again, so it can't drift away from them. */
import fs from 'node:fs';
import path from 'node:path';
import { storyProblem } from './check.mjs';
import { COMPANIES, FUND_HOUSES } from './words/match.js';
import { outletName } from './outlets.mjs';

const DAY = 86_400_000;
export const fileOf = symbol => symbol.replace(/&/g, '_');
const newsFile = day => `news/${day.slice(0, 4)}/${day}.jsonl`;
const before = (day, days) => new Date(Date.parse(day) - days * DAY).toISOString().slice(0, 10);
const average = list => (list.length ? (list.reduce((sum, value) => sum + value, 0) / list.length).toFixed(2) : '');
const lines = rows => rows.map(row => JSON.stringify(row)).join('\n') + '\n';
const csv = rows => rows.map(row => row.join(',')).join('\n') + '\n';
const readLines = text => text.split('\n').filter(Boolean).map(line => JSON.parse(line));
const sameTitle = title => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function openBook(root) {
  const at = name => path.join(root, name);
  const read = name => (fs.existsSync(at(name)) ? fs.readFileSync(at(name), 'utf8') : null);
  const days = new Map(), ids = new Set(), releases = new Map(), touched = new Set();
  for (const year of fs.existsSync(at('news')) ? fs.readdirSync(at('news')).filter(name => /^\d{4}$/.test(name)).sort() : []) {
    for (const name of fs.readdirSync(at(`news/${year}`)).filter(file => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(file)).sort()) {
      const rows = readLines(read(`news/${year}/${name}`)); days.set(name.slice(0, 10), rows); for (const row of rows) ids.add(row.id);
    }
  }
  for (const name of fs.existsSync(at('official')) ? fs.readdirSync(at('official')).filter(file => /^releases-\d{4}\.jsonl$/.test(file)) : []) for (const row of readLines(read('official/' + name))) releases.set(row.id, row);
  const coverage = new Map((read('coverage.csv') ?? '').split('\n').slice(1).filter(Boolean).map(line => { const [day, , until, missing, absent] = line.split(','); return [day, { until, missing: missing.split(' ').filter(Boolean), absent: absent.split(' ').filter(Boolean) }]; }));

  return {
    days, releases, coverage,
    /** How many were new. A page counts once, on the day it was first seen. */
    add(stories) {
      let fresh = 0;
      for (const story of stories) {
        if (storyProblem(story)) continue;
        const day = story.at.slice(0, 10), rows = days.get(day) ?? [];
        if (ids.has(story.id) || rows.some(row => row.site === story.site && sameTitle(row.title) === sameTitle(story.title))) continue;
        ids.add(story.id); rows.push(story); days.set(day, rows); touched.add(day); fresh += 1;
      }
      return fresh;
    },
    addReleases(rows) { let fresh = 0; for (const row of rows) if (!releases.has(row.id)) { releases.set(row.id, row); fresh += 1; } return fresh; },
    /** Writes what changed and returns the names. `tables` may lack a source that didn't answer: its last table stays. */
    write(tables = {}) {
      const files = new Map(), sorted = [...days.keys()].sort();
      for (const day of touched) files.set(newsFile(day), lines(days.get(day).sort((a, b) => (a.at + a.id < b.at + b.id ? -1 : 1))));
      const all = sorted.flatMap(day => days.get(day).map(row => ({ ...row, day }))), last = sorted.at(-1);
      if (last) for (const [name, text] of derive(all, last)) files.set(name, text);
      const official = [...releases.values()].sort((a, b) => (a.day + a.id < b.day + b.id ? -1 : 1));
      for (const year of new Set(official.map(row => row.day.slice(0, 4)))) files.set(`official/releases-${year}.jsonl`, lines(official.filter(row => row.day.startsWith(year))));
      if (official.length) files.set('official/latest.json', JSON.stringify({ format: 'market-db-official-v1', items: official.slice(-60).reverse() }, null, 1) + '\n');
      if (tables.rates?.length) files.set('official/policy-rates.csv', csv([['date', 'area', 'rate_percent'], ...tables.rates]));
      if (tables.inflation?.length) files.set('official/inflation.csv', csv([['year', 'country', 'consumer_prices_change_percent'], ...tables.inflation]));
      if (coverage.size) files.set('coverage.csv', csv([['date', 'quarters_read', 'read_until', 'missing', 'never_published'], ...[...coverage.keys()].sort().map(day => { const entry = coverage.get(day); return [day, readCount(entry), entry.until, entry.missing.join(' '), entry.absent.join(' ')]; })]));
      const changed = [];
      for (const [name, text] of files) if (read(name) !== text) { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), text); changed.push(name); }
      return changed;
    },
  };
}
const quarterIndex = time => { const [hour, minute] = time.split(':').map(Number); return hour * 4 + minute / 15; };
export const readCount = entry => quarterIndex(entry.until) + 1 - entry.missing.length - entry.absent.length;

/** Every file that follows from the stories. */
export function derive(all, last) {
  const files = new Map(), since = before(last, 89), link = row => `[${row.title.replace(/[[\]|]/g, ' ')}](${row.url.replace(/[()]/g, mark => (mark === '(' ? '%28' : '%29'))})`;
  // The same headline in several outlets counts once a day.
  const seen = new Set(), once = all.filter(row => { const key = row.day + sameTitle(row.title); if (seen.has(key)) return false; seen.add(key); return true; });
  const group = (rows, keyOf) => { const found = new Map(); for (const row of rows) for (const key of keyOf(row)) found.set(key, [...(found.get(key) ?? []), row]); return found; };
  const mood = rows => [rows.length, rows.filter(row => row.tone > 0).length, rows.filter(row => row.tone < 0).length, average(rows.map(row => row.tone)), average(rows.map(row => row.article_tone).filter(Number.isFinite))];
  const HEAD = ['stories', 'good', 'bad', 'tone', 'article_tone'];

  files.set('mood/market.csv', csv([['date', ...HEAD], ...[...group(once, row => [row.day])].sort().map(([day, rows]) => [day, ...mood(rows)])]));
  const sectorOf = new Map(COMPANIES.map(row => [row.symbol, row.group]));
  const bySector = group(once, row => [...new Set((row.companies ?? []).map(symbol => sectorOf.get(symbol)).filter(Boolean))].map(sector => `${row.day},${sector}`));
  files.set('mood/sectors.csv', csv([['date', 'sector', ...HEAD], ...[...bySector.keys()].sort().map(key => [key, ...mood(bySector.get(key))])]));
  const byCompanyDay = group(once, row => (row.companies ?? []).map(symbol => `${row.day},${symbol}`)), months = new Set(all.map(row => row.day.slice(0, 7)));
  for (const month of months) files.set(`mood/companies-${month}.csv`, csv([['date', 'symbol', ...HEAD], ...[...byCompanyDay.keys()].filter(key => key.startsWith(month)).sort().map(key => [key, ...mood(byCompanyDay.get(key))])]));

  const newest = [...once].sort((a, b) => (a.at + a.id < b.at + b.id ? 1 : -1));
  files.set('news/latest.json', JSON.stringify({ format: 'market-db-news-v1', items: newest.filter(row => row.day >= before(last, 2)).slice(0, 200).map(({ id, at, title, url, site, companies, tone }) => ({ id, at, title, url, site: outletName(site), ...(companies ? { companies } : {}), tone })) }, null, 1) + '\n');

  const page = (title, about, rows) => {
    const byMonth = [...group(rows, row => [row.day.slice(0, 7)])].sort().reverse().slice(0, 24), events = rows.filter(row => row.events?.length).slice(0, 40);
    const table = (list, extra) => ['| Date | Tone | Headline | Outlet |' + (extra ? ' About |' : '') + ' Record |', '|---|---|---|---|' + (extra ? '---|' : '') + '---|', ...list.map(row => `| ${row.day} | ${row.tone} | ${link(row)} | ${outletName(row.site)} |${extra ? ` ${row.events.join(', ')} |` : ''} ${row.id} |`)];
    return [`# ${title}`, '', about, '', '## Tone by month', '', '| Month | Stories | Good | Bad | Average tone |', '|---|---|---|---|---|', ...byMonth.map(([month, list]) => `| ${month} | ${mood(list).slice(0, 4).join(' | ')} |`), '',
      ...(events.length ? ['## Company events', '', ...table(events, true), ''] : []), '## Newest headlines', '', ...table(rows.slice(0, 60), false), ''].join('\n');
  };
  const NOTE = 'Headlines that name it, newest first. Tone runs from -3 (bad) to 3 (good) and is counted from the words. [What the columns mean](../README.md)';
  const byCompany = group(newest, row => row.companies ?? []), byHouse = group(newest, row => row.funds ?? []);
  for (const { symbol, name, group: sector } of COMPANIES) { const rows = byCompany.get(symbol); if (rows) files.set(`companies/${fileOf(symbol)}.md`, page(`${name} (${symbol})`, `Listed on NSE. ${sector}. ${NOTE}`, rows)); }
  for (const { id, name } of FUND_HOUSES) { const rows = byHouse.get(id); if (rows) files.set(`funds/${id}.md`, page(name, NOTE, rows)); }
  const recent = rows => (rows ?? []).filter(row => row.day >= since), row = (name, file, rows) => `| ${rows ? `[${name}](${file})` : name} | ${recent(rows).length} | ${average(recent(rows).map(item => item.tone)) || '-'} |`;
  files.set('companies/README.md', ['# Companies', '', `${COMPANIES.length} companies, always the same list. Stories and average tone cover the 90 days up to ${last}. A company without a link has had no headline yet.`, '', '| Company | Stories | Tone |', '|---|---|---|', ...COMPANIES.map(item => row(`${item.name} (${item.symbol})`, `${encodeURIComponent(fileOf(item.symbol))}.md`, byCompany.get(item.symbol))), ''].join('\n'));
  files.set('funds/README.md', ['# Fund houses', '', `Stories and average tone cover the 90 days up to ${last}.`, '', '| Fund house | Stories | Tone |', '|---|---|---|', ...FUND_HOUSES.map(item => row(item.name, `${item.id}.md`, byHouse.get(item.id))), ''].join('\n'));
  return files;
}
