import { traceSources } from './sourceTrace.js';
import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';
import { unzip } from '../files/xlsx.js';
import { validDay } from '../rank/facts.js';
import { paise } from './evidence.js';

const id = (row, field) => String(row[field] ?? '').trim();
const amount = (s, q = '1') => {
  if (![s, q].every(v => typeof v === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(v.trim()))) return null;
  const n = paise(s, q);
  return Number.isSafeInteger(n) ? n : null;
};
function index(rows, field) {
  const map = new Map();
  for (const row of rows) {
    const k = id(row, field);
    if (!k || map.has(k)) throw Error('Missing or repeated ' + field + '. Check source identifiers.');
    map.set(k, row);
  }
  return map;
}

export async function openPackage(bytes) {
  const files = unzip(bytes, true);
  const text = new Map(), hashes = new Map();
  let size = 0;
  const read = async name => {
    if (!files.has(name)) throw Error('Missing ' + name);
    if (!text.has(name)) {
      const content = await files.get(name)();
      size += content.length;
      if (size > 32 * 1024 * 1024) throw Error('Review smaller statement periods separately.');
      hashes.set(name, await crypto.subtle.digest('SHA-256', content));
      text.set(name, new TextDecoder().decode(content));
    }
    return text.get(name);
  };
  const issues = [], verified = new Set();
  if (files.has('SHA256SUMS.txt')) {
    for (const line of (await read('SHA256SUMS.txt')).trim().split(/\r?\n/)) {
      const m = /^([a-f\d]{64})\s+\*?(.+)$/i.exec(line);
      if (!m || !files.has(m[2]) || verified.has(m[2])) { issues.push('Check manifest entry'); continue; }
      await read(m[2]);
      const digest = hashes.get(m[2]);
      const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      if (hex !== m[1].toLowerCase()) issues.push('Changed file · ' + m[2]);
      else verified.add(m[2]);
    }
  }
  for (const name of files.keys()) if (!verified.has(name) && name !== 'SHA256SUMS.txt') issues.push('Unverified · ' + name);
  const tables = {};
  for (const [name, key] of [
    ['trades.csv', 'trades'], ['fees.csv', 'fees'], ['settlements.csv', 'pools'], ['dividends.csv', 'dividends'],
    ['excerpts/DIV-VOUCHERS-REDACTED.csv', 'vouchers'], ['excerpts/BANK-CREDITS-REDACTED.csv', 'credits'],
  ]) {
    if (!files.has(name)) { tables[key] = []; issues.push('Missing ' + name); continue; }
    const [headers, ...rows] = parseCatalogueCsv(await read(name));
    if (!headers || new Set(headers).size !== headers.length || rows.some(r => r.length !== headers.length)) throw Error('Check columns in ' + name);
    tables[key] = rows.map(r => Object.fromEntries(headers.map((h, i) => [h.trim(), r[i].trim()])));
  }
  for (const n of ['status.md', 'gaps.md', 'reconciliation.csv']) if (files.has(n)) await read(n);
  const trace = await traceSources(tables, files, read, verified, issues);
  const review = reconcilePackage(tables, issues);
  const flagged = new Set(trace.filter(t => t.errors.length).map(t => t.group));
  const dividendFiles = ['dividends.csv', 'excerpts/DIV-VOUCHERS-REDACTED.csv', 'excerpts/BANK-CREDITS-REDACTED.csv'];
  for (const r of review.records) {
    if (flagged.has(r.key) || (r.kind === 'Dividend' && dividendFiles.some(f => !verified.has(f)))) r.status = 'Review';
  }
  const synthetic = [...text.values()].some(t => /SYNTHETIC_MOCK|\bsynthetic\b/i.test(t));
  return { ...review, trace, dividends: tables.dividends, verified: verified.size,
    classification: synthetic ? 'SYNTHETIC_MOCK' : 'UNVERIFIED SOURCE' };
}

export function reconcilePackage({ trades, fees, pools, dividends, vouchers, credits }, issues = []) {
  const tradeMap = index(trades, 'Trade alias'), poolMap = index(pools, 'Settlement alias');
  for (const k of poolMap.keys()) if (tradeMap.has(k)) throw Error('Ambiguous settlement alias');
  const feeMap = index(fees, 'Fee alias'), charges = new Map(), groups = new Map(), records = [];
  for (const f of feeMap.values()) {
    const k = f['Linked alias'], cost = amount(f.Amount);
    if (!tradeMap.has(k) && !poolMap.has(k)) issues.push('Unlinked fee · ' + k);
    const old = charges.get(k) ?? 0;
    charges.set(k, cost == null || f.Currency !== 'INR' ? NaN : old + cost);
  }
  const record = (kind, key, count, expected, reported, ok) => {
    const gap = expected == null || reported == null ? null : reported - expected;
    records.push({ kind, key, count, expected, reported, gap, status: ok && gap === 0 ? 'Exact' : 'Review' });
  };
  for (const [key, t] of tradeMap) {
    const gross = amount(t.Price, t.Quantity), fee = amount(t.Charges), net = amount(t['Signed settlement']);
    const side = id(t, 'Trade Type').toUpperCase();
    const valid = validDay(t['Trade Date']) && validDay(t['Settlement date']) && gross > 0 && +t.Quantity > 0 && +t.Price > 0 && t.Currency === 'INR' && ['BUY', 'SELL'].includes(side);
    const pool = t['Settlement alias'] || t.Notes?.match(/\bSET-[A-Za-z0-9_-]+/)?.[0];
    if (pool && poolMap.has(pool)) {
      const group = groups.get(pool) ?? [];
      const s = poolMap.get(pool);
      const linked = ['Account', 'Broker alias', 'Trade Date', 'Settlement date', 'Currency'].every(k => t[k] && t[k] === s[k]);
      group.push({ gross, side, valid: valid && linked && !t.Charges && !t['Signed settlement'] && !charges.has(key) });
      groups.set(pool, group);
      continue;
    }
    const expected = !valid || fee == null ? null : (side === 'SELL' ? gross : -gross) - fee;
    record('Trade', key, 1, expected, net, !pool && valid && fee === charges.get(key));
  }
  for (const [key, s] of poolMap) {
    const members = groups.get(key) ?? [];
    const total = side => members.filter(r => r.side === side).reduce((sum, r) => sum + r.gross, 0);
    const buy = total('BUY'), sell = total('SELL'), fee = amount(s['Pooled charges']);
    const expected = fee == null || !members.length ? null : sell - buy - fee;
    const ok = members.length > 0 && members.length === +s['Trade count'] && members.every(r => r.valid) &&
      buy === amount(s['Gross buy value']) && sell === amount(s['Gross sell value']) &&
      fee === charges.get(key) && expected === amount(s['Expected net settlement']);
    record('Pool', key, members.length, expected, amount(s['Reported net settlement']), ok);
  }
  const vs = index(vouchers, 'Voucher_Alias'), bs = index(credits, 'Bank_Entry_Alias');
  index(dividends, 'Voucher alias'); index(dividends, 'Bank entry alias');
  for (const d of dividends) {
    const key = d['Voucher alias'], bank = d['Bank entry alias'], v = vs.get(key), b = bs.get(bank);
    const gross = amount(d['Dividend per share'], d['Eligible shares']);
    const tax = amount(d['Tax withheld']), other = amount(d['Other deductions']);
    const expected = [gross, tax, other].some(n => n == null) ? null : gross - tax - other;
    const ok = v && b && b.Matched_Voucher_Alias === key && [v.Currency, b.Currency, d.Currency].every(x => x === 'INR') &&
      v.Account_Alias === d['Account alias'] && v.Symbol === d.Symbol && v.ISIN === d.ISIN &&
      validDay(b.Value_Date) && b.Value_Date === d['Bank credit date'] && validDay(v.Payment_Date) && v.Payment_Date === d['Payment date'] &&
      validDay(v.Ex_Date) && validDay(v.Record_Date) && v.Ex_Date === d['Ex-date'] && v.Record_Date === d['Record date'] &&
      +v.Eligible_Shares === +d['Eligible shares'] && +v.Dividend_Per_Share_INR === +d['Dividend per share'] &&
      tax >= 0 && other >= 0 && +d['Eligible shares'] > 0 && gross > 0 && gross === amount(d.Gross) && gross === amount(v.Gross_Dividend_INR) &&
      tax === amount(v.TDS_Withheld_INR) && other === amount(v.Other_Deductions_INR) &&
      expected === amount(v.Net_Payable_INR) && expected === amount(d['Net received']);
    record('Dividend', key + ' / ' + bank, 1, expected, amount(b?.Credit_Amount_INR), ok);
    vs.delete(key); bs.delete(bank);
  }
  if (vs.size || bs.size) issues.push('Unmatched vouchers or credits · ' + (vs.size + bs.size));
  return { records, issues, trades: tradeMap.size, fees: feeMap.size };
}
