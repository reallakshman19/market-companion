import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';
import { paise } from './evidence.js';

const layouts = {
  'STMT-01': ['tradebook', 'Execution_ID,Trade_Date,Settlement_Date,Exchange,Symbol,ISIN,Side,Qty,Exec_Price,Currency,Account_Alias,Gross_Value,Total_Charges,Net_Cash_INR'],
  'STMT-02': ['contract_note', 'Trade_No,Trade_Dt,PayIn_PayOut_Dt,Exch,Ticker,ISIN_Code,Action,Shares,Rate_INR,Currency,Client_Alias,Trade_Value_INR,Settlement_Group_ID'],
  'STMT-03': ['settlement_statement', 'Exec_Ref,Date,Settle_Date,Venue,Security,ISIN,Buy_Sell,Quantity,Price,CCY,Portfolio_Alias,,Total_Fee,Signed_Settlement_INR'],
  'STMT-02-SUMMARY': ['contract_note_settlement_summary', 'Settlement_Group_ID,Trade_Dt,PayIn_PayOut_Dt,Trade_Count,Gross_Buy_INR,Gross_Sell_INR,Pooled_Charges_INR,Net_Settlement_INR,Currency,Client_Alias'],
};
const categories = ['Brokerage', 'STT', 'Exchange Txn Fee', 'SEBI Turnover Fee', 'Stamp Duty', 'GST'];
const fields = ['Brokerage', 'STT', 'Exchange_Txn_Fee', 'SEBI_Fee', 'Stamp_Duty', 'GST'];
const decimal = v => /^[-+]?\d+(?:\.\d+)?$/.test(v) && Number.isFinite(+v);
const same = (x, y) => decimal(x) && decimal(y) && +x === +y;
const money = x => decimal(x) ? paise(x) : NaN;

export async function traceSources(data, files, read, verified, issues) {
  const sources = new Map(), seen = new Map(), lines = [], costs = new Map(), ids = new Map();
  for (const [alias, [suffix, columns]] of Object.entries(layouts)) {
    const name = 'extracts/' + alias.split('-SUMMARY')[0] + '_' + suffix + '.csv';
    if (!files.has(name)) continue;
    const [header = [], ...rows] = parseCatalogueCsv(await read(name));
    const keys = columns.split(',');
    if (keys.some(k => k && !header.includes(k)) || new Set(header).size !== header.length) issues.push('Check headings · ' + name);
    rows.forEach((values, i) => {
      const row = Object.fromEntries(header.map((h, j) => [h, values[j]?.trim()]));
      sources.set(alias + ' row ' + (i + 2), { row, values: keys.map(k => row[k]), name,
        valid: verified.has(name) && values.length === header.length && new Set(header).size === header.length });
    });
  }
  for (const fee of data.fees) {
    const k = fee['Linked alias'];
    if (!costs.has(k)) costs.set(k, []);
    costs.get(k).push(fee);
  }
  for (const r of [...data.trades, ...data.pools]) {
    const alias = r['Source alias'], path = alias + ' ' + r['Page or row'];
    const source = sources.get(path), [id, date, settled, ...v] = source?.values ?? [];
    const trade = Boolean(r['Trade alias']), key = r['Trade alias'] || r['Settlement alias'];
    const pool = r['Settlement alias'] || r.Notes?.match(/\bSET-[A-Za-z0-9_-]+/)?.[0];
    const errors = [], check = (pass, label) => { if (!pass) errors.push(label); };
    const line = { key, path, id, group: pool || key, errors, file: source?.name };
    lines.push(line);
    for (const [index, k] of [[seen, path], [ids, alias + '/' + id]]) {
      if (index.has(k)) { errors.push('Reused reference'); index.get(k).errors.push('Reused reference'); }
      index.set(k, line);
    }
    check(source?.valid && id, 'Missing or unverified source');
    check(date === r['Trade Date'] && settled === r['Settlement date'], 'Dates');
    check(verified.has(trade ? 'trades.csv' : 'settlements.csv'), 'Input integrity');
    if (trade) {
      check(v[0] === r.Exchange && v[1] === r.Symbol && v[2] === r.ISIN && v[3] === r['Trade Type'], 'Identity or side');
      check(same(v[4], r.Quantity) && same(v[5], r.Price), 'Quantity or price');
      check(v[6] === r.Currency && v[7] === r.Account, 'Currency or account');
      if (alias !== 'STMT-03') check(decimal(r.Price) && decimal(r.Quantity) && money(v[8]) === paise(r.Price, r.Quantity), 'Gross');
      if (alias === 'STMT-02') check(pool && v[9] === pool, 'Pool');
      else check(!pool && same(v[9], r.Charges) && same(v[10], r['Signed settlement']), 'Settlement');
    } else {
      check(id === key && same(v[0], r['Trade count']) && same(v[1], r['Gross buy value']) &&
        same(v[2], r['Gross sell value']) && same(v[3], r['Pooled charges']) && same(v[4], r['Reported net settlement']) &&
        v[5] === r.Currency && v[6] === r.Account, 'Group totals or identity');
    }
    if (alias !== 'STMT-02') {
      const fees = costs.get(key) ?? [], values = categories.map(k => fees.find(f => f['Fee category'] === k)?.Amount);
      check(verified.has('fees.csv') && fees.length === categories.length && fees.every(f =>
        f['Source alias'] === alias && f['Page or row'] === r['Page or row'] && f['Link type'] === (trade ? 'TRADE' : 'SETTLEMENT')), 'Fee links');
      const raw = source?.row ?? {};
      check(alias === 'STMT-03' ? same(values[0], raw.Brokerage_Fee) &&
        values.slice(1).reduce((s, f) => s + money(f), 0) === money(raw.Statutory_Taxes)
        : values.every((f, i) => same(f, raw[fields[i]])), 'Fee breakdown');
    }
  }
  for (const [path, source] of sources) if (!seen.has(path)) {
    issues.push('Unused source · ' + path);
    lines.push({ path, file: source.name, id: source.values[0], errors: ['Unused source'] });
  }
  return lines;
}
