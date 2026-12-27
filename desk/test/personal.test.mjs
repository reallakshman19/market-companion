import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.mjs';
import { personalRoutes, matchStories } from '../server/personal.mjs';
import { researchText, summarize, workflows } from '../page/parts/personal.js';
import { createClock } from '../server/clock.mjs';

const holding = { key:'NSE_EQ|INE467B01029', symbol:'TCS', asset:'share', qty:15, group:'IT', value:37123.5, last:2500, close:2474.9 };
const item = { day:'2026-12-14', title:"TCS leases 4 lakh sq ft office space at Pune's AP4 Tech Park for ₹550 cr",
  site:'business-standard.com', url:'https://www.business-standard.com/', companies:['TCS'] };

test('News separates direct matches from industry context and coalesces same-day titles', () => {
  const direct = matchStories([item,item, { ...item, url:'javascript:alert(1)',title:'Other' }], [holding]);
  assert.equal(direct.length,1);
  assert.deepEqual(direct[0].direct,[holding.key]);
  assert.deepEqual(direct[0].related,[]);
  const peer = matchStories([item],[{ ...holding, key:'NSE_EQ|INE009A01021',symbol:'INFY' }]);
  assert.deepEqual(peer[0].direct,[]);
  assert.equal(peer[0].related.length,1);
  assert.equal(matchStories([item],[]).length,0);
});

test('All ten briefs carry evidence without amounts or journal notes unless explicitly selected', () => {
  const d = {today:'2026-12-27', last:'2026-12-23',day:'2026-12-24',book:[holding],
    stories:matchStories([item],[holding]),notes:[{reason:'private text'}]};
  const drafts=workflows.map((_,i)=>researchText(d,i,holding,false));
  assert.equal(new Set(drafts).size,10);
  for(const text of drafts) {
    assert.ok(text.includes(item.url) && text.includes('2474.9'));
    assert.doesNotMatch(text,/37123|quantity 15|private text/);
  }
  assert.match(researchText(d,0,holding,true),/quantity 15/);
});

test('Only measured outcomes contribute. Zero is not a win.', () => {
  const rows=['pending','missing','measured','measured','measured'].map((status,i)=>({ periods:[{status,excess:[null,null,0,4,-1][i]}] }));
  assert.deepEqual(summarize(rows,['1 month'])[0],{label:'1 month',n:3,pending:1,missing:1,mean:1,hit:100/3});
  assert.equal(summarize(rows.slice(0,2),['1 month'])[0].hit,null);
});

test('Journal records are distinct, checked and isolated from trades and decision scoring', t => {
  const store=createStore(':memory:');t.after(()=>store.close());
  const routes=personalRoutes({store,clock:createClock({now:()=>Date.parse('2026-12-27T10:00Z')}),portfolio:{overview:()=>({holdings:[holding]})}});
  const save=body=>routes['POST /personal/note']({body});
  const note={key:holding.key,reason:'Review',thesis:'Check closing figures',risk:'Stale close'};
  const first=save(note),second=save({...note,reason:'Follow up'});
  assert.notEqual(first.id,second.id);
  for(const bad of [{source:'javascript:alert(1)'},{due:'2026-02-30'},{risk:''},{key:'unknown'}]) assert.throws(()=>save({...note,...bad}));
  assert.equal(store.docs('investmentMemo').length,2);
  const replay=body=>routes['POST /personal/replay']({body:{key:holding.key,day:'2025-04-03',side:'buy',...body}});
  assert.ok(replay({}).periods.every(p=>p.status==='missing'&&p.excess===null));
  assert.throws(()=>replay({day:'2027-01-01'}));
  assert.equal(store.docs('answerDecision').length,0);
  assert.equal(store.all('SELECT * FROM trades').length,0);
});
