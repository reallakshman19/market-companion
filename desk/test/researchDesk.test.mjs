import test from 'node:test';
import assert from 'node:assert/strict';
import {reports,review,linked,priorities,linkStats,researchRequest} from '../../shared/rank/assistantDesk.js';
import {effect,cashRows,reconcile} from '../../shared/rank/cashEffects.js';
import {statementDiff} from '../server/statementDiff.mjs';

const title='Tata Steel Drops Rs 28,000 Cr APL Apollo Asset Sale Plan';
const [a,b,c]=reports(['TATASTEEL','TATASTEEL','LT'].map((symbol,i)=>({symbol,day:'2026-12-02',url:'https://example.org/'+i,title})));
const answer={id:a.id,anchor:a.id,actor:'Tata Steel',action:'Drops',quote:title,direction:-1,mechanism:'Cash deferred',counter:'Another buyer possible',uncertain:false};
const replies=[answer,{...answer,id:b.id,direction:1}];
const groups=linked(review([a,b],replies),new Map());
const bad=(name,fn)=>test(name,()=>assert.throws(fn));
for(const patch of [{actor:'unknown'},{action:'bought'},{quote:'missing quote'},{id:c.id},{uncertain:true},{counter:'made 15'},{direction:2}]){
  bad('131 reject '+JSON.stringify(patch),()=>review([a,b,c],[answer,{...replies[1],...patch}]));
}
test('131 conflict and split',()=>{
  assert.equal(groups[0].conflict,true);
  assert.equal(linked(replies,new Map([[b.id,b.id]])).length,2);
});
test('131 request',()=>assert.equal(researchRequest([a]).reports[0].id,a.id));

for(const args of [['legal',[1,50,1,0]],['contract',[1,101,0,0,0]],['outage',[1,-2,0,0,0]],['supply',[NaN,2,0,0]],['supply',[1,2]],['invalid',[]]]){
  bad('132 '+JSON.stringify(args),()=>effect(...args));
}
test('132 fees and delivery',()=>{
  assert.equal(effect('outage',[4,50000,4,50,.1]),-.14);
  assert.equal(effect('contract',[5000,50,10,2,1]),247);
});
test('132 costs',()=>{
  assert.equal(effect('legal',[3306,50,0,.01]),-1653.01);
  assert.equal(effect('supply',[35000,1000,50,1]),-2.75);
});
bad('132 missing source',()=>cashRows([{}]));

const quarters=['2025-12-31','2026-03-31','2026-06-30','2026-09-30'].map((end,i)=>({end,profit:[6607,2992,2673,2790][i],eps:[28.12,12.73,11.38,11.87][i],source:'https://www.hul.co.in/',capital:235,face:1,method:'continuing',excluded:[19.09,-.03,0,0][i],taxCredit:0,scope:'consolidated'}));
const issuer={symbol:'HINDUNILVR',price:2128,provider:44.7,unit:'crore',date:'2026-12-28',quote:'https://www.screener.in/',quarters};
for(const patch of [{capital:0},{face:-1},{end:'2025-12-31'},{method:'guess'},{scope:'standalone'},{taxCredit:1}]){
  bad('133 '+JSON.stringify(patch),()=>reconcile([{...issuer,quarters:quarters.map((q,i)=>i===1?{...q,...patch}:q)}]));
}
test('133 reported',()=>assert.ok(Math.abs(reconcile([issuer])[0].reported-64.1)<1e-8));
test('133 continuing',()=>assert.ok(Math.abs(reconcile([issuer])[0].normalized-45.04)<1e-8));

const annual={end:'Mar 2026',basis:'consolidated',months:12,sales:100};
const p={incomeKind:'consolidated',income:{revenue:{202603:105}}};
const diff=(r={},feed={},stale=[])=>statementDiff({annual:[{...annual,...r}],quarters:[]},{...p,...feed},stale)[0];
for(const [name,r,f] of [['scope',{basis:'standalone'},{}],['months',{months:15},{}],['missing',{sales:null},{}],['period',{end:'Mar 2025'},{}],['absent',{},{income:null}]]){
  test('134 '+name,()=>assert.equal(diff(r,f).gap,null));
}
test('134 stale',()=>assert.equal(diff({}, {},['income']).freshness,'Stale'));
test('134 retention',()=>assert.equal(diff({},{incomeEmpty:true}).freshness,'Retained'));
test('134 value',()=>assert.equal(diff().gap,5));

const refs=[a,b].map(r=>({...r,label:-1,anchor:'same'}));
const risk=(g=groups,w=10)=>priorities(g,[{symbol:a.symbol,metrics:{weight:w},inputs:{}}],5);
test('135 unanswered counted',()=>assert.equal(linkStats([a,b],[],refs)[0].miss,2));
test('135 excluded',()=>assert.equal(linkStats([a,b],groups,refs)[1].answered,0));
bad('135 swapped title',()=>linkStats([a,b],groups,[refs[0],{...refs[1],title:'bad'}]));
test('135 unpriced',()=>assert.equal(risk(groups,null).length,0));
test('135 zero',()=>assert.equal(risk(groups,0).length,0));
test('135 uncertain',()=>assert.equal(risk(linked([{...a,...answer,uncertain:true}],new Map())).length,0));
test('135 contrary evidence',()=>assert.equal(risk()[0].other.id,b.id));
test('135 unique issuer',()=>assert.equal(risk([...groups,...groups]).length,1));
