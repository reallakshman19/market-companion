import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceAudit,reconcile,documents,challenge,checkpoints} from '../../shared/rank/reliability.js';
import {recordFeed,receipts} from '../server/receipts.mjs';
import {createStore} from '../server/store.mjs';
const rank='ISIN,Name,Kind,Date,"Data there, %",What is missing,State\nINE467B01029,TCS,share,2026-12-24,37,ROCE,unranked';
const facts='ID,ISIN,Fact,Link,Value,Unit,Date of the fact,Added on\n1,INE467B01029,ROCE,https://www.screener.in/,58.5,%,2026-03-31,2026-12-27';
const today='2026-12-28',now=Date.parse(today+'T10:00Z'),day=86400000;
test('A saved run cannot be replaced by a different ISIN or invalid estimate',()=>{
  const state={now,today,start:'2026-09-30',counts:[],days:{}};
  const run=after=>reconcile(rank,facts,{today,receipts:{...state,run:{after}}}).rows[0];
  const item={isin:'INE467B01029',data:71,ranked:false,missing:['Announcements, 90 days']};
  for(const data of [null,'71',NaN,101,-1])assert.equal(run([{...item,data}])[6],null);
  assert.equal(run([{...item,isin:'other'}])[7],'No saved run');
  assert.throws(()=>run([item,item]));
  assert.equal(run([item])[6],25);
  assert.equal(run([item])[8],'Missing');
});
test('Receipt coverage distinguishes active, missing and unreadable days',t=>{
  const s=createStore(':memory:');t.after(()=>s.close());
  const audit=patch=>sourceAudit(rank,{...receipts(s,now),...patch}).issuers[0];
  assert.equal(audit({})[4],null);
  for(let i=90;i>=0;i--)recordFeed(s,now-i*day,15,12);
  const saved=receipts(s,now);
  assert.equal(Object.keys(saved.days).length,90);
  for(const last of [now-8*day,now+1,undefined])assert.equal(audit({last})[5],'Unavailable or stale');
  assert.equal(audit({last:now})[4],0);
  assert.equal(audit({last:now,days:{}})[4],null);
  recordFeed(s,now,15,0);
  assert.equal(audit({last:now})[2],89);
  assert.equal(audit({last:now})[5],'Partial history');
  assert.equal(receipts(s,now).days[today].reads,2);
});
test('Event direction requires usable sources and avoids price-only sentiment',()=>{
  const a={id:'a',symbol:'TCS',title:'TCS shares jump 5%',expected:0,source:'https://www.tcs.com/'};
  for(const patch of [{id:''},{source:''},{title:''},{symbol:''},{expected:2}])assert.throws(()=>challenge([{...a,...patch}]));
  assert.throws(()=>challenge([a,a]));
  assert.equal(challenge([a])[0][4],0);
  assert.equal(challenge([{...a,title:'Weak demand overshadows expansion plans'}])[0][4],-1);
  assert.equal(challenge([{...a,title:'Company wins new supply contract'}])[0][4],1);
});
test('Time and financial basis from the exchange record',()=>{
  const q={symbol:'ITC',sym:'ITC',scope:'Consolidated',period:'Dec 2024',end:'31-12-2024',published:'2025-02-06',sales:18790,profit:5013,eps:3.94,diluted:3.94,excise:1559.79,
    reported:{sales:20349.98,profit:5013.18,eps:3.95},archive:'https://nsearchives.nseindia.com/corporate/ITC_06022025184355_SE_Results_.pdf#page=8'};
  for(const patch of [{scope:'Standalone'},{archive:'https://example.com/'},{end:'01-01-2025'},{sym:'ITCHOTELS'},{reported:{}},{published:'2024-12-01'}])
    assert.equal(documents([{...q,...patch}])[0][5],'Unverified');
  const rows=documents([q]);
  assert.equal(rows[0][12],18790.19);
  assert.equal(rows[2][13],'Consistent');
  assert.equal(rows[0][7],'2025-02-06 18:43:55');
});
test('Checkpoints never backfill field evidence',()=>{
  const h='Date (Muscat),Rank date,Ranked shares,Shares,Evidence gap\n',r='2026-12-27,2026-12-24,0,15,Stale';
  const run=(v,t=today)=>checkpoints(h+v,'2026-12-27',t);
  for(const bad of [r+'\n'+r,r.replace('15','0'),r.replace('0,15','16,15'),r.replace('12-24','12-31'),r.replace('12-27','12-26')])assert.equal(run(bad)[0][4],1);
  assert.equal(run(r)[1][3],1);
  assert.equal(run(r)[1][6],'Pending');
  assert.equal(run(r,'2027-01-10')[1][4],13);
});
