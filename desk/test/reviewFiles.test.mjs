import test from 'node:test';
import assert from 'node:assert/strict';
import { brokerPreview, dailyCoverage, filingReview, paymentReview } from '../../shared/book/reviewFiles.js';
import { createDeskLog } from '../server/vault.mjs';
import { createStore } from '../server/store.mjs';

test('Normalize filing units but never merge unlike profit bases', () => {
  const header = 'company,year,scope,standard,attribution,unit,profit,source,page\n';
  const a = 'DRREDDY,2023,Consolidated,Ind AS,Group PAT,INR million,45073,https://www.bseindia.com/,149\n';
  const b = 'DRREDDY,2026,Consolidated,Ind AS,Group PAT,INR crore,4157.6,https://www.bseindia.com/,193';
  const result = filingReview(header + a + b);
  assert.equal(result[0][7], 4507.3);
  assert.equal(result[1][8], -2.656099);
  for (const field of ['Consolidated','Ind AS','Group PAT','2026','INR crore','193','4157.6'])
    assert.equal(filingReview(header + a + b.replace(field, ''))[1][8], null);
  assert.equal(filingReview(header + a + a + b)[1][8], null);
  assert.equal(filingReview(header + a.replace('Ind AS','IFRS') + b)[1][9], 'Check standard');
});

test('Ambiguous columns and reused IDs cannot pass. Blank cash remains absent.', () => {
  const header = 'Execution_ID,Trade_Date,Settle_Date,Symbol,ISIN,Side,Qty,Price,Total_Fee,Signed settlement,CCY\n';
  const row = 'EX-A-261221-001,2026-12-21,2026-12-22,RELIANCE,INE002A01018,BUY,10,1231.50,18.98,-12333.98,INR\n';
  const run = r => brokerPreview(header + r).result[0];
  assert.equal(run(row)[16], 'Arithmetic agrees');
  assert.equal(run(row + row)[16], 'Check execution ID');
  assert.equal(run(row.replace('18.98',''))[13], null);
  assert.equal(run(row.replace('-12333.98','-12333.97'))[14], '0.01');
  assert.throws(() => brokerPreview(header.replace('Qty','Qty,Shares') + row), /Ambiguous/);
  assert.match(run(row.replace('INR','USD'))[16], /terms/);
});

test('Do not infer a payment from reused aliases, missing amounts or an earlier credit', () => {
  const v = 'Voucher_Alias,Symbol,Eligible_Shares,Dividend_Per_Share_INR,Gross_Dividend_INR,TDS_Withheld_INR,Other_Deductions_INR,Net_Payable_INR,Payment_Date,Currency\nVCH-01,TCS,40,10,400,40,0,360,2026-12-03,INR';
  const h = 'Bank_Entry_Alias,Matched_Voucher_Alias,Credit_Amount_INR,Value_Date,Currency\n';
  const b = 'BNK-01,VCH-01,360,2026-12-04,INR\n';
  const run = r => paymentReview(v, h + r)[0].at(-1);
  assert.equal(run(b), 'Arithmetic agrees');
  for (const r of [b+b,b.replace('360',''),b.replace('04','02'),b.replace('VCH-01','VCH-02'),b.replace('INR','USD')])
    assert.notEqual(run(r), 'Arithmetic agrees');
});

test('No observation fabricated from stale, repeated, duplicate, future or out-of-window dates', () => {
  const days = Array.from({length:14},(_,i)=>({day:new Date(Date.UTC(2026,11,27+i)).toISOString().slice(0,10),future:i>3}));
  const header = 'Date (Muscat),Observation source,Rank date,Evidence gap,Research receipt\n';
  const rows = [[27,24],[28,28],[29,28],[30,30],[30,30],[31,31],[26,26]].map(([d,c])=>'2026-12-'+d+',NSE,2026-12-'+c+',,').join('\n');
  const out = dailyCoverage(header + rows, days);
  assert.deepEqual(out.slice(0,5).map(r=>r[4]), ['Check close','New close','Repeated close','Duplicate','Future entry']);
  assert.equal(out.at(-1)[4], 'Outside window');
  assert.equal(dailyCoverage(header,days).length,14);
});

test('Pending readbacks persist once, ordinary sends create no confirmation', t => {
  const store = createStore(':memory:');
  t.after(() => store.close());
  const log = createDeskLog(store);
  log.add(['a','b'].map(id => ({id, made:'2026-12-27T04:50:39.549Z', act:'buy', by:'pc'})), false);
  log.sent(['a']);
  assert.equal(store.docs('bookReadback').length,0);
  for(let i=0;i<2;i++) log.sent(['a','b'], {found:['b'], started:100, retries:1});
  assert.deepEqual(store.docs('bookReadback').map(x=>x.receipt), ['b']);
  assert.equal(log.unsent().length,0);
});
