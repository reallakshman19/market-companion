/**
 * Dates that are only partly known: "2019", "2019-06", "2019-06-14" or nothing.
 * Days are numbers here, 20190614, as in the rest of the book.
 */
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const two = value => String(value).padStart(2, '0');
const lastOf = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const fullYear = text => { const year = Number(text); return text.length === 2 ? year + (year > 70 ? 1900 : 2000) : year; };

/** The kept form of what someone wrote. Empty for nothing, null when it can't be read. */
export function readWhen(text, order = 'DMY') {
  const clean = String(text ?? '').trim().replace(/[,\s]+/g, ' '); if (!clean || /^(?:-|–|\?|n\/?a|unknown|not known)$/i.test(clean)) return '';
  let year, month = null, day = null, parts;
  if ((parts = /^(\d{4})$/.exec(clean))) year = Number(parts[1]);
  else if ((parts = /^(\d{4})(\d\d)(\d\d)$/.exec(clean))) [year, month, day] = parts.slice(1).map(Number);
  else if ((parts = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2})(?:[T ].*)?)?$/.exec(clean))) { year = Number(parts[1]); month = Number(parts[2]); day = parts[3] ? Number(parts[3]) : null; }
  else if ((parts = /^(\d{1,2})[-/.](\d{4})$/.exec(clean))) { month = Number(parts[1]); year = Number(parts[2]); }
  else if ((parts = /^([a-z]{3})[a-z]*\.?[-/ ']*(\d{4}|\d\d)$/i.exec(clean))) { month = MONTHS.indexOf(parts[1].toLowerCase()) + 1; year = fullYear(parts[2]); }
  else if ((parts = /^(\d{1,2})[-/. ]*([a-z]{3})[a-z]*\.?[-/. ]*(\d{4}|\d\d)$/i.exec(clean))) { day = Number(parts[1]); month = MONTHS.indexOf(parts[2].toLowerCase()) + 1; year = fullYear(parts[3]); }
  else if ((parts = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d\d)$/.exec(clean))) { [day, month] = order === 'MDY' ? [Number(parts[2]), Number(parts[1])] : [Number(parts[1]), Number(parts[2])]; year = fullYear(parts[3]); }
  else return null;
  if (!(year >= 1900 && year < 2100) || (month !== null && !(month >= 1 && month <= 12)) || (day !== null && !(day >= 1 && day <= lastOf(year, month)))) return null;
  return [year, ...(month === null ? [] : [two(month)]), ...(day === null ? [] : [two(day)])].join('-');
}
/** How well a kept date is known, and the first and last day it can mean. */
export function rangeOf(when) {
  const [year, month, day] = String(when ?? '').split('-').map(Number);
  if (!year) return { level: 'none', from: null, to: null };
  if (!month) return { level: 'year', from: year * 10_000 + 101, to: year * 10_000 + 1231 };
  const start = year * 10_000 + month * 100;
  return day ? { level: 'day', from: start + day, to: start + day } : { level: 'month', from: start + 1, to: start + lastOf(year, month) };
}
/** "14 Jun 2019", "Jun 2019", "2019". */
export function sayWhen(when) {
  const [year, month, day] = String(when ?? '').split('-'), name = month && MONTHS[Number(month) - 1];
  return !year ? '' : [day && String(Number(day)), name && name[0].toUpperCase() + name.slice(1), year].filter(Boolean).join(' ');
}
const time = day => Date.UTC(Math.floor(day / 10_000), Math.floor(day / 100) % 100 - 1, day % 100);
const dayAt = ms => Number(new Date(ms).toISOString().slice(0, 10).replaceAll('-', ''));
export const daysBetween = (from, to) => Math.round((time(to) - time(from)) / 86_400_000);
/** The middle of what a date can mean, never after `limit`. */
export const middleOf = ({ from, to }, limit = to) => Math.min(limit, dayAt((time(from) + time(to)) / 2));
export function monthsLater(day, months) {
  const year = Math.floor(day / 10_000), first = new Date(Date.UTC(year, Math.floor(day / 100) % 100 - 1 + months, 1)), y = first.getUTCFullYear(), m = first.getUTCMonth() + 1;
  return y * 10_000 + m * 100 + Math.min(day % 100, lastOf(y, m));
}
/** Whole months from one day to a later one. */
export function monthsBetween(from, to) { let months = (Math.floor(to / 10_000) - Math.floor(from / 10_000)) * 12 + Math.floor(to / 100) % 100 - Math.floor(from / 100) % 100; if (monthsLater(from, months) > to) months -= 1; return Math.max(0, months); }
