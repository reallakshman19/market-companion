import { fields } from './fundamentalSources.js';

// Paste an issuer's comparative columns. Never infer units, negative signs or missing values.
export function parseColumns(about, meta, text) {
  const rows = text.trimEnd().split(/\r?\n/).filter(line => line.trim());
  const values = [{},{}], seen = new Set();
  for (const line of rows) {
    const [key, current, previous, ...extra] = line.split('\t').map(x => x.trim());
    if (!Object.hasOwn(fields, key) || seen.has(key) || extra.length) throw Error('Check the field and two tab-separated values for ' + key);
    seen.add(key);
    for (const [i,raw] of [current,previous].entries()) {
      if (!raw || raw === '—') continue;
      if (!/^-?\d+(\.\d+)?$/.test(raw)) throw Error('Use plain numbers without commas or % for ' + key);
      values[i][key] = Number(raw);
    }
  }
  const { basis, unit, kind, asOf, source, location, published, end, priorEnd } = meta;
  if (!Object.keys(values[0]).length) throw Error('Enter current account values in the second column.');
  const annual = values.map((lines,i) => ({ end: i ? priorEnd : end, published, source, location, months:12, ...lines }));
  if (!Object.keys(values[1]).length) annual.pop();
  return { symbol:about.symbol, isin:about.isin, basis, unit, kind, asOf, annual };
}
