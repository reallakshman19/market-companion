import test from 'node:test';
import assert from 'node:assert/strict';
import {trace,historyPacket,check,compare,newsAudit} from '../../shared/rank/lab.js';

const today='2026-12-28';
test('Coverage only adds accepted missing measurements',()=>{
  const a='ISIN,Name,Kind,Date,"Data there, %",What is missing\nINE,TCS,share,2026-12-24,37,ROCE';
  const b='ID,ISIN,Fact,Link,Value,Unit,Date of the fact,Added on\n1,INE,ROCE,https://www.screener.in/,58.5,%,2026-03-31,2026-12-27';
  const run=x=>trace(a,x,today).companies[0];
  for(const x of ['INE','2026-03-31','https://www.screener.in/','58.5','%'])assert.equal(run(b.replace(x,''))[3],0);
  assert.equal(run(b)[4],46);
  assert.equal(trace(a.replace('ROCE',''),b,today).companies[0][4],37);
});
const row={symbol:'TCS',period:'Sep 2026',sales:100,profit:10,eps:2,source:'https://www.screener.in/'};
test('Period, source and denominator integrity',()=>{
  for(const bad of [{period:'Dec 2026'},{period:'Feb 2026'},{symbol:''},{source:''},{period:'Sep 2026 extra'}])
    assert.throws(()=>historyPacket([{...row,...bad}],today));
  assert.throws(()=>historyPacket([row,row],today));
  assert.equal(historyPacket([{...row,sales:0}],today).metrics.length,3);
});
test('Claims carry exact evidence fields',()=>{
  const p=historyPacket([row],today),c={...p.metrics[0],interpretation:'Review',counterargument:'Unverified'};
  for(const k of ['source','unit','value','period','symbol','id'])assert.doesNotMatch(check(p,[{...c,[k]:null}])[0][3],/Fields match/);
  assert.match(check(p,[c,c])[1][3],/duplicate/);
  assert.match(check(p,[{...c,interpretation:'up 40%'}])[0][3],/numbers/);
});
test('Index pairs, horizon and gap handling',()=>{
  const csv='day,NSE_EQ|TCS,NSE_INDEX|Nifty 50,NSE_INDEX|Nifty 500\n20261223,100,100,100\n20261224,110,105,104';
  assert.throws(()=>compare(csv.replace('1224','1223'),[1]));
  assert.throws(()=>compare(csv.replace('1224','1324'),[1]));
  assert.throws(()=>compare(csv.replace('NSE_EQ','UNKNOWN'),[1]));
  assert.equal(compare(csv.replace('110',''),[1])[0][3],null);
  assert.equal(compare(csv,[2])[0][3],null);
  assert.equal(compare(csv,[1])[0][6],5);
  assert.equal(compare(csv,[1])[0][8],1);
});
test('Separate label and direction quality',()=>{
  const head='Issuer,Title,URL,Direct,Direction\n',line='TCS,TCS shares rise,https://www.screener.in/,1,1';
  for(const x of [line+'\n'+line,line.slice(1).replace('CS,',','),line.slice(0,-1),line.replace(',1,',',2,'),line.replace('TCS shares rise','')])
    assert.throws(()=>newsAudit(head+x));
  assert.equal(newsAudit(head+line).out.length,1);
  assert.equal(newsAudit(head+line).summary[2][1],'No cases');
});
