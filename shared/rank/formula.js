/**
 * The owner's formula. It gives every company the same arithmetic: no clock, no chance and no opinion, so the same data always
 * gives the same list. Stored data earns up to 70 points, facts from the web up to 30, and memory none.
 *
 * Each measure is worth nothing at `bad`, everything at `good`, and a share of it in between. A measure that is missing
 * counts as the middle, and lowers `data`. Below `ranked` percent of the data a company gets no place.
 */
import { byConcern, isLender, NO_VIEW, safetyOf } from './lenders.js';

export const START_WEIGHTS = Object.freeze({ business: 25, price: 15, trend: 10, events: 10, news: 10, web: 30, ranked: 75, sell: 55 });
export const PART_NAMES = Object.freeze({ business: 'Business', price: 'Price', trend: 'Trend and risk', events: 'Events', news: 'News', web: 'Facts from the web' });
export const STORED = Object.freeze(['business', 'price', 'trend', 'events', 'news']);

const over = (a, b) => (a > 0 && b > 0 ? a / b : null), pct = (a, b) => (a > 0 && b > 0 ? (a / b - 1) * 100 : null), whole = value => (value === null || value === undefined ? null : value);
const show = (value, digits = 1) => String(Number(value.toFixed(digits))).replace('-', '−'), signed = value => (value > 0 ? '+' : '') + show(value, Math.abs(value) < 10 ? 1 : 0);
const held = (who, value) => (Math.abs(value) < 0.05 ? `${who} hold as much as a year ago` : `${who} hold ${show(Math.abs(value))} points ${value > 0 ? 'more' : 'less'} than a year ago`);
/** [name, part, weight, value, bad, good, words, more]. `more.money`: true only for banks and lenders, false never for them. */
const MEASURES = [
  ['Sales growth, 3 years, a year', 'business', 5, x => whole(x.sales3y), 0, 20, value => `sales ${signed(value)}% a year`],
  ['Profit growth, 3 years, a year', 'business', 5, x => (x.earned < 0 ? -100 : whole(x.profit3y)), 0, 20, (value, x) => (x.earned < 0 ? 'makes a loss' : `profit ${signed(value)}% a year`)],
  ['ROCE', 'business', 6, x => whole(x.roce), 8, 25, value => `earns ${show(value)}% on its capital`, { money: false }],
  ['Operating cash to profit', 'business', 4, x => (x.earned < 0 ? 0 : whole(x.cashToProfit)), 40, 100, value => `${show(value, 0)}% of its profit came in as cash`, { money: false }],
  ['Liabilities to assets', 'business', 5, x => whole(x.liabilityRatio), 80, 35, value => `owes ${show(value, 0)}% of what it has`, { money: false }],
  ['ROE', 'business', 8, x => whole(x.roe), 6, 18, value => `earns ${show(value)}% on its own money`, { money: true }],
  ['ROA', 'business', 7, x => whole(x.roa), 0.4, 2, value => `earns ${show(value)}% on all it lends and owns`, { money: true }],
  ['P/E against its own middle', 'price', 6, x => (x.earned < 0 ? 9 : over(x.pe, x.peMiddle)), 1.4, 0.7, (value, x) => (x.earned < 0 ? 'no P/E, because it makes a loss' : `P/E ${show(x.pe)}, usually ${show(x.peMiddle)}`)],
  ['P/E against its sector', 'price', 5, x => (x.earned < 0 ? 9 : over(x.pe, x.sectorPe)), 1.5, 0.7, (value, x) => (x.earned < 0 ? 'no P/E, because it makes a loss' : `P/E ${show(x.pe)}, its sector ${show(x.sectorPe)}`)],
  ['P/B against its own middle', 'price', 4, x => over(x.pb, x.pbMiddle), 1.4, 0.7, (value, x) => `P/B ${show(x.pb)}, usually ${show(x.pbMiddle)}`],
  ['Price against its 200-day average', 'trend', 3, x => pct(x.close, x.sma200), -15, 15, value => `price ${signed(value)}% from its 200-day average`],
  ['Price in 6 months', 'trend', 3, x => (Number.isFinite(x.month6) ? x.month6 * 100 : null), -15, 25, value => `price ${signed(value)}% in 6 months`],
  ['Distance from the 52-week high', 'trend', 2, x => pct(x.close, x.high52), -40, -5, value => `${show(Math.abs(value), 0)}% below its 52-week high`],
  ['Usual daily range', 'trend', 2, x => (x.atr > 0 && x.close > 0 ? x.atr / x.close * 100 : null), 5, 1.5, value => `moves ${show(value)}% on a usual day`],
  ['Promoters, change in a year', 'events', 2, x => whole(x.promotersChange), -3, 3, value => held('promoters', value)],
  ['Foreign funds, change in a year', 'events', 2, x => whole(x.foreignChange), -4, 4, value => held('foreign funds', value)],
  ['Announcements, 90 days', 'events', 6, x => (x.announced ? x.announced.points : null), -8, 8, (value, x) => x.announced.words || 'no announcement that counts'],
  ['Tone of its headlines, 30 days', 'news', 6, x => (x.tone ? x.tone.value : null), -1, 1, (value, x) => (x.tone.count ? `${x.tone.count} ${x.tone.count === 1 ? 'headline' : 'headlines'}, tone ${signed(value)}` : 'no headline')],
  ['Tone of its business, 30 days', 'news', 4, x => (x.sectorTone ? x.sectorTone.value : null), -1, 1, value => `tone of its business ${signed(value)}`],
].map(([name, part, weight, read, bad, good, words, more = {}]) => Object.freeze({ name, part, weight, read, bad, good, words, ...more }));
export const measuresFor = money => MEASURES.filter(row => row.money === undefined || row.money === Boolean(money));

const clamp = (value, low, high) => Math.min(high, Math.max(low, value)), sum = (list, read) => list.reduce((total, item) => total + read(item), 0);
/** Only numbers the owner may have typed, and never less than nothing. */
export const readWeights = said => Object.fromEntries(Object.entries(START_WEIGHTS).map(([name, start]) => { const value = Number(said?.[name] ?? start); return [name, Number.isFinite(value) && value >= 0 && value <= 100 ? value : start]; }));

/** One company: { points of each part, stored, web, total, data, ranked, measures, missing, good, bad }. `x.web` lists the facts from the web that count. */
export function rate(x, said) {
  const weights = readWeights(said), measures = measuresFor(x.money).map(row => {
    const value = row.read(x), there = value !== null && value !== undefined && Number.isFinite(value), share = there ? clamp((value - row.bad) / (row.good - row.bad), 0, 1) : null;
    return { name: row.name, part: row.part, bad: row.bad, good: row.good, weight: row.weight, value: there ? value : null, share, words: there ? row.words(value, x) : null };
  });
  const parts = {}; let seen = 0;
  for (const part of STORED) { const own = measures.filter(row => row.part === part), all = sum(own, row => row.weight); parts[part] = Math.round(weights[part] * sum(own, row => row.weight * (row.share ?? 0.5)) / all); seen += weights[part] * sum(own.filter(row => row.share !== null), row => row.weight) / all; }
  const most = sum(STORED, part => weights[part]), stored = sum(STORED, part => parts[part]), web = Math.round(clamp(weights.web / 2 + sum(x.web ?? [], row => row.points), 0, weights.web)), data = most ? Math.round(seen / most * 100) : 0;
  const pull = row => row.weight / sum(measures.filter(other => other.part === row.part), other => other.weight) * weights[row.part] * (row.share - 0.5), told = measures.filter(row => row.share !== null).sort((a, b) => pull(b) - pull(a) || a.name.localeCompare(b.name));
  const done = { parts, stored, web, total: stored + web, data, ranked: data >= weights.ranked, measures, missing: measures.filter(row => row.share === null).map(row => row.name), good: told.filter(row => pull(row) > 0).slice(0, 3).map(row => row.words), bad: told.filter(row => pull(row) < 0).slice(-3).reverse().map(row => row.words) };
  if (!x.kind) return done;
  if (NO_VIEW[x.kind]) return { ...done, kind: x.kind, ranked: false, noView: NO_VIEW[x.kind], bad: [NO_VIEW[x.kind], ...done.bad] };
  // The check on a bank moves no points. It only says that a bank is no buy, and first of all that speaks against it.
  const safety = safetyOf(x), blocked = ['fails', 'unchecked'].includes(safety?.state); return { ...done, kind: x.kind, ...(safety && { safety, blocked }), bad: blocked ? [safety.words, ...done.bad] : done.bad };
}
/** Everything rated, the best first. Two with the same points stand in the order of how much is known, then by symbol. */
export function rank(list, said) {
  const rows = list.map(x => ({ id: x.id, symbol: x.symbol, ...rate(x, said) })).sort((a, b) => Number(b.ranked) - Number(a.ranked) || b.total - a.total || b.data - a.data || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  rows.forEach((row, index) => { row.place = row.ranked ? index + 1 : null; }); return rows;
}
/**
 * The two ends of the list: three to look at first, and of what is held those below the line. Nothing stands at both ends.
 * With the sectors switched on, held banks and other lenders below the line go to review.
 */
export function ends(rows, held, said) {
  const { sell } = readWeights(said);
  const ranked = rows.filter(row => row.ranked);
  const low = ranked.filter(row => held.has(row.id) && row.total < sell).reverse();
  return {
    buy: ranked.filter(row => row.total >= sell && !row.blocked).slice(0, 3),
    sell: low.filter(row => !isLender(row.kind)).slice(0, 3),
    review: low.filter(row => isLender(row.kind)).sort(byConcern),
  };
}

/** Funds have a formula of their own, out of 100. `x`: { roll3, roll3Low, place, peers, fall, cost }. */
export const FUND_MEASURES = Object.freeze([
  ['3-year return, average of all starts', 30, x => (Number.isFinite(x.roll3) ? x.roll3 * 100 : null), 6, 18, value => `${show(value)}% a year over 3 years, on average`],
  ['3-year return, worst start', 15, x => (Number.isFinite(x.roll3Low) ? x.roll3Low * 100 : null), -5, 10, value => `${show(value)}% a year from the worst start`],
  ['Place in its category', 25, x => (x.peers > 4 && x.place ? (x.place - 1) / (x.peers - 1) * 100 : null), 100, 0, (value, x) => `place ${x.place} of ${x.peers}`],
  ['Worst fall', 20, x => (Number.isFinite(x.fall) ? x.fall * 100 : null), -55, -15, value => `fell ${show(Math.abs(value), 0)}% at worst`],
  ['Cost', 10, x => whole(x.cost), 2, 0.3, value => `costs ${show(value, 2)}% a year`],
].map(row => Object.freeze(row)));
export function rateFund(x, said) {
  const { ranked } = readWeights(said), rows = FUND_MEASURES.map(([name, weight, read, bad, good, words]) => { const value = read(x), there = value !== null && Number.isFinite(value), share = there ? clamp((value - bad) / (good - bad), 0, 1) : null; return { name, weight, value: there ? value : null, share, words: there ? words(value, x) : null }; }), data = sum(rows.filter(row => row.share !== null), row => row.weight), told = rows.filter(row => row.share !== null).sort((a, b) => b.weight * (b.share - 0.5) - a.weight * (a.share - 0.5));
  return { total: Math.round(sum(rows, row => row.weight * (row.share ?? 0.5))), data, ranked: data >= ranked, measures: rows, missing: rows.filter(row => row.share === null).map(row => row.name), good: told.filter(row => row.share > 0.5).slice(0, 2).map(row => row.words), bad: told.filter(row => row.share < 0.5).slice(-2).reverse().map(row => row.words) };
}
