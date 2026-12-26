/**
 * What earns or costs interest: its worth on any day, from the amount, the rate and the dates.
 * `terms` is { kind, rate, monthly, end, pays }: percent a year, money added or paid back each month,
 * the last day as a kept date, and true when the interest is paid out instead of added.
 */
import { daysBetween, middleOf, monthsBetween, monthsLater, rangeOf } from './when.js';

/** times: how often a year interest is added. 0 is simple interest. balance: the amount is what is in it now, not what was once put in. */
export const TERM_KINDS = Object.freeze({
  deposit: { name: 'Fixed deposit', times: 4, mix: 'Deposits' }, recurring: { name: 'Recurring deposit', times: 4, balance: true, mix: 'Deposits' }, post: { name: 'Post office scheme', times: 1, mix: 'Deposits' },
  bond: { name: 'Bond', times: 1, pays: true, mix: 'Debt' }, lent: { name: 'Money you lent', times: 0, mix: 'Deposits' }, savings: { name: 'Money in a bank', times: 4, balance: true, mix: 'Cash' },
  ppf: { name: 'PPF', times: 1, balance: true, mix: 'Retirement' }, epf: { name: 'EPF', times: 1, balance: true, mix: 'Retirement' }, loan: { name: 'Loan', times: 12, balance: true, owed: true, mix: 'Loans' },
});

export function cleanTerms(terms) {
  if (!terms || !Object.hasOwn(TERM_KINDS, terms.kind)) return null;
  const rate = Number(terms.rate), monthly = Number(terms.monthly), end = rangeOf(terms.end).level === 'none' ? '' : terms.end;
  return { kind: terms.kind, rate: rate >= 0 && rate < 100 ? rate : 0, ...(monthly > 0 && monthly < 1e10 ? { monthly } : {}), ...(end ? { end } : {}), ...(terms.pays ?? TERM_KINDS[terms.kind].pays ? { pays: true } : {}) };
}
/** The day from which interest counts. `lot` has asOf, the day it was held, and from and to, when it was bought. */
export const startOf = lot => (TERM_KINDS[lot.terms.kind].balance || !lot.from ? lot.asOf : middleOf(lot, lot.asOf));

/** What a lot of `lot.qty` rupees is worth on a day. For a loan, what is still owed. */
export function worthOn(lot, day) {
  const { kind, rate, monthly = 0, end, pays } = lot.terms, { times, owed } = TERM_KINDS[kind], start = startOf(lot), last = end ? Math.min(day, rangeOf(end).to) : day;
  if (last <= start) return lot.qty;
  const months = monthly ? monthsBetween(start, last) : 0;
  if (owed) {
    if (!monthly) return lot.qty;
    const step = rate / 1200, grown = (1 + step) ** months;
    return Math.max(0, lot.qty * grown - monthly * (step ? (grown - 1) / step : months));
  }
  const grow = from => { const years = daysBetween(from, last) / 365; return pays || !rate ? 1 : times ? (1 + rate / 100 / times) ** (times * years) : 1 + rate / 100 * years; };
  let worth = lot.qty * grow(start);
  for (let month = 1; month <= months; month += 1) worth += monthly * grow(monthsLater(start, month));
  return worth;
}
/** True when money is still added each month, so what was paid in changes by itself. */
export const addsMoney = terms => Boolean(terms?.monthly) && !TERM_KINDS[terms.kind].owed;
