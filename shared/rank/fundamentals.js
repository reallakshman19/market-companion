import { addCement } from './cement.js';
import { addAluminium } from './aluminium.js';
import { addSteel } from './steelCycle.js';
import { annual } from './valuationStudy.js';
import { fields, readFiling, readCache } from './fundamentalSources.js';
import { explainSector } from './fundamentalSectors.js';
import { thesis } from './fundamentalThesis.js';

const number = Number.isFinite;
const money = key => ['gnpa', 'nnpa', 'capital'].includes(key) ? '%' : null;
function calculate(snapshot) {
  const { current: a, previous: b, unit, quote, type, symbol, basis, asOf, isin } = snapshot;
  const facts = [], findings = [], missing = [], warnings = [...snapshot.warnings];
  const ordinary = type === 'company', financial = type === 'bank' || type === 'lender';
  const currency = unit.split(' ')[0];
  const groups = new Set(['Earnings', ordinary ? 'Cash flow' : financial ? 'Funding' : 'Sector', 'Balance sheet', 'Returns', 'Valuation']);
  const namespace = [isin, asOf, basis, 'fundamentals-v1'].join('/');
  const indexed = new Map();
  for (const row of new Set([a, b, ...(snapshot.steelRows ?? [])].filter(Boolean))) {
    for (const [field, label] of Object.entries(fields)) {
      if (!number(row[field])) continue;
      const id = namespace + '/' + row.end + '/' + field;
      const ref = row.refs?.[field] ?? { source: row.source, location: row.location, published: row.published };
      const fact = { id, field, label, value: row[field], unit: ({deliveriesMt:'Mt',ordinaryShares:'shares'})[field] ?? money(field) ?? (field === 'eps' ? currency + '/share' : unit),
        end: row.end, months: row.months, basis, ...ref };
      if (['gnpa','nnpa','capital'].includes(field) && basis !== 'standalone') {
        warnings.push('Excluded ' + label + ' outside the standalone accounts.');
        continue;
      }
      facts.push(fact);
      if (row===a || row===b) indexed.set((row === a ? '' : '-') + field, fact);
    }
  }
  if (quote) {
    const fact = { id: namespace + '/price/' + quote.day, label: 'Closing price', field: 'price', value: quote.price,
      unit: currency + '/share', source: quote.source, location: 'Close on ' + quote.day, end: quote.day, published: quote.day, basis: 'market' };
    facts.push(fact);
    indexed.set('price', fact);
  }
  if (snapshot.providerPE) {
    const { value, received } = snapshot.providerPE;
    const id = namespace + '/providerPE';
    const source = 'https://upstox.com/developer/api-documentation/get-key-ratios/';
    facts.push({ id, field:'providerPE', label:'Provider P/E', value, unit:'×', basis:'Provider scope unknown',
      source, location:'Key ratios / P/E / company', received });
    findings.push({ id: id + '/reported', key:'providerPE', group:'Valuation', label:'Provider P/E', unit:'×', value,
      period:'Receipt only', basis:'Provider scope unknown', formula:'Reported by Upstox', inputIds:[id],
      sources:[source], knownOn:received, reason:'Unverified denominator. Excluded from historical comparisons.' });
  }
  function measure(group, key, label, units, value, inputs, formula, reason) {
    const absent = inputs.filter(k => !indexed.has(k)).map(k => (k.startsWith('-') ? 'Prior ' : '') + (fields[k.replace(/^-/, '')] ?? 'Matching close'));
    const prior = inputs.some(k => k.startsWith('-'));
    const unconfirmed = prior && (a.months !== 12 || b?.months !== 12);
    if (absent.length || !number(value) || unconfirmed) {
      const why = absent.length ? absent.join(', ') : unconfirmed ? 'Confirm the two annual periods' : 'Needs a positive comparison base or denominator';
      missing.push({ group, key, label, reason: why });
      return;
    }
    const refs = inputs.map(k => indexed.get(k));
    findings.push({ id: namespace + '/' + a.end + '/metric/' + key, key, group, label, unit: units, value,
      period: a.end, basis, formula, reason, inputIds: refs.map(x => x.id),
      sources: [...new Set(refs.map(x => x.source))], knownOn: refs.map(x => x.published ?? x.received).sort().at(-1) });
  }
  function growth(key, label, field, group, reason) {
    const v = number(a[field]) && b?.[field] > 0 ? 100 * (a[field] - b[field]) / b[field] : null;
    measure(group, key, label, '%', v, [field, '-' + field], '(current − prior) / prior × 100', reason);
  }
  function ratio(key, label, numerator, denominator, group, reason, factor = 100) {
    const v = a[denominator] > 0 ? factor * a[numerator] / a[denominator] : null;
    measure(group, key, label, factor === 100 ? '%' : '×', v, [numerator, denominator],
      fields[numerator] + ' / ' + fields[denominator] + (factor === 100 ? ' × 100' : ''), reason);
  }
  if (a) {
    const m = annual(a, b, financial);
    growth('salesGrowth', 'Revenue growth', 'sales', 'Earnings', 'Compare reported growth with changes in business mix.');
    growth('profitGrowth', 'Profit growth', 'profit', 'Earnings', 'Reported profit can include discontinued operations.');
    measure('Earnings', 'profitChange', 'Change in profit', unit, a.profit - b?.profit, ['profit','-profit'],
      'Current profit − prior profit', 'Absolute change remains useful when the earlier period made a loss.');
    if (number(a.continuing) || ordinary) {
      growth('continuingGrowth', 'Continuing profit growth', 'continuing', 'Earnings', 'Separates continuing business from discontinued activities.');
      measure('Earnings', 'discontinued', 'Profit outside continuing operations', unit, a.profit - a.continuing, ['profit','continuing'],
        'Total profit − continuing profit', 'Reconcile to the discontinued operations note.');
    }
    if (ordinary) {
      if (number(a.continuing)) {
        ratio('continuingMargin', 'Continuing net margin', 'continuing', 'sales', 'Earnings', 'Continuing earnings over continuing revenue.');
        if (a.continuing !== a.profit) warnings.push('Discontinued items can distort total profit and cash conversion. Check the reconciliation.');
      } else ratio('margin', 'Net margin', 'profit', 'sales', 'Earnings', 'Reported profit relative to revenue. Check for discontinued operations.');
      ratio('operatingMargin', 'Operating margin', 'op', 'sales', 'Earnings', 'Operating profit earned per unit of revenue.');
      ratio('ebitdaMargin', 'EBITDA margin', 'ebitda', 'sales', 'Earnings', 'Compare with margins over a full cycle.');
      growth('ebitdaGrowth', 'EBITDA growth', 'ebitda', 'Earnings', 'Growth before interest, taxes, depreciation and amortisation.');
      measure('Cash flow', 'conversion', 'Cash conversion', '×', m.conversion, ['cash','profit'], 'Operating cash / positive profit',
        'Check working capital and non-cash items when cash and earnings diverge.');
      measure('Cash flow', 'free', 'Cash after investment', unit, a.cash - a.capex, ['cash','capex'],
        'Operating cash − capital expenditure', 'Capital expenditure must be supplied separately from total investing flows.');
      ratio('liabilityRatio', 'Liabilities / assets', 'liabilities', 'assets', 'Balance sheet', 'Requires liabilities excluding equity.');
      ratio('netLeverage', 'Net debt / EBITDA', 'netDebt', 'ebitda', 'Balance sheet', 'Cyclical earnings can make leverage appear temporarily low.', 1);
    }
    growth('assetGrowth', 'Asset growth', 'assets', 'Balance sheet', 'Check acquisitions and reporting perimeter before interpreting expansion.');
    ratio('equityRatio', 'Equity / assets', 'equity', 'assets', 'Balance sheet', 'Book equity as a share of assets.');
    if ([a.assets, a.equity, a.liabilities].every(number) && Math.abs(a.assets-a.equity-a.liabilities) > 1e-7) {
      warnings.push('Assets differ from liabilities plus equity. Check units, scope and rounding.');
    }
    measure('Returns', 'roa', 'Return on average assets', '%', a.assets > 0 && b?.assets > 0 ? m.roa : null,
      ['profit','assets','-assets'], 'Profit × 200 / (opening assets + closing assets)', 'Uses average reported assets across the year.');
    measure('Returns', 'roe', 'Return on average equity', '%', a.equity > 0 && b?.equity > 0 ? 200*a.profit/(a.equity+b.equity) : null,
      ['profit','equity','-equity'], 'Profit × 200 / (opening equity + closing equity)', 'Uses total profit and total equity, including minorities.');
    measure('Valuation', 'pe', 'Price / annual basic EPS', '×', a.eps > 0 && quote ? quote.price/a.eps : null,
      ['price','eps'], 'Supplied close / annual basic EPS', 'Check share adjustments and later quarters. This multiple is based on annual earnings.');
    warnings.push(...explainSector(type, { current:a, previous:b, measure, growth, ratio }));
  }
  if (!a) {
    for (const group of groups) {
      if (!findings.some(x => x.group === group)) missing.push({ group, key:group, label:group, reason:'Provide a dated annual statement.' });
    }
  }
  const coverage = [...groups].map(group => {
    const present = findings.filter(f => f.group === group).length;
    return { group, present, total: present + missing.filter(x => x.group === group).length };
  });
  const report = { version: 'fundamentals-v1', symbol, isin, asOf, basis, type, unit, origin:snapshot.origin,
    feed:snapshot.coverage, period:a?.end, facts, findings, missing, warnings, coverage };
  if (snapshot.steelRows) addSteel(report,snapshot);
  addAluminium(report,snapshot);
  addCement(report,snapshot);
  const reading=thesis(report);
  if (report.cement) {
    const drivers=report.findings.filter(x=>x.group==='Cement operations');
    if (drivers.length) reading.revisit.push({
      text:'Compare dispatches, revenue and costs per tonne. Check acquisitions, other businesses and grants before attributing a change to price.',
      evidence:drivers.map(x=>x.id),
    });
  }
  if (report.aluminium) {
    const changes=report.findings.filter(f=>['alMove','alPrice','alVolume'].includes(f.key));
    if (changes.length) reading.revisit.push({
      text:'Check the segment disclosure for the effects of volume, market prices and costs before attributing a change in profit.',
      evidence:changes.map(f=>f.id),
    });
  }
  const gap=report.findings.find(x=>x.key==='steelGap');
  if (gap) reading.revisit.push({text:gap.value>0 ?
    'Would the valuation still look attractive if margins fell back to the historical median?' :
    'Check whether deliveries, unit earnings and debt support a margin recovery.',evidence:[gap.id]});
  return { ...report, thesis: reading };
}

export function analyseFiling(about, input, today) { return calculate(readFiling(about, input, today)); }
export function analyseCompany(company) { return calculate(readCache(company)); }

// The run ID covers the exact facts, formulas, warnings and judgement. Local export only.
export async function evidencePacket(report) {
  const serial = JSON.stringify(report);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serial));
  const runId = [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2,'0')).join('');
  return { runId, report: JSON.parse(serial) };
}
