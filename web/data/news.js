/**
 * Market headlines. Every story shows its publisher and time and opens the
 * publisher's own page. Nothing but the headline, link and time is kept.
 */
import { IST_OFFSET_MS } from '../refresh/nseClock.js';
import { archiveFile } from '../../shared/config/publicStore.js';
import { cleanTitle, isOffTopic, topicsOf } from '../../db-jobs/public/jobs/words/headline.js';
import { getJson } from './http.js';
import { stockWords } from './nseNames.js';

const HOUR = 3_600_000;
const KEEP_HOURS = 72;
const KEEP_PER_FEED = 40, KEEP_FROM_ARCHIVE = 120;

const PUBLISHERS = Object.freeze({
  'business-standard.com': 'Business Standard', 'thehindu.com': 'The Hindu', 'thehindubusinessline.com': 'BusinessLine',
  'ndtvprofit.com': 'NDTV Profit', 'livemint.com': 'Mint', 'rbi.org.in': 'RBI', 'sebi.gov.in': 'SEBI',
  'pib.gov.in': 'PIB', 'bbc.co.uk': 'BBC', 'bbc.com': 'BBC', 'financialexpress.com': 'Financial Express',
  'reuters.com': 'Reuters', 'moneycontrol.com': 'Moneycontrol', 'economictimes.indiatimes.com': 'Economic Times',
});
const OFFICIAL_HOSTS = ['rbi.org.in', 'sebi.gov.in', 'pib.gov.in'];
/** Their own rules forbid showing their feed on another site. What the open archive lists may be shown. */
const LEFT_OUT = ['cnbctv18.com', 'economictimes.indiatimes.com', 'moneycontrol.com'];

const hostMatch = (host, list) => list.find(name => host === name || host.endsWith('.' + name));

function story(rawTitle, rawUrl, at, now, publisher, archive = false) {
  const title = cleanTitle(rawTitle);
  let url;
  try { url = new URL(String(rawUrl)); } catch { return null; }
  if (!title || url.protocol !== 'https:' || !Number.isFinite(at) || at > now + HOUR || at < now - KEEP_HOURS * HOUR) return null;
  if (!archive && hostMatch(url.hostname, LEFT_OUT)) return null;
  const known = hostMatch(url.hostname, Object.keys(PUBLISHERS));
  return {
    title, url: url.href, at, publisher: known ? PUBLISHERS[known] : publisher || url.hostname.replace(/^www\./, ''),
    ...(hostMatch(url.hostname, OFFICIAL_HOSTS) ? { official: true } : {}),
  };
}

const merge = (held, rows, now, most = KEEP_PER_FEED) => {
  // A feed that sends only old stories has stopped, even if older ones are still held.
  if (!rows.length) throw new Error('sent no recent stories');
  const byUrl = new Map();
  for (const row of [...(held?.items ?? []), ...rows]) if (row && row.at >= now - KEEP_HOURS * HOUR) byUrl.set(row.url, row);
  return { items: [...byUrl.values()].sort((a, b) => b.at - a.at).slice(0, most) };
};

/**
 * Browsers cannot read most publishers' feeds directly, so a public converter
 * reads them for us. Feedr reads the feed when asked. rss2json may be 3 hours
 * behind. Both give UTC, but RBI's feed has no zone and is in India time.
 */
const readRows = (rows, now, held, india) => merge(held, rows
  .map(([title, link, at]) => story(title, link, at - (india ? IST_OFFSET_MS : 0), now)).filter(Boolean), now);

export function parseFeedr(payload, { now, held = null, india = false } = {}) {
  const entries = payload?.responseData?.feed?.entries;
  if (payload?.responseStatus !== 200 || !Array.isArray(entries)) throw new Error(String(payload?.responseDetails || 'sent an unexpected reply').slice(0, 120));
  return readRows(entries.map(item => [item?.title, item?.link, Date.parse(item?.publishedDate)]), now, held, india);
}

export function parseConvertedFeed(payload, { now, held = null, india = false } = {}) {
  if (payload?.status !== 'ok' || !Array.isArray(payload.items)) throw new Error(String(payload?.message || 'sent an unexpected reply').slice(0, 120));
  return readRows(payload.items.map(item => {
    const time = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(item?.pubDate ?? '');
    return [item?.title, item?.link, time ? Date.parse(`${time[1]}T${time[2]}Z`) : NaN];
  }), now, held, india);
}

export function parseArchive(payload, { now, held = null } = {}) {
  if (payload?.format !== 'market-db-news-v1' || !Array.isArray(payload.items)) throw new Error('sent an unexpected reply');
  return merge(held, payload.items.map(row => story(row?.title, row?.url, Date.parse(row?.at), now, row?.site, true)).filter(Boolean), now, KEEP_FROM_ARCHIVE);
}

const OFFICES = { 'Reserve Bank of India': 'RBI', 'Ministry of Finance': 'Finance Ministry', 'Ministry of Statistics and Programme Implementation': 'Statistics Ministry' };
const OFFICIAL_DAYS = 45;
export function parseOfficial(payload, { now } = {}) {
  if (payload?.format !== 'market-db-official-v1' || !Array.isArray(payload.items)) throw new Error('sent an unexpected reply');
  const items = payload.items.map(row => {
    const at = Date.parse(row?.day + 'T00:00:00Z') - IST_OFFSET_MS, title = cleanTitle(row?.title); let url; try { url = new URL(row.url); } catch { return null; }
    if (!title || !Object.hasOwn(OFFICES, row.office) || url.protocol !== 'https:' || !hostMatch(url.hostname, OFFICIAL_HOSTS) || !(at <= now && at > now - OFFICIAL_DAYS * 24 * HOUR)) return null;
    return { title, url: url.href, day: row.day, at, publisher: OFFICES[row.office], official: true };
  }).filter(Boolean).sort((a, b) => b.at - a.at);
  if (!items.length) throw new Error('has no recent release');
  return { items };
}

export const FEEDS = Object.freeze({
  pulse: { label: 'Pulse by Zerodha', url: 'https://pulse.zerodha.com/feed.php' },
  mint: { label: 'Mint', url: 'https://www.livemint.com/rss/markets' },
  line: { label: 'BusinessLine', url: 'https://www.thehindubusinessline.com/markets/feeder/default.rss' },
  rbi: { label: 'RBI', url: 'https://www.rbi.org.in/pressreleases_rss.xml', india: true },
});

export const feedSources = name => {
  const { label, url, india } = FEEDS[name], id = 'news-' + name, feed = encodeURIComponent(url);
  return [
    { id, label, provider: 'feedr', load: async ({ signal, now, held }) =>
      parseFeedr(await getJson(id, `https://www.feedrapp.info/api/?num=30&q=${feed}`, signal), { now, held, india }) },
    { id: id + '-2', label: label + ', second route', provider: 'rss2json', load: async ({ signal, now, held }) =>
      parseConvertedFeed(await getJson(id, `https://api.rss2json.com/v1/api.json?rss_url=${feed}`, signal), { now, held, india }) },
  ];
};
/** The open archive, renewed every three hours. It also stands in for a feed that is down. */
export const archiveSource = {
  id: 'market-db', label: 'Market_DB, news', timeoutMs: 15_000,
  load: async ({ signal, now, held }) => parseArchive(await getJson('market-db', archiveFile('news/latest.json'), signal), { now, held }),
};
export const officialSource = {
  id: 'market-db-official', label: 'Market_DB, official releases',
  load: async ({ signal, now }) => parseOfficial(await getJson('market-db', archiveFile('official/latest.json'), signal), { now }),
};

const STOP = new Set('a an the of to in on for at by with from and or is are as be its it after over up down says today live amid may new vs how why what'.split(' '));
const words = title => new Set(title.toLowerCase().replace(/[^\p{L}\p{N}%.]+/gu, ' ').split(' ').filter(word => word.length > 1 && !STOP.has(word)));

/** Joins several feeds: newest first, one line per story, off-topic items counted but not shown. */
export function joinStories(feeds, now) {
  const all = new Map();
  let hidden = 0;
  for (const item of feeds.flatMap(feed => feed?.items ?? [])) {
    if (all.has(item.url)) continue;
    if (isOffTopic(item)) { hidden += 1; continue; }
    all.set(item.url, item);
  }
  const groups = [];
  for (const item of [...all.values()].filter(row => row.at <= now + HOUR).sort((a, b) => b.at - a.at)) {
    const mine = words(item.title);
    const match = groups.find(group => {
      // Two alike headlines from one outlet are two stories.
      if ([group, ...group.also].some(row => row.publisher === item.publisher)) return false;
      let shared = 0;
      for (const word of mine) if (group.words.has(word)) shared += 1;
      const smaller = Math.min(mine.size, group.words.size);
      return smaller >= 4 && shared / smaller >= 0.6;
    });
    if (match) match.also.push({ publisher: item.publisher, url: item.url });
    else groups.push({ ...item, topics: topicsOf(item), words: mine, also: [] });
  }
  for (const group of groups) delete group.words;
  return { stories: groups, hidden };
}

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches headlines that name a stock on the reader's list, or the house of one of their funds. */
export function mineMatcher(symbolKeys = [], fundNames = []) {
  const names = [
    ...symbolKeys.map(key => String(key).split(':').at(-1)).flatMap(symbol => [symbol, ...stockWords(symbol)]),
    ...fundNames.filter(Boolean).map(name => name.split(/\s+(?=(?:flexi|small|mid|large|multi|nifty|focused|value|elss|index|liquid|balanced|bluechip)\b)/i)[0]).filter(name => name.includes(' ')),
  ].filter(name => name.length > 1);
  if (!names.length) return () => false;
  // Short names such as LT or BEL must match in capitals.
  const short = names.filter(name => name.length <= 4), long = names.filter(name => name.length > 4);
  const test = (list, flags) => (list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'u' + flags) : null);
  const patterns = [test(short, ''), test(long, 'i')].filter(Boolean);
  return title => patterns.some(pattern => pattern.test(title));
}
