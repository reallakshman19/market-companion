/** What an assistant should look up, in the words of the tab Facts, and how much of it is enough for a place in the ranking. */
import { FUND_MEASURES, measuresFor, readWeights, STORED } from './formula.js';
import { FIGURES } from './facts.js';

/** What the formula asks for, and the facts that answer it. The rest have the same name in both. */
const ASKED = { 'P/E against its sector': ['P/E', 'P/E of its sector'], 'P/E against its own middle': ['P/E', 'P/E, usual in 5 years'], 'P/B against its own middle': ['P/B', 'P/B, usual in 5 years'], Cost: ['Cost of the fund'] };
/** Hard to find on open pages, so they come last. */
const HARD = new Set(['P/E against its own middle', 'P/B against its own middle']);
const factsOf = name => ASKED[name] ?? (FIGURES[name] ? [name] : []);

/** How much of the data each measure is, in percent. The same arithmetic as in the formula. */
function shares(row, weights) {
  if (row.fund) return new Map(FUND_MEASURES.map(([name, weight]) => [name, weight]));
  const list = measuresFor(row.money), most = STORED.reduce((sum, part) => sum + weights[part], 0);
  return new Map(list.map(item => [item.name, most ? weights[item.part] * item.weight / list.filter(other => other.part === item.part).reduce((sum, other) => sum + other.weight, 0) / most * 100 : 0]));
}
/** `row`: { missing, money, fund }. Gives { first, more }: with `first` it gets a place, `more` makes the points more exact. */
export function toLookUp(row, said) {
  const weights = readWeights(said), share = shares(row, weights), gaps = row.missing.filter(name => factsOf(name).length).sort((a, b) => HARD.has(a) - HARD.has(b)), missing = new Set(row.fund ? row.missing : gaps);
  // Prices, news and announcements of a company are fetched by the program itself, so they don't make this list longer.
  let data = [...share].reduce((sum, [name, value]) => sum + (missing.has(name) ? 0 : value), 0); const first = new Set(), more = new Set();
  for (const name of gaps) { const list = Math.round(data) >= weights.ranked ? more : first; data += share.get(name) ?? 0; for (const fact of factsOf(name)) if (!first.has(fact)) list.add(fact); }
  // When even all of them are not enough, none of them is singled out.
  return Math.round(data) >= weights.ranked ? { first: [...first], more: [...more] } : { first: [], more: [...first, ...more] };
}
export const lookUpWords = ({ first, more }) => [first.length ? `Enough for a place: ${first.join('; ')}` : '', more.length ? `${first.length ? 'After that' : 'More exact with'}: ${more.join('; ')}` : ''].filter(Boolean).join('. ');
