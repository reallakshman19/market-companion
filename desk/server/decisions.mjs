/** Immutable local record. The compact ranks table is only a current-day projection. */
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ends } from '../../shared/rank/formula.js';
import { dayText, istDate } from './clock.mjs';

export function freezeRun(store, state, trigger) {
  const { rows, weights, day, at, funds, inputs, notes, newsDays, announcedSince } = state;
  const held = new Set(rows.filter(row => row.held).map(row => row.id));
  const { buy, sell, review } = ends(rows, held, weights);
  const pick = row => ({ key: row.id, symbol: row.symbol, points: row.total });
  const snapshot = JSON.stringify({ version: 1, day, weights, rows, funds, inputs: [...inputs], notes, newsDays, announcedSince });
  const digest = createHash('sha256').update(snapshot).digest('hex');
  const previous = store.doc('rankingHistory', 'latest');
  if (previous?.digest === digest && previous.known === istDate(at)) return previous.run;
  const run = String(at) + '-' + digest.slice(0, 12) + '-' + ((previous?.sequence ?? 0) + 1);
  const info = { run, day, at, known: istDate(at), trigger, digest, sequence: (previous?.sequence ?? 0) + 1,
    ranked: rows.filter(row => row.ranked).length, total: rows.length, floor: weights.sell,
    buy: buy.map(pick), sell: sell.map(pick), ...(review.length && { review: review.map(pick) }) };
  store.putDoc('rankPayload', run, { compressed: gzipSync(snapshot).toString('base64') });
  store.putDoc('rankRun', run, info);
  store.putDoc('rankingHistory', 'latest', info);
  return run;
}
// Historical answers are graded against the saved lists, including runs before Review existed.
export function savedSide(info, key) {
  return ['buy', 'sell', 'review'].find(side => info[side]?.some(pick => pick.key === key)) ?? 'none';
}
export function snapshotOf(store, run) {
  const info = store.doc('rankRun', run), data = store.doc('rankPayload', run);
  if (!data || !info) throw Object.assign(new Error('No saved ranking for this version'), { status: 404 });
  const text = gunzipSync(Buffer.from(data.compressed, 'base64')).toString();
  if (createHash('sha256').update(text).digest('hex') !== info.digest) throw new Error('The saved ranking failed its integrity check');
  return { ...info, ...JSON.parse(text) };
}
export function closeInfo(stats, expected, tone, ready, sector, sectorReady) {
  return { closeDay: stats?.day ? dayText(stats.day) : null, expected, bars: stats?.count ?? 0,
    source: stats?.source ?? 'Local history', fetched: stats?.fetched ?? null,
    headlines: tone?.count ?? 0, sectorStories: sector?.unique ?? 0, sectorHeadlines: sector?.count ?? 0,
    support: !ready ? 'News unavailable' : tone?.count ? 'Observed' : 'No matching headlines',
    sectorReady };
}
