import test from 'node:test';
import assert from 'node:assert/strict';
import {incidents,evaluate} from '../../shared/rank/incidents.js';
import {impact,grade,earningsBridge} from '../../shared/rank/impactStudy.js';
import {dossier} from '../server/dossier.mjs';
import {createStore} from '../server/store.mjs';
import {createClock} from '../server/clock.mjs';

const symbol='DRREDDY',day='2026-12-24',source='https://www.screener.in/company/DRREDDY/consolidated/';
const title="Dr Reddy's CEO Erez Israeli resigns; to step down on March 31, 2027";
const g={id:symbol+'|'+day+'|'+source,day,direction:-1,role:'subject',sources:[{title,url:source,day}]};
const sample=[{symbol,day,title,url:source,label:-1,anchor:0}];
const run=fn=>{for(const [label,pass] of fn)assert.ok(pass,label);};
const rejects=f=>{assert.throws(f);return true;};
test('MC126 incident boundaries',()=>{
  const pair=x=>incidents([g,{...g,...x}],7);
  run([['different issuer',pair({id:'OTHER|x'}).length===2],['other role',pair({role:'buyer'}).length===2],
    ['outside window',pair({day:'2026-12-12'}).length===2],['different theme',pair({sources:[{title:'Plant fire'}]}).length===2],
    ['conflict preserved',pair({direction:1})[0].conflict],['same family',pair({}).length===1],['all updates',pair({})[0].updates.length===2]]);
});
test('MC127 reject unsupported answers and retain abstentions',()=>{
  const reply={symbol,url:source,quote:title,direction:-1,mechanism:'Transition risk',counter:'Planned handover'};
  for(const change of [{symbol:'wrong'},{url:'wrong'},{quote:'unrelated claim'},{direction:2},{counter:'loss 50'}])assert.throws(()=>grade(sample,[{...reply,...change}]));
  assert.equal(grade(sample,[reply]).hit,1);
  assert.equal(grade(sample,[]).miss,1);
  assert.throws(()=>evaluate([...sample,...sample],7));
  assert.equal(evaluate(sample,7).counts.hit,1);
});
test('MC128 scenario arithmetic and unsupported assumptions',()=>{
  const f=incidents([g],7)[0],a={name:'A',salesPct:-2,marginPct:30,charge:25,taxPct:25};
  const row={symbol,groups:[g],inputs:{pricedTotal:536776.1,value:66475,history:[{basis:'consolidated',months:12,sales:33700,profit:4158}]}};
  for(const bad of [{taxPct:101},{charge:-1},{salesPct:-110},{marginPct:101},{salesPct:null}])assert.throws(()=>impact(row,f,{...a,...bad}));
  assert.equal(impact(row,f,a).profitChange.toFixed(2),'-170.40');
  assert.equal(impact(row,f,a).positionChange.toFixed(2),'-2724.23');
  assert.equal(impact(row,f,{...a,charge:10000}).positionChange,undefined);
  assert.throws(()=>impact(row,{...f,symbol:'other'},a));
});
test('MC129 missing connection is recorded without a network call',async t=>{
  const store=createStore(':memory:');t.after(()=>store.close());
  const clock=createClock({now:()=>Date.parse('2026-12-28T10:00Z')});
  const app={clock,store,portfolio:{overview:()=>({holdings:[{symbol,key:'NSE_EQ|INE089A01031',asset:'share'}]})}};
  const get=body=>dossier(app,body);
  const x=await get({refresh:true,force:true});
  assert.equal(x.connected,false);
  assert.equal(x.refresh[0].checks.length,4);
  assert.ok(x.refresh[0].checks.every(c=>c.status==='No mapping'));
  assert.equal(x.rows[0].annual.length,0);
  assert.equal((await get({})).refresh.length,1);
  await get({refresh:true});await get({refresh:true});
  assert.equal((await get({})).refresh.length,2);
  assert.equal((await get({clear:true})).refresh.length,0);
});
test('MC130 only cited, consecutive adjustments',()=>{
  const q=['2025-12-31','2026-03-31','2026-06-30','2026-09-30'].map((end,i)=>({end,eps:[28.12,12.73,11.38,11.87][i]}));
  const adjustment={end:q[0].end,eps:19.09,method:'exclude',source:'https://www.hul.co.in/files/outcome-of-board-meeting-12022026.pdf',reason:'Discontinued operations'};
  const r={symbol:'HINDUNILVR',price:2128,provider:44.7,source:'https://www.screener.in/company/HINDUNILVR/consolidated/',date:'2026-12-28',stamp:'10:35',quarters:q,adjustment};
  for(const bad of [{quarters:q.slice(1)},{quarters:q.toReversed()},{price:-1},{adjustment:{...adjustment,source:''}},{provider:0}])
    rejects(()=>earningsBridge([{...r,...bad}]));
  const [x]=earningsBridge([r]);assert.equal(x.eps.toFixed(2),'64.10');assert.equal(x.revised.toFixed(2),'45.01');
});
