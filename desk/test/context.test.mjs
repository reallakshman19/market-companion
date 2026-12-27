import test from 'node:test';
import assert from 'node:assert/strict';
import { contextReview,quarterBridge,direction,issuerMention } from '../../shared/rank/context.js';
import { createStore } from '../server/store.mjs';
import { createClock } from '../server/clock.mjs';
import { personalRoutes } from '../server/personal.mjs';

test('No silent conversion, period substitution, gaps or duplicate quarters',()=>{
  const quarters=['2025-12-31','2026-03-31','2026-06-30','2026-09-30'].map((end,i)=>({end,currency:'INR',source:'https://www.screener.in/company/LT/consolidated/',eps:[23.37,38.71,29.97,37.81][i]}));
  const x={day:'2026-12-24',price:4220,eps:129.86,quarters};
  assert.ok(Math.abs(quarterBridge(x).total-129.86)<1e-9);
  for(const change of [{currency:'USD'},{end:'2026-03-31'},{end:'2026-12-31'},{source:''},{eps:null}])
    assert.equal(quarterBridge({...x,quarters:[...quarters.slice(0,3),{...quarters[3],...change}]}),null);
  assert.equal(quarterBridge({...x,quarters:quarters.slice(1)}),null);
});
test('Contradiction stays visible, invalid event analysis stays out',()=>{
  assert.equal(direction('Shares jump after outage'),0);
  const p={news:[{id:'N1',signal:-1,sources:[{url:'https://www.nseindia.com/'}]}]},a={id:'N1',direction:1,reason:'Alternative view'};
  assert.deepEqual(contextReview(p,{events:[a]})[0].slice(2,4),[-1,1]);
  for(const events of [[a,a],[{...a,id:'N3'}],[{...a,direction:2}],[{...a,reason:''}],{}])
    assert.throws(()=>contextReview(p,{events}));
});
test('History cannot silently inherit current values or another position',t=>{
  const store=createStore(':memory:');t.after(()=>store.close());
  const app={store,clock:createClock({now:()=>Date.parse('2026-12-27T10:00Z')}),portfolio:{overview:()=>({holdings:['TCS','LT'].map(symbol=>({key:symbol,symbol,qty:15}))})}};
  const route=personalRoutes(app)['POST /personal/note'];
  const add=body=>route({body:{key:'TCS',reason:'Review',thesis:'Check',risk:'Lag',...body}});
  const n=add({when:'2026-12-23'});assert.equal(n.qty,null);
  for(const change of [{key:'LT',parent:n.id},{parent:'missing'},{when:'2026-12-28'},{parent:n.id,when:'2026-12-21'},{reference:'LT-123'},{when:'2026-12-20',reference:'TCS-123'}])assert.throws(()=>add(change));
  assert.equal(add({parent:n.id}).parent,n.id);
});
test('Tax acronyms are not company mentions',()=>{
  assert.equal(issuerMention('ITC','GSTAT allows ITC to Bharti Airtel'),false);
  assert.equal(issuerMention('TCS','TDS and TCS return filing'),false);
  assert.equal(issuerMention('TCS','Tata Consultancy Services supports TCS return filing'),true);
  assert.equal(issuerMention('ITC','ITC shares advance'),true);
});
