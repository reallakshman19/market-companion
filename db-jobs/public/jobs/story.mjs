/** One line of the archive, made from a headline and its link. Everything else is worked out here, always in the same way. */
import crypto from 'node:crypto';
import { cleanTitle, eventsOf, isOffTopic, topicsOf, withoutOutlet } from './words/headline.js';
import { companiesIn, fundsIn } from './words/match.js';
import { toneOf } from './words/tone.js';
import { storyProblem } from './check.mjs';
import { inMoneyPages, isOfficial, siteOf } from './outlets.mjs';

export const INDIA = 5.5 * 3_600_000;
export const dayOf = at => new Date(at + INDIA).toISOString().slice(0, 10);
const timeOf = at => new Date(at + INDIA).toISOString().slice(0, 16) + '+05:30';

/** The same page always has the same address here, without tracking parts. */
export function plainUrl(raw) {
  const url = new URL(String(raw).trim());
  if (!/^https?:$/.test(url.protocol)) throw new Error('not a web page');
  url.protocol = 'https:'; url.hash = ''; url.username = ''; url.password = '';
  for (const name of [...url.searchParams.keys()]) if (!/^(?:id|prid|article|articleid|newsid|p|storyid|lang|reg)$/i.test(name)) url.searchParams.delete(name);
  url.pathname = url.pathname.replace(/\/amp(?:\/|$)/, '/').replace(/\/{2,}/g, '/');
  return url.href;
}
export const recordId = url => 'n' + crypto.createHash('sha1').update(new URL(url).hostname.replace(/^www\./, '') + new URL(url).pathname.replace(/\/$/, '') + new URL(url).search).digest('hex').slice(0, 10);

/** Null when it isn't about markets, money, a company of the list or a fund house. */
export function makeStory({ title: raw, url: address, at, articleTone = null }) {
  let url; try { url = plainUrl(address); } catch { return null; }
  const title = withoutOutlet(cleanTitle(raw)), site = siteOf(url);
  if (title.length < 15 || !/\p{L}{3}/u.test(title) || url.length > 500 || new URL(url).pathname.length < 5) return null;
  if (isOffTopic({ title, url })) return null;
  const companies = companiesIn(title), funds = fundsIn(title), topics = topicsOf({ title, url, official: isOfficial(site) });
  if (!companies.length && !funds.length && !isOfficial(site) && !(topics.length && inMoneyPages(site, url))) return null;
  // Other pages name a company in passing. There it counts only among business news or with a word about money.
  if ((companies.length || funds.length) && !topics.length && !inMoneyPages(site, url) && !eventsOf(title).length) return null;
  const events = companies.length ? eventsOf(title) : [];
  const story = {
    id: recordId(url), at: timeOf(at), title, site, url, ...(companies.length ? { companies } : {}), ...(funds.length ? { funds } : {}),
    ...(topics.length ? { topics } : {}), ...(events.length ? { events } : {}), tone: toneOf(title), ...(articleTone === null ? {} : { article_tone: articleTone }),
  };
  return storyProblem(story) ? null : story;
}
