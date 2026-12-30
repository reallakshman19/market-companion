import { validDay } from '../rank/facts.js';
import { deduction } from './evidence.js';

const number = n => n != null && String(n).trim() !== '' && Number.isFinite(Number(n)) ? Number(n) : null;
export function brokerTotals(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = JSON.stringify([r.account, r.kind]);
    const g = groups.get(key) ?? { account: r.account, side: r.kind, count: 0, missing: 0, differences: 0, signed: 0, absolute: 0 };
    groups.set(key, g);
    g.count++;
    if (r.gap == null) { g.missing++; continue; }
    const gap = Math.round(r.gap * 100);
    g.signed += gap;
    g.absolute += Math.abs(gap);
    if (gap) g.differences++;
  }
  return [...groups.values()].map(g => ({ ...g, signed: g.signed / 100, absolute: g.absolute / 100 }));
}

export function receiptStatus(event, data) {
  const result = deduction(event, data);
  if (!result || result.feeGap == null) return 'Check amounts';
  if (result.creditGap || result.feeGap) return 'Amounts differ';
  if (!data.reference?.trim() || !data.bankReference?.trim()) return 'Amounts agree · references incomplete';
  if (!validDay(data.creditDate)) return 'Enter bank date';
  return data.creditDate === event.date ? 'Amounts and dates agree · verify documents' : 'Check credit date against entry';
}

export function quarterBridge(v) {
  const q = [1, 2, 3, 4].map(i => number(v['q' + i]));
  if (q.some(n => n == null)) return null;
  const total = q.reduce((sum, n) => sum + n, 0);
  const reference = number(v.filedEPS);
  const price = number(v.quote);
  const slot = Number(v.quarterSlot);
  const gap = reference != null && [1, 2, 3, 4].includes(slot) ? reference - q[slot - 1] : null;
  const adjusted = gap == null ? null : total + gap;
  const pe = n => price > 0 && n > 0 ? price / n : null;
  return { total, gap, adjusted, reportedPE: pe(total), scenarioPE: pe(adjusted) };
}

export function checkpoint(days, runs, length) {
  const window = days.slice(0, length);
  const eligible = window.filter(d => !d.future);
  const dates = new Set(eligible.map(r => r.day));
  const captures = runs.filter(r => dates.has(r.known));
  const closes = new Set(captures.filter(r => dates.has(r.day) && r.day <= r.known).map(r => r.day));
  return { length, end: window.at(-1)?.day, upcoming: window.length - eligible.length,
    recorded: eligible.filter(r => r.runs || r.attempts).length, closes: closes.size,
    gaps: eligible.filter(r => !r.runs && !r.attempts).map(r => r.day) };
}
