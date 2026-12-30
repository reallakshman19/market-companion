import test from 'node:test';
import assert from 'node:assert/strict';
import {analyse,benchmarks,company,risk} from '../../shared/rank/valuationStudy.js';
import {packet,review} from '../../shared/rank/thesis.js';
const annual=[{year:2025,sales:255324,profit:48797},{year:2026,sales:267021,profit:49454,cash:52094}];
const quarters=['Dec 2025','Mar 2026','Jun 2026','Sep 2026'].map((end,i)=>({end,eps:[29.45,37.92,36.9,38.37][i]}));
const r={symbol:'TCS',key:'INE467B01029',sector:'IT',bank:false,annual,quarters,asOf:'2026-12-24',source:'https://www.screener.in/company/TCS/consolidated/'};
const prices=[{day:20261222,c:100},{day:20261223,c:110},{day:20261224,c:99}];
const series=Object.fromEntries([...benchmarks,r.key].map(k=>[k,{prices,symbol:r.symbol}]));
const inputs={growth:[-5,8,14],years:5,discount:10};
const run=(data={},opts={})=>analyse([{...r,...data}],series,[],{...inputs,...opts});
test('Annual data and date boundaries',()=>{
  for(const bad of [{bank:null},{source:'file:x'},{annual:[]},{annual:annual.toReversed()},{asOf:'2025-12-01'},{sector:''}])assert.throws(()=>company({...r,...bad}));
  assert.equal(company(r).history.length,2);
  assert.equal(company(r).eps,142.64);
});
test('Sector tests and absent denominators',()=>{
  const a=company(r),b=company({...r,bank:true});
  for(const name of ['cover','roe','roa','leverage','debtEquity'])assert.equal(a.history[1][name],null);
  assert.equal(a.checks.length,12);
  assert.equal(b.checks.length,12);
  assert.ok(b.checks.some(x=>x[0]==='depositFunding'));
  assert.equal(a.history[1].conversion,52094/49454);
});
test('Valuation excludes gaps, loss and missing peers',()=>{
  for(const growth of [[],[0,1],[9,4,5],[0,1,Infinity],[-100,1,2]])assert.throws(()=>run({},{growth}));
  for(const q of [quarters.slice(1),quarters.toReversed(),quarters.map(t=>({...t,eps:-1}))])assert.equal(run({quarters:q}).firms[0].multiple,null);
  assert.equal(run().firms[0].peerPE,null);
  assert.equal(run().scenarios.length,3);
});
test('Return alignment and drawdown',()=>{
  for(const a of [[],prices.slice(1),prices.slice(0,2),prices.map(t=>({...t,c:0})),prices.map(t=>({...t,c:null}))])assert.equal(risk(a,prices,2),null);
  const v=risk(prices,prices,2);
  assert.equal(v.drawdown,-10);assert.equal(v.beta,1);assert.equal(v.stock,-1);
});
test('Assistant answers bound to evidence and assumptions',()=>{
  const data=run(),p=packet(data,data.firms[0]);
  assert.equal(p.questions.length,20);
  const a={id:p.questions[0].id,interpretation:'Sales rose',counterargument:'Check inflation'};
  for(const patch of [{id:'missing'},{interpretation:'42'},{counterargument:''},{counterargument:a.interpretation},{extra:true}])assert.doesNotMatch(review(p,[{...a,...patch}])[0][2],/Linked/);
  assert.match(review(p,[a])[0][2],/Linked/);
  assert.match(review(p,[a,a])[0][2],/duplicate/);
  const other=run({},{discount:12});
  assert.notEqual(p.questions[15].id,packet(other,other.firms[0]).questions[15].id);
});
