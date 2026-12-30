import { COMPANIES } from '../../db-jobs/public/jobs/words/match.js';
import { kindOf, NO_LENDER_CHECK, NO_VIEW } from './lenders.js';

const groups = new Map(COMPANIES.map(c => [c.symbol, c.group]));
// Descriptive measures only. This module never calls a scoring or trading rule.
export const extensions = Object.freeze({
  cyclicals: 'Cycle margins, unit economics and debt',
  projects: 'Order execution and collections',
  it: 'Constant currency growth and utilisation',
  consumer: 'Volume, mix and distribution',
  health: 'Pharma pipeline and regulatory events',
  property: 'Bookings and collections',
  power: 'Capacity, tariffs and receivables',
});

function finance({ current: a, previous: b, measure, growth, ratio }) {
  growth('debtGrowth', 'Borrowing growth', 'debt', 'Funding', 'Compare borrowing growth with asset growth.');
  ratio('borrowed', 'Borrowings / assets', 'debt', 'assets', 'Funding', 'The share of assets funded by borrowing.');
  if (a.basis !== 'standalone') {
    return ['Use standalone accounts for asset quality and regulatory capital.'];
  }
  for (const [key, label] of [['gnpa', 'Gross bad loans'], ['nnpa', 'Net bad loans'], ['capital', 'Total capital ratio']]) {
    measure('Funding', key, label, '%', a[key], [key], 'Reported standalone ratio', 'Compare with the prior disclosure and its regulatory definition.');
    measure('Funding', key + 'Move', label + ' change', 'pp', a[key] - b?.[key], [key, '-' + key],
      'Current minus prior ratio', 'Difference in percentage points. A capital ratio is distinct from equity capital.');
  }
  return [];
}
const routes = {
  bank(ctx) {
    ctx.growth('depositGrowth', 'Deposit growth', 'deposits', 'Funding', 'Compare deposits with advances on a comparable perimeter.');
    ctx.growth('advancesGrowth', 'Advances growth', 'advances', 'Funding', 'Growth in balance-sheet advances, excluding managed assets outside the balance sheet.');
    ctx.ratio('loansDeposits', 'Advances / deposits', 'advances', 'deposits', 'Funding', 'Shows how much lending is funded relative to deposits.');
    return ['Review deposit funding, credit costs and capital buffers together. This report leaves the bank check unchanged.', ...finance(ctx)];
  },
  lender(ctx) {
    ctx.ratio('debtEquity', 'Borrowings / equity', 'debt', 'equity', 'Funding', 'Funding relative to the book equity cushion.', 1);
    return [NO_LENDER_CHECK, 'Check maturity mismatches and lender concentration in the notes.', ...finance(ctx)];
  },
  company() { return []; },
};

export function businessType(symbol, sector, requested) {
  const group = groups.get(symbol);
  const type = kindOf(symbol, group, sector);
  if (requested && requested !== type && (group || !['company', 'unsorted'].includes(type))) {
    throw Error('The business type conflicts with the company classification.');
  }
  if (requested && !Object.hasOwn(routes, requested)) throw Error('Use company, bank or lender.');
  return requested || (!group && !sector ? 'unsorted' : type);
}
export function explainSector(type, context) {
  return Object.hasOwn(routes, type) ? routes[type](context) : [NO_VIEW[type]];
}
