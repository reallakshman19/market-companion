import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';
import { validDay } from '../rank/facts.js';
import { readTable } from './windows.js';
import { paise } from './evidence.js';

const scales = new Map([['INR', 1e7], ['INR thousand', 1e4], ['INR lakh', 100], ['INR million', 10], ['INR crore', 1]]);
const number = x => /^[-+]?\d+(?:\.\d+)?$/.test(x) && Number.isFinite(+x);
export function filingReview(text) {
  const fields = ['company','year','scope','standard','attribution','unit','profit','source','page'];
  const rows = readTable(text, fields);
  const companies = new Map();
  for (const r of rows) {
    if (!companies.has(r.company)) companies.set(r.company, []);
    companies.get(r.company).push(r);
  }
  return [...companies.values()].flatMap(group => {
    const sorted = group.sort((a, b) => Number(a.year) - Number(b.year));
    const [a, b] = sorted, issues = [];
    if (sorted.length !== 2 || !sorted.every(r => /^\d{4}$/.test(r.year)) || +b.year - +a.year !== 3) issues.push('Check fiscal pair');
    for (const k of ['scope','standard','attribution']) {
      if (sorted.some(r => !r[k] || r[k] !== a[k] || /^(unknown|missing|n\/a)$/i.test(r[k]))) issues.push('Check ' + k);
    }
    const values = sorted.map(r => number(r.profit) && scales.has(r.unit) ? +r.profit / scales.get(r.unit) : null);
    if (values.some(x => !(x > 0))) issues.push('Check amount or unit');
    if (sorted.some(r => !r.company || !/^https?:\/\//.test(r.source) || !/^[1-9]\d*$/.test(r.page))) issues.push('Missing citation');
    const rate = issues.length ? null : +(100 * (Math.cbrt(values[1] / values[0]) - 1)).toFixed(6);
    return sorted.map((r, i) => [r.company, r.year, r.scope, r.standard, r.attribution, r.unit, r.profit,
      values[i] == null ? null : +values[i].toFixed(7), i === 1 ? rate : null, issues.join(' · ') || 'Comparable', r.page, r.source]);
  });
}

export function dailyCoverage(text, days) {
  const rows = readTable(text, ['Date (Muscat)','Observation source','Rank date','Evidence gap','Research receipt']);
  const all = new Map(days.map(d => [d.day, []]));
  for (const r of rows) {
    const date = r['Date (Muscat)'];
    if (!all.has(date)) all.set(date, []);
    all.get(date).push(r);
  }
  const seen = new Set();
  return [...all].map(([day, lines]) => {
    const entry = days.find(d => d.day === day), r = lines[0], close = r?.['Rank date'];
    const status = !entry ? 'Outside window' : entry.future ? (r ? 'Future entry' : 'Future') :
      !r ? 'No entry' : lines.length > 1 ? 'Duplicate' : !r['Observation source'] ? 'Missing source' :
        !validDay(close) || close < days[0].day || close > day ? 'Check close' :
          seen.has(close) ? 'Repeated close' : 'New close';
    if (status === 'New close') seen.add(close);
    return [day, entry ? days.indexOf(entry) + 1 : null, lines.length, close, status,
      r?.['Research receipt'] ? 'Present' : '', r?.['Evidence gap']];
  });
}

const names = [
  ['Execution_ID','Exec_Ref','Trade_No','Trade ID','Execution reference'],
  ['Trade_Date','Trade_Dt','Date','Execution date'],
  ['Settlement_Date','PayIn_PayOut_Dt','Settle_Date','Settlement dt'],
  ['Symbol','Ticker','Security','Trading symbol'],
  ['ISIN','ISIN_Code'], ['Side','Action','Buy_Sell','Trade type'],
  ['Qty','Shares','Quantity','Executed qty'], ['Exec_Price','Rate_INR','Price','Trade price'],
  ['Total_Charges','Total_Fee','Total fees'], ['Net_Cash_INR','Signed_Settlement_INR','Signed settlement'],
  ['Settlement_Group_ID','Settlement alias'], ['Currency','CCY'],
];
const norm = s => s.trim().toLowerCase().replace(/[ _/-]+/g,'');
const groups = names.map(parts => parts.map(norm));
export function brokerPreview(text) {
  const [header, ...rows] = parseCatalogueCsv(text.replace(/^\uFEFF/,''));
  if (!header) throw Error('Choose a CSV with headings');
  const indices = groups.map((group, i) => {
    const hits = header.flatMap((s, j) => group.includes(norm(s)) ? [j] : []);
    if (hits.length > 1) throw Error('Ambiguous column · ' + names[i][0]);
    return hits[0];
  });
  const mapping = indices.map((j, i) => [names[i][0], header[j] || 'Missing']);
  const counts = new Map();
  const parsed = rows.map(row => indices.map(j => row[j]?.trim() ?? ''));
  for (const [id] of parsed) counts.set(id, (counts.get(id) || 0) + 1);
  const classification = /\bsynthetic\b|SYNTHETIC_MOCK/i.test(text) ? 'SYNTHETIC_MOCK' : 'Unverified';
  const result = parsed.map(([id,date,settle,symbol,isin,side,qty,price,fee,net,pool,currency], i) => {
    const issues = [], act = side.toUpperCase();
    if (!id || counts.get(id) !== 1) issues.push('Check execution ID');
    if (rows[i].length !== header.length || !symbol || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) issues.push('Check source row');
    if (!validDay(date) || !validDay(settle) || settle < date) issues.push('Check dates');
    const ok = currency === 'INR' && ['BUY','SELL'].includes(act) && number(qty) && number(price) && +qty > 0 && +price > 0;
    const gross = ok ? paise(price, qty) * (act === 'BUY' ? -1 : 1) : null;
    if (!Number.isSafeInteger(gross)) issues.push('Check terms');
    const cash = !pool && number(net) && number(fee) && +fee >= 0 && [fee,net].every(s => /^[-+]?\d+(?:\.\d{1,2})?$/.test(s));
    const expected = cash && Number.isSafeInteger(gross) ? gross - paise(fee) : null;
    const gap = expected == null ? null : paise(net) - expected;
    if (pool && (net || fee)) issues.push('Check pooled amounts');
    if (!pool && !cash) issues.push('Missing or invalid cash');
    if (gap !== null && !Number.isSafeInteger(gap)) issues.push('Check amount range');
    const status = issues.join(' · ') || (pool ? 'Pool only' : gap === 0 ? 'Arithmetic agrees' : 'Difference');
    const money = n => Number.isSafeInteger(n) ? (n / 100).toFixed(2) : null;
    return [classification, i + 2, id, symbol, isin, date, settle, act, qty, price, money(gross), fee, net, money(expected), money(gap), pool, status];
  });
  return { mapping, result };
}

/** Match only explicit aliases. Date or value proximity cannot identify a payment. */
export function paymentReview(voucherText, bankText) {
  const vouchers = readTable(voucherText, ['Voucher_Alias','Symbol','Eligible_Shares','Dividend_Per_Share_INR',
    'Gross_Dividend_INR','TDS_Withheld_INR','Other_Deductions_INR','Net_Payable_INR','Payment_Date','Currency']);
  const credits = readTable(bankText, ['Bank_Entry_Alias','Matched_Voucher_Alias','Credit_Amount_INR','Value_Date','Currency']);
  const tag = /synthetic/i.test(voucherText + bankText) ? 'SYNTHETIC_MOCK' : 'Unverified';
  const index = (rows, field) => {
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r[field])) map.set(r[field], []);
      map.get(r[field]).push(r);
    }
    return map;
  };
  const vs = index(vouchers, 'Voucher_Alias'), bs = index(credits, 'Bank_Entry_Alias'), links = index(credits, 'Matched_Voucher_Alias');
  const cash = s => /^\d+(?:\.\d{1,2})?$/.test(s) && Number.isSafeInteger(paise(s)) ? paise(s) : null;
  const format = n => Number.isSafeInteger(n) ? (n / 100).toFixed(2) : null;
  const rows = vouchers.map(v => {
    const id = v.Voucher_Alias, group = links.get(id) ?? [], b = group.length === 1 ? group[0] : null;
    const bank = b?.Bank_Entry_Alias;
    const unique = id && bank && vs.get(id).length === 1 && bs.get(bank).length === 1;
    const [gross, tax, other, net, posted] = [v.Gross_Dividend_INR,v.TDS_Withheld_INR,v.Other_Deductions_INR,v.Net_Payable_INR,b?.Credit_Amount_INR].map(cash);
    const eligible = number(v.Eligible_Shares) && number(v.Dividend_Per_Share_INR) && +v.Eligible_Shares > 0 && +v.Dividend_Per_Share_INR > 0;
    const calculated = eligible ? paise(v.Dividend_Per_Share_INR, v.Eligible_Shares) : null;
    const expected = [calculated,tax,other].every(Number.isSafeInteger) ? calculated - tax - other : null;
    const delta = unique && expected != null && posted != null ? posted - expected : null;
    const status = !unique ? 'Missing or ambiguous reference' :
      !v.Symbol || v.Currency !== 'INR' || b.Currency !== 'INR' || !validDay(v.Payment_Date) ||
      !validDay(b.Value_Date) || b.Value_Date < v.Payment_Date ? 'Check terms or dates' :
        delta == null || gross !== calculated || expected !== net || delta !== 0 ? 'Check amounts' : 'Arithmetic agrees';
    return [tag, id, v.Symbol, bank, v.Payment_Date, b?.Value_Date, format(gross), format(tax), format(other),
      format(expected), format(posted), format(delta), status];
  });
  for (const b of credits) if (!vs.has(b.Matched_Voucher_Alias) || links.get(b.Matched_Voucher_Alias).length > 1)
    rows.push([tag,b.Matched_Voucher_Alias,'',b.Bank_Entry_Alias,'',b.Value_Date,null,null,null,null,b.Credit_Amount_INR,null,'Unallocated credit']);
  return rows;
}
