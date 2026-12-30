import test from 'node:test';
import assert from 'node:assert/strict';
import {refresh,mentions,eventPacket,auditEvents,releases,windows,directionCounts} from '../../shared/rank/field.js';

const today='2026-12-28',source='https://www.screener.in/company/TCS/consolidated/';
const rank='ISIN,Name,Kind,Date,"Data there, %",What is missing,State\nINE,TCS,share,2026-12-24,37,ROCE,unranked';
const facts='ID,ISIN,Fact,Link,Value,Unit,Date of the fact,Added on\n1,INE,ROCE,'+source+',58.5,%,2026-03-31,2026-12-27';
test('Refresh requires a later dated matching export or labels an isolated run',()=>{
  const run=x=>refresh(rank,facts,x,today).result[0];
  for(const date of ['24','25','29','32'])assert.equal(run(rank.replace('-24','-'+date))[6],null);
  assert.equal(run(rank.replace('INE','OTHER'))[7],'Missing coverage');
  assert.throws(()=>run(rank+'\n'+rank.split('\n')[1]));
  assert.equal(run(rank.replace('-24','-28').replace('37','46'))[6],0);
  assert.equal(run({after:[{isin:'INE',data:71}]})[7],'Local run only');
});
const event={id:'1',title:'TCS launches 10th Gemini Experience Center globally',symbol:'TCS',source,at:'2026-12-22T10:00+05:30'};
test('Related names and source integrity',()=>{
  for(const [symbol,title] of [['HDFCBANK','HDFC Sec sets highest target'],['KOTAKBANK','Kotak flags unofficial imports'],['KOTAKBANK','Kotak revises targets'],['SBIN','SBI Life'],['ICICIBANK','ICICI Lombard']]){
    assert.deepEqual(mentions([{...event,symbol,title,direct:false}]).counts,[0,0,0,1]);
  }
  assert.deepEqual(mentions([{...event,symbol:'HDFCBANK',title:'HDFC Bank opens branch',direct:true}]).counts,[1,0,0,0]);
  assert.throws(()=>mentions([event]));
  assert.throws(()=>mentions([{...event,direct:true},{...event,id:'2',direct:true}]));
});
test('Event evidence cannot silently substitute quotes, identity or timestamps',()=>{
  const p=eventPacket([event],today),a={...event,action:'launches 10th Gemini',beneficiary:'TCS',direction:0,mechanism:'Distribution',counterargument:'Costs'};
  for(const key of ['action','beneficiary','symbol','source','at','direction','mechanism','counterargument'])
    assert.notEqual(auditEvents(p,[{...a,[key]:null}])[0][2],'Linked');
  assert.throws(()=>eventPacket([event,{...event,id:'2'}],today));
  assert.throws(()=>eventPacket([event],'2026-12-21'));
  assert.deepEqual(directionCounts(auditEvents(p,[a])),[0,0,1,0]);
  assert.deepEqual(directionCounts(auditEvents(p,[])),[0,0,0,1]);
});
test('Earlier releases only, including annual comparison denominators',()=>{
  const q={symbol:'HDFCBANK',period:'Dec 2024',published:'2025-01-22',filing:'https://www.hdfc.bank.in/results',source,sales:85040,profit:18340,eps:11.54};
  const run=(x,day=today)=>releases(x,day).packet.metrics;
  for(const patch of [{published:'2024-12-31'},{published:'2025-02-30'},{filing:'file:local'},{sales:null},{source:''}])
    assert.equal(run([{...q,...patch}]).length,0);
  assert.equal(run([q,q]).length,0);
  assert.equal(run([q],q.published).length,0);
  assert.equal(run([q],'2025-01-23').length,4);
  assert.equal(run([q])[3].value,Math.round(18340e8/85040)/1e6);
});
test('Field calendar distinguishes missing, future and inconsistent rows',()=>{
  const csv='Date (Muscat),Rank date,Ranked shares,Shares,Evidence gap\n',row='2026-12-27,2026-12-24,0,15,stale';
  const run=x=>windows(csv+x,'2026-12-27',today);
  for(const x of ['0,0','16,15','-1,15',',15','1.5,15'])assert.equal(run(row.replace('0,15',x))[0][3],'Invalid');
  assert.equal(run(row+'\n'+row)[0][3],'Duplicate');
  assert.deepEqual(run(row).slice(0,3).map(r=>r[3]),['Recorded with gap','Due today','Future']);
  assert.deepEqual(run(row).filter(r=>r[2]).map(r=>r[1]),['2027-01-02','2027-01-09']);
});
