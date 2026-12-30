import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {dossier,combine} from '../server/dossier.mjs';
import {monitor} from '../../shared/rank/monitor.js';
import {valuation,daily,events,interpretations,packet} from '../../shared/rank/dailyResearch.js';

const today='2026-12-28',key='NSE_EQ|INE040A01034',symbol='HDFCBANK';
const h={key,symbol,value:17196,asset:'share'};
const quarters=['Dec 2025','Mar 2026','Jun 2026','Sep 2026'].map((end,i)=>({end,eps:[12.87,13.22,12.5,13.43][i]}));
const r={key,symbol,sector:'Banks',bank:true,source:'https://www.screener.in/company/HDFCBANK/consolidated/',asOf:'2026-12-24',
  annual:[{end:'Mar 2026',year:2026,basis:'consolidated',months:12}],quarters,prices:[{day:20261224,c:859.8}]};
test('import is atomic, scoped and persistent',async t=>{
  const store=createStore(':memory:');t.after(()=>store.close());
  const run=items=>dossier({store,clock:{today:()=>today},portfolio:{overview:()=>({holdings:[h]})}},{items});
  await run([r]);
  for(const change of [{key:''},{symbol:''},{asOf:'2027-01-01'},{asOf:'2026-12-23'},{quarters:[...quarters,...quarters]},
    {quarters:[{end:'Sep 2026',eps:'0'}]},{annual:[]},{source:'file:///'}])await assert.rejects(run([{...r,...change}]));
  assert.deepEqual((await run()).rows[0].quarters,quarters);
  assert.equal((await run()).rows[0].prices.length,0);
  const p={incomeKind:'standalone',income:{revenue:{202503:1}}};
  assert.equal(combine(r,p).annual.length,1);
  assert.equal(combine(r,{...p,incomeKind:'consolidated'}).annual.length,2);
});
test('TTM needs four contiguous completed periods and positive earnings',()=>{
  assert.equal(valuation(r).pe.toFixed(4),'16.5283');
  for(const q of [[],quarters.slice(1),quarters.toReversed(),quarters.map(x=>({...x,eps:null})),quarters.map(x=>({...x,eps:-1})),quarters.map(x=>({...x,eps:0}))])
    assert.equal(valuation({...r,quarters:q}).pe,null);
  assert.equal(valuation({...r,prices:[]}).pe,null);
  assert.equal(valuation(r).percentile,null);
  assert.equal(valuation(r).normalizedPE,null);
});
const s={day:'2026-12-24',direct:[key],title:'HDFC Bank glitch caused duplicate SMS alerts',url:'https://example.org/news'};
const groups=events([s,s,{...s,day:'2027-01-01'},{...s,direct:[]}],key,symbol,today);
const reply={id:groups[0].id,url:s.url,quote:s.title,direction:-1,role:'subject',mechanism:'Support costs',counter:'No loss confirmed'};
test('assistant IDs, roles, quotes, numbers and directions are constrained',()=>{
  assert.equal(groups.length,1);
  assert.equal(interpretations([reply],groups).length,1);
  for(const change of [{url:''},{id:''},{anchor:'other'},{direction:2},{role:''},{quote:'incorrect'},{counter:''},{mechanism:'loss 5'}])
    assert.throws(()=>interpretations([{...reply,...change}],groups));
  assert.throws(()=>interpretations([reply,reply],groups));
});
test('private answers preserve nulls and filter unheld keys',()=>{
  const d={book:[h],stories:[s],today,day:r.asOf};
  const data={index:[],rows:[r,{...r,key:'absent'}]};
  const rows=daily(d,data,63,[{key,symbol,metric:'price',limit:860,op:'<'}]);
  const p=packet(rows,interpretations([reply],groups));
  assert.equal(p.holdings.length,1);
  assert.equal(p.reviewedEvents.length,1);
  assert.equal(new Set(rows[0].answers.map(x=>x.id)).size,25);
  for(const k of ['gnpa','nnpa','roe','beta','drawdown','conversion'])assert.equal(rows[0].answers.find(x=>x.key===k).value,null);
  assert.equal(rows[0].thesis[0].previous,'Missing');
  assert.equal(rows[0].thesis[0].now,'Review');
  assert.equal(rows[0].metrics.weight,100);
  assert.equal(daily({...d,book:[{...h,value:null}]},data,63)[0].metrics.weight,null);
  assert.equal(daily({...d,book:[]},data,63).length,0);
});
test('no news collected is a gap, never a sign that all is within limits',()=>{
  const rule=[{key,symbol,metric:'adverse',limit:0,op:'>'}],data={index:[],rows:[r]},base={book:[h],today,day:r.asOf};
  const state=d=>{const [row]=daily({...base,...d},data,63,rule);return [row.thesis[0].now,row.metrics.adverse,row.metrics.events,packet([row],[]).coverageDays,row.warnings.filter(w=>/news/i.test(w)).join()];};
  assert.deepEqual(state({stories:[],dates:0}),['Missing',null,null,0,'No news collected']);
  assert.deepEqual(state({stories:[{...s,direct:['other']}],dates:12}),['Missing',null,0,12,'No news on this issuer']);
  assert.deepEqual(state({stories:[{...s,title:'HDFC Bank wins an award'}],dates:12}),['Within',0,1,12,'']);
  assert.deepEqual(state({stories:[{...s,title:'HDFC Bank service disruption hits payments'}],dates:12}),['Review',1,1,12,'']);
  const [row]=daily({...base,stories:[],dates:0},data,63,rule);
  for(const k of ['adverse','positive','events'])assert.equal(row.answers.find(x=>x.key===k).value,null);
  // The daily monitor reads the same rule the same way.
  const plan={financials:[],rules:rule,shocks:[]};
  assert.equal(monitor({...base,stories:[],dates:0,book:[{...h,flags:[]}]},plan).checks[0][5],'Missing');
});
