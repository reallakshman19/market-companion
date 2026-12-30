import { cycleRows } from './steelCycle.js';
import { validDay } from './facts.js';
import { businessType } from './fundamentalSectors.js';

export const fields = Object.freeze({
  sales: 'Revenue', profit: 'Total profit after tax', continuing: 'Continuing profit after tax',
  deliveriesMt:'Steel deliveries in million tonnes', ownerEquity:'Equity attributable to owners', ordinaryShares:'Closing ordinary shares in units',
  op: 'Operating profit', ebitda: 'Reported EBITDA', cash: 'Cash from operations',
  capex: 'Capital expenditure as a positive outflow', assets: 'Total assets', liabilities: 'Liabilities excluding equity',
  equity: 'Total book equity', debt: 'Borrowings', netDebt: 'Net debt', eps: 'Basic EPS per ordinary share',
  deposits: 'Deposits', advances: 'Advances', gnpa: 'Gross NPA %', nnpa: 'Net NPA %', capital: 'Capital adequacy %',
});
const bases = ['consolidated', 'standalone'];
const day = v => typeof v === 'string' && validDay(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const endDate = v => day(v) && new Date(Date.parse(v) + 86400000).getUTCDate() === 1;
function url(v) {
  if (!text(v) || !/^https:\/\/[^\s]+$/.test(v) || !URL.canParse(v)) return false;
  const u = new URL(v);
  return !u.username && !u.password;
}
function identity(about, input) {
  if (!text(about?.symbol) || !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(about.isin) ||
      input?.symbol !== about.symbol || input.isin !== about.isin) throw Error('Check symbol and ISIN against this share.');
  return { symbol: about.symbol, isin: about.isin };
}
const lastYear = end => new Date(Date.UTC(Number(end.slice(0, 4)) - 1, Number(end.slice(5, 7)), 0)).toISOString().slice(0, 10);
function select(header, rows, warnings, quote) {
  const current = rows[0];
  const previous = current && rows.find(r => r.end === lastYear(current.end));
  if (!current) warnings.push('No eligible annual accounts at this cutoff.');
  else {
    if (!previous) warnings.push('No matching annual period one year earlier. Growth and average balances need both.');
    if (current.end <= String(Number(header.asOf.slice(0,4))-1) + header.asOf.slice(4)) warnings.push('The latest year end is at least a year behind the cutoff.');
    if (current.months == null || (previous && previous.months == null)) warnings.push('Provider period duration is unconfirmed. Use a dated filing for annual comparisons.');
  }
  return { ...header, current, previous, quote, warnings };
}
export function readFiling(about, input, today) {
  const security = identity(about, input);
  const { asOf, basis, unit, annual, quote } = input;
  if (!day(asOf) || !day(today) || asOf > today) throw Error('Choose a valid cutoff no later than today.');
  if (!bases.includes(basis) || !['INR crore', 'USD million'].includes(unit)) throw Error('Check accounting basis and reporting unit.');
  if (!Array.isArray(annual) || !annual.length) throw Error('Supply annual accounts with their source and date.');
  const warnings = [], versions = new Map();
  const type = businessType(security.symbol, null, input.kind);
  if (type === 'bank') warnings.push('Check merger dates and comparable reporting periods before interpreting growth.');
  for (const row of annual) {
    if (!endDate(row?.end) || !day(row.published) || row.published < row.end) throw Error('Check period end and publication date.');
    if (row.published > asOf) { warnings.push('Excluded a later release.'); continue; }
    if (row.months !== 12) { warnings.push('Excluded a period other than twelve months.'); continue; }
    if (!url(row.source) || !text(row.location)) throw Error('Each period needs an HTTPS source and page or table.');
    if ((row.basis != null && row.basis !== basis) || (row.unit != null && row.unit !== unit) ||
        (row.symbol != null && row.symbol !== security.symbol) || (row.isin != null && row.isin !== security.isin)) {
      throw Error('Keep one issuer, accounting basis and unit per analysis.');
    }
    const { end, published, months, source, location } = row;
    const clean = { end, published, basis, months, source, location };
    for (const key of Object.keys(row)) {
      if (['end','published','basis','months','source','location','symbol','isin','unit'].includes(key)) continue;
      if (key==='aluminium' || key==='cement') {
        clean[key]=row[key];
        continue;
      }
      if (!Object.hasOwn(fields, key)) throw Error('Unknown account line: ' + key);
      const n = row[key];
      if (n == null) continue;
      if (!Number.isFinite(n) || (['assets','liabilities','debt','deposits','advances','capex','gnpa','nnpa','capital'].includes(key) && n < 0) ||
          (['gnpa','nnpa'].includes(key) && n > 100)) throw Error('Check number and sign for ' + key);
      if (['deliveriesMt','ownerEquity','ordinaryShares'].includes(key) && input.steelYears == null) throw Error('Choose the steel history length for steel inputs.');
      if ((key==='ordinaryShares' && (!Number.isSafeInteger(n) || n<=0)) || (key==='deliveriesMt' && n<0)) throw Error('Check '+key);
      clean[key] = n;
    }
    if (!Object.keys(fields).some(k => Number.isFinite(clean[k]))) throw Error('Enter at least one numeric line for each period.');
    const items = versions.get(end) ?? [];
    items.push(clean);
    versions.set(end, items);
  }
  const rows = [];
  for (const items of versions.values()) {
    items.sort((a,b) => b.published.localeCompare(a.published));
    if (items[0].published === items[1]?.published) throw Error('Resolve duplicate releases on the same date for ' + items[0].end);
    if (items.length > 1) warnings.push('Used the latest available revision for ' + items[0].end + '.');
    rows.push(items[0]);
  }
  rows.sort((a,b) => b.end.localeCompare(a.end));
  let price;
  if (quote) {
    if (!day(quote.day) || !url(quote.source) || !(Number.isFinite(quote.price) && quote.price > 0) ||
        quote.currency !== unit.split(' ')[0] || quote.isin !== security.isin) throw Error('Check close, ISIN, currency, day and price source.');
    if (quote.day > asOf || quote.day <= rows[0]?.published || !rows.length || quote.epsEnd !== rows[0].end) {
      warnings.push('Excluded the close. Use a matching EPS year and a session after release and on or before the cutoff.');
    } else {
      const { day, price: close, currency, isin, epsEnd, source } = quote;
      price = { day, price: close, currency, isin, epsEnd, source };
      if (day !== asOf) warnings.push('Valuation uses the supplied close on ' + day + '.');
    }
  }
  const snapshot = select({ ...security, asOf, type, basis, unit, origin: 'Entered filing' }, rows, warnings, price);
  if (input.steelYears != null) {
    snapshot.steelYears=input.steelYears;
    snapshot.steelRows=cycleRows(security,rows,input.steelYears,unit,basis);
  }
  return snapshot;
}

const parts = {
  ratios: ['key-ratios'], income: ['income-statement', { sales: 'revenue', op: 'operating_profit', profit: 'net_profit', eps: 'EPS - Basic' }],
  quarters: ['income-statement'], balance: ['balance-sheet', { assets: 'total_asset', liabilities: 'total_liability' }],
  cash: ['cash-flow', { cash: 'operating' }], owners: ['share-holdings'], profile: ['profile'], peers: ['competitors'],
};
export function feedCoverage(company) {
  return Object.keys(parts).map(part => {
    const at = company[part + 'At'], basis = company[part + 'Kind'];
    const present = company[part] && Object.keys(company[part]).length > 0;
    return { part, basis, at, status: !present ? 'Missing' : company[part + 'Empty'] ? 'Retained after empty refresh' :
      company.staleAccounts?.includes(part) ? 'Stale' : 'Cached' };
  });
}
// Receipt times cannot date historical releases. Use this adapter only for the current snapshot.
export function readCache(company) {
  const security = identity(company.about, company.about);
  const { researchDay: asOf, incomeKind: basis } = company;
  if (!day(asOf)) throw Error('Missing research date.');
  const type = businessType(security.symbol, company.profile?.sector);
  const coverage = feedCoverage(company);
  const warnings = ['Cache dates are receipt dates. Publication dates and revisions are unknown. Exclude this view from historical tests.'];
  const rows = new Map();
  for (const { part, status, at, basis: own } of coverage) {
    const [name, map] = parts[part];
    if (!map || status === 'Missing') continue;
    if (!bases.includes(basis) || own !== basis) { warnings.push('Excluded ' + part + ' with a different or unknown scope.'); continue; }
    if (status !== 'Cached' || !Number.isFinite(at)) { warnings.push('Excluded ' + part + ' with stale or unconfirmed receipt.'); continue; }
    const received = new Date(at).toISOString();
    if (new Date(at + 19800000).toISOString().slice(0,10) > asOf) { warnings.push('Excluded a later ' + part + ' receipt.'); continue; }
    for (const [field, label] of Object.entries(map)) {
      for (const [period, value] of Object.entries(company[part][label] ?? {})) {
        if (!/^\d{4}(0[1-9]|1[012])$/.test(period) || !Number.isFinite(value)) continue;
        const end = new Date(Date.UTC(+period.slice(0,4), +period.slice(4), 0)).toISOString().slice(0,10);
        if (end > asOf) continue;
        const row = rows.get(end) ?? { end, basis, refs: {} };
        row[field] = value;
        row.refs[field] = { source: 'https://upstox.com/developer/api-documentation/get-' + name + '/', location: part + ' / ' + label, received };
        rows.set(end, row);
      }
    }
  }
  const list = [...rows.values()].filter(x => x.refs.sales || x.refs.profit || x.refs.eps).sort((a,b) => b.end.localeCompare(a.end));
  for (const row of list) {
    const consecutive = list.some(other => other.end === lastYear(row.end) || lastYear(other.end) === row.end);
    row.months = consecutive ? 12 : null;
  }
  warnings.push('Annual duration inferred only for consecutive year ends. Provider links describe fields, not original filings.');
  const ratio = coverage.find(x => x.part === 'ratios'), pe = company.ratios?.['P/E']?.own;
  const received = Number.isFinite(ratio.at) && new Date(ratio.at).toISOString();
  const providerPE = ratio.status === 'Cached' && received && new Date(ratio.at + 19800000).toISOString().slice(0,10) <= asOf &&
    Number.isFinite(pe) && pe > 0 ? { value:pe, received } : undefined;
  return select({ ...security, type, asOf, basis, unit: 'INR crore', origin: 'Upstox cache', coverage, providerPE }, list, warnings);
}
