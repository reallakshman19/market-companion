import test from 'node:test';
import assert from 'node:assert/strict';
import {contextReview,issuerMention} from '../../shared/rank/context.js';
import {epsAudit} from '../../shared/rank/epsAudit.js';
import {chain} from '../server/datedBook.mjs';
import {fieldQuality} from '../../shared/book/windows.js';

test('Issuer identity distinguishes affiliates and tax meanings',()=>{
  for(const [k,t] of [['TCS','Does transferring NRO funds to an NRE account attract TCS?'],['ITC','ITC Hotels Completes 50 Years'],
    ['SBIN','SBI Life flags security event'],['LT','L&T Finance turns to AI'],['ICICIBANK','ICICI Prudential Life annuity business'],
    ['KOTAKBANK','Kotak Neo sees gold at record high']])assert.equal(issuerMention(k,t),false);
  assert.ok(issuerMention('TCS','TCS shares fall'));
  assert.ok(issuerMention('LT','L&T chairman emeritus'));
});
test('Event evidence keeps missing context and indirect effects visible',()=>{
  const source={url:'https://example.org/',title:'ICICI Bank faces tax demand'};
  const packet={focus:'SBIN',news:[{id:'N1',relation:'Sector',issuers:['ICICIBANK'],sources:[source]}]};
  const row={id:'N1',issuer:'ICICIBANK',evidence:'tax demand',impact:'sector',direction:0,reason:'No direct effect established'};
  const run=(changes={})=>contextReview(packet,{events:[{...row,...changes}]})[0];
  for(const bad of [{issuer:'SBIN'},{evidence:'tax cut'},{evidence:' '},{impact:'forecast'}])assert.match(run(bad).at(-1),/^Check/);
  assert.equal(run({impact:'issuer'}).at(-1),'Check direct impact');
  assert.match(run().at(-1),/^Text linked/);
  assert.equal(run()[5],source.url);
});
test('EPS checks bind filing data without inferring an accounting policy',()=>{
  const r={end:'2026-03-31',currency:'INR',basic:38.71,eps:38.70,basis:'consolidated diluted',source:'https://investors.larsentoubro.com/'};
  const run=(change,eps=38.71)=>epsAudit({comparison:[{...r,...change},r,r,r]},{rows:Array(4).fill({...r,eps})})[0];
  for(const bad of [{source:''},{basic:null},{eps:null},{currency:'USD'},{end:'2025-03-31'},{basis:'standalone'}])assert.equal(run(bad)[2],null);
  assert.equal(run({})[6],'Basic');
  assert.equal(run({},38.70)[6],'Diluted');
  assert.equal(run({},26.18)[6],'Neither');
});
test('Flow-neutral compounding uses measured prior net assets',()=>{
  const entry=(net,deposit=0,withdraw=0)=>['',0,0,deposit,withdraw,net];
  for(const a of [[],[entry(0)],[entry(-1)],[entry(100),entry(null)],[entry(10),entry(0)]])assert.deepEqual(chain(a),[]);
  assert.deepEqual(chain([entry(100),entry(150,50),entry(100,0,50)]),[1,1,1]);
  assert.deepEqual(chain([entry(100),entry(110)]),[1,1.1]);
});
test('Observation quality distinguishes lag, repeated dates and invalid counts',()=>{
  const days=[27,28,29].map(n=>({day:'2026-12-'+n,future:n===29}));
  const h='Date (Muscat),Observation source,Rank date,Evidence gap,Ranked shares,Shares,Fact rows,Answer rows\n';
  const read=(date='2026-12-24',counts='0,15,20,0')=>fieldQuality(h+days.map(d=>[d.day,'Sheet',date,'none',counts].join(',')).join('\n'),days);
  assert.equal(read().length,2);
  assert.equal(read()[0][2],3);
  assert.equal(read()[0][5],0);
  assert.match(read()[1][8],/Repeated/);
  assert.equal(read('2026-12-29')[0][2],null);
  assert.match(read(undefined,'16,15,20,0')[0][8],/Check counts/);
  assert.equal(read(undefined,',15,20,0')[0][5],null);
});
