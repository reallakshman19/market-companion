import { FIGURES, MEANINGS, factName, factNumber, pageOf } from './facts.js';

const growth = ['Earlier amount', 'Amount three years later'];
const capital = name => ['Annual net profit', 'Opening ' + name, 'Closing ' + name];
const years = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5'];
export const bases = {
  sales3y: growth, profit3y: growth, roe: capital('equity'), roa: capital('assets'),
  roce: ['Operating profit before interest and tax', 'Average capital employed'],
  cashToProfit: ['Operating cash', 'Net profit'], liabilityRatio: ['Assets', 'Equity capital', 'Reserves'],
  pe: ['Close', 'Trailing EPS'], pb: ['Close', 'Book value per share'], peMiddle: years, pbMiddle: years,
  promotersChange: ['Latest percentage', 'Year earlier percentage'],
  foreignChange: ['Latest percentage', 'Year earlier percentage'],
};
export function calculate(code, inputs) {
  const fields = bases[code];
  if (!Array.isArray(fields) || !Array.isArray(inputs) || inputs?.length !== fields.length || !inputs.every(x => typeof x === 'number' && Number.isFinite(x))) return null;
  const [a, b, c] = inputs;
  if (fields === growth) return a > 0 && b >= 0 ? 100 * (Math.cbrt(b / a) - 1) : null;
  if (fields === years) return inputs.every(x => x > 0) ? inputs.reduce((x, y) => x + y) / inputs.length : null;
  if (code === 'liabilityRatio') return a > 0 ? 100 * (a - b - c) / a : null;
  if (code === 'roe' || code === 'roa') return b + c > 0 ? 200 * a / (b + c) : null;
  if (code.endsWith('Change')) return a - b;
  return b > 0 ? a / b * (code === 'pe' || code === 'pb' ? 1 : 100) : null;
}

export function describeFacts(rows, input, metadata) {
  return rows.flatMap(row => {
    const name = factName(row.field), figure = FIGURES[name];
    if (!figure) return [];
    const [field] = figure, accepted = input?.facts?.[field], value = factNumber(row.value);
    const meta = metadata(row.id);
    const active = accepted?.id === row.id;
    const source = pageOf(row.link)?.href;
    const selected = active && input[field] === value;
    return [{ id: row.id, field, name, meaning: MEANINGS[name], day: row.day, made: row.made,
      period: row.period, unit: row.unit, source, value: Number.isFinite(value) ? value : null,
      effective: input?.[field] ?? null, selected, currency: meta?.currency, inputs: meta?.inputs,
      method: meta?.method, revises: meta?.revises, captured: meta?.captured,
      status: !source ? 'Missing citation' : selected ? 'Used' : active ? 'Provider value used' : 'Not selected' }];
  });
}

export function comparisons(rows, tolerance) {
  return rows.map(row => {
    const others = rows.filter(r => r.field === row.field && r.id !== row.id && r.value !== null);
    const differences = others.map(other => {
      const currency = row.currency && other.currency && row.currency !== other.currency;
      const context = currency ? 'Currency differs' : row.day !== other.day || row.period !== other.period ? 'Period differs' :
        row.unit !== other.unit ? 'Unit differs' : null;
      if (context || row.value === null) return { id: other.id, label: context ?? 'Missing number' };
      const delta = Math.abs(other.value - row.value);
      const pct = row.value === 0 ? null : delta / Math.abs(row.value) * 100;
      const mismatch = row.unit === 'times' ? (pct === null ? delta > 0 : pct > tolerance.relative) : delta > tolerance.points;
      return { id: other.id, label: mismatch ? 'Review difference' : 'Within tolerance', delta, pct };
    });
    const strength = !row.source ? 'Uncited' : differences.some(d => d.label === 'Review difference') ?
      'Conflicting figures' : row.inputs ? 'Calculation on file' : 'Reported figure';
    return { ...row, differences, strength };
  });
}
