import { calculate } from './financial.js';
import { validDay } from './facts.js';

const amount = x => x == null || String(x).trim() === '' || !Number.isFinite(Number(x)) ? null : Number(x);
const positive = x => amount(x) > 0 ? Number(x) : null;
const difference = (a, b) => a != null && b > 0 ? 100 * (a / b - 1) : null;

/** Keep the statement calculation independent of the provider multiple. Never select a date by best fit. */
export function reviewBasis(row, input, tolerance) {
  const quote = positive(input.quote), date = input.quoteDate;
  const bar = row.closes?.find(b => b.day === date);
  const aligned = Boolean(quote && bar && Math.abs(quote - bar.close) < 0.005);
  const sourceDate = validDay(date) && date <= row.day;
  const allowed = sourceDate && validDay(input.date) && input.date <= date;
  const warning = !quote || !date ? 'Enter dated quote' : !sourceDate ? 'Outside snapshot' :
    !bar ? 'Close unavailable' : !aligned ? 'Quote differs from close' : 'Matches dated close';
  const results = ['pe', 'pb'].map(field => {
    const ref = row.metrics[field], key = field === 'pe' ? 'eps' : 'book';
    const calc = base => quote && positive(base) ? calculate(field, [quote, Number(base)]) : null;
    const own = allowed ? calc(input[key]) : null;
    const provider = sourceDate ? calc(input[key + 'Alt']) : null;
    const gap = difference(own, ref?.value);
    const verdict = !ref ? 'Missing multiple' : !aligned || !allowed || gap == null ? 'Check inputs' :
      amount(tolerance) == null || +tolerance < 0 ? 'Set tolerance' : Math.abs(gap) <= +tolerance ? 'Within tolerance' : 'Review basis';
    return { field, own, provider, gap, verdict, providerGap: difference(provider, ref?.value),
      reported: ref?.value, label: ref?.day, mismatch: Boolean(ref && date && date !== ref.day) };
  });
  const profit = calculate('profit3y', [positive(input.startProfit), amount(input.endProfit)]);
  const other = amount(input.displayGrowth);
  return { warning, close: bar?.close, aligned, results, profit, growthGap: profit != null && other != null ? profit - other : null };
}

export function growthBridge(input) {
  const aligned = ['Currency', 'Period', 'Scope'].every(k =>
    input['first' + k]?.trim() && input['first' + k].trim().toUpperCase() === input['second' + k]?.trim().toUpperCase());
  const first = calculate('profit3y', [positive(input.startProfit), positive(input.endProfit)]);
  const second = calculate('profit3y', [positive(input.altStart), positive(input.altEnd)]);
  const gap = aligned && first != null && second != null ? second - first : null;
  return { second, gap };
}
