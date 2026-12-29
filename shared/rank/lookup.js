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
/** `row`: { missing, money, fund, safety }. Gives { first, more }: with `first` it gets a place, `more` makes the points more exact. `check`: what the safety check of a bank still needs. */
export function toLookUp(row, said) {
  const weights = readWeights(said), share = shares(row, weights), gaps = row.missing.filter(name => factsOf(name).length).sort((a, b) => HARD.has(a) - HARD.has(b)), missing = new Set(row.missing);
  const observed = [...share].reduce((sum, [name, value]) => sum + (missing.has(name) ? 0 : value), 0);
  const machine = row.missing.filter(name => !factsOf(name).length);
  const first = new Set(), more = new Set();
  let data = observed;
  const needed = name => factsOf(name).filter(f => !Number.isFinite(row.values?.[FIGURES[f]?.[0]]));
  for (const name of gaps) {
    const ask = needed(name);
    if (!ask.length) continue;
    const list = Math.round(data) >= weights.ranked ? more : first;
    data += share.get(name) ?? 0;
    for (const fact of ask) if (!first.has(fact)) list.add(fact);
  }
  const enough = Math.round(data) >= weights.ranked;
  return { ...(row.safety?.missing.length && { check: row.safety.missing }), observed: Math.round(observed), projected: Math.round(data), machine,
    first: enough ? [...first] : [], more: enough ? [...more] : [...first, ...more] };
}
export const lookUpWords = ({ check = [], first, more, machine = [], projected }) => [check.length ? `For the safety check: ${check.join('; ')}` : '', first.length ? `Enough for a place: ${first.join('; ')}` : '', more.length ? `${first.length ? 'After that' : 'More exact with'}: ${more.join('; ')}` : '', machine.length ? 'Desk data missing: ' + machine.join(', ') : '', projected !== undefined && (first.length || more.length) ? 'With all listed facts: up to ' + projected + '%' : ''].filter(Boolean).join('. ');
