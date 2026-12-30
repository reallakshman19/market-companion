import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {researchLog} from '../server/researchLog.mjs';
import {signal,events,blind,consolidate} from '../../shared/rank/economicEvents.js';
import {capture,compareBrief,compareQuote,enrich,revisionView} from '../../shared/rank/briefChanges.js';

const symbol='HDFCBANK',key='NSE_EQ|INE040A01034',date='2026-12-28',source='https://www.screener.in/company/HDFCBANK/';
const bank=[{end:'Jun 2026',gnpa:1.17,nnpa:0.41},{end:'Sep 2026',gnpa:1.11,nnpa:0.37}];
const quote={symbol,source,date,stamp:'10:15 a.m.',price:859.8,pe:16.6,bank,bankSource:source};
const item={day:'2026-12-24',title:'HDFC Bank glitch caused duplicate SMS alerts',url:source,direct:[key]};
test('grouping respects dates, roles and quantities',()=>{
  const run=(x,opt)=>events([item,{...item,url:source+'a',...x}],key,symbol,date,opt);
  assert.equal(run({}).length,1);
  assert.equal(run({day:'2026-12-23'},{days:0}).length,2);
  assert.equal(run({day:'2026-12-21'}).length,2);
  assert.equal(run({day:'2026-12-29'}).length,1);
  assert.equal(run({title:item.title+' 20'}).length,2);
  assert.equal(run({names:['HDFCBANK','ITC']}).length,2);
  assert.equal(signal('TATASTEEL','Devson secures repeat orders from Tata Steel Limited').role,'buyer');
  assert.equal(signal(symbol,'HDFC Bank denies data breach').direction,0);
});
test('blind review excludes decisions and separate disagreements survive',()=>{
  const groups=events([item,{...item,day:'2026-12-20',url:source+'b'}],key,symbol,date);
  const x=blind(groups).events[0];
  for(const k of ['direction','role','counter','reason','weight','value'])assert.ok(!(k in x));
  const a=consolidate(groups,groups.map((g,i)=>({id:g.id,anchor:x.id,direction:i?1:-1})));
  assert.equal(a.length,1);
  assert.equal(a[0].impact,'Conflicting');
  assert.equal(a[0].reports,2);
  assert.equal(groups.length,2);
});
test('incremental quote retention excludes stale updates and foreign symbols',t=>{
  const store=createStore(':memory:');t.after(()=>store.close());
  const rows=[{key,symbol,annual:[],quarters:bank,metrics:{eps:52.02},inputs:{asOf:date}}];
  const run=list=>researchLog(store,date,rows,{observations:list}).finish(rows);
  for(const change of [{price:0},{pe:-3},{date:'2026-12-29'},{bank:bank.toReversed()},{stamp:'25:00'},{symbol:'OTHER'},{bankSource:''}])
    assert.throws(()=>run([{...quote,...change}]));
  assert.equal(run([quote]).quotes.length,1);
  assert.equal(run([quote]).runs.at(-1).changed,0);
  assert.equal(run([{...quote,stamp:'9:15 a.m.'}]).runs.at(-1).older,1);
  const log=run([{...quote,price:860},{...quote,symbol:'OTHER'}]);
  assert.equal(log.quotes.length,2);
  assert.equal(log.versions.length,1);
  assert.equal(log.runs.at(-1).excluded,1);
  const view=revisionView(rows,log);
  assert.equal(view.banks.length,2);
  assert.equal(view.banks[1].grossChange.toFixed(1),'-6.0');
  assert.equal(view.banks[1].netChange.toFixed(1),'-4.0');
  assert.equal(view.quotes[0].calc.toFixed(4),'16.5283');
  for(const eps of [null,0,-1,Infinity,NaN])assert.equal(compareQuote(quote,eps).calc,null);
  assert.equal(revisionView([],log).quotes.length,0);
  assert.equal(researchLog(store,date,rows,{clear:true}).versions.length,0);
  assert.equal(run(undefined).quotes.length,0);
});
test('brief keeps rule transitions, missing prices and sources, scoped to selection',()=>{
  const row={symbol,metrics:{price:859.8},thesis:[{metric:'price',limit:860,op:'<',now:'Review',current:859.8}],groups:[],inputs:{source}};
  const now=capture([row],date),prior=capture([{...row,thesis:[]},{...row,symbol:'OTHER'}],'2026-12-23');
  const diff=compareBrief(prior,now);
  assert.ok(diff.some(r=>r[6]==='New rule'));
  assert.ok(diff.some(r=>r[6]==='Absent from current brief'));
  assert.ok(diff.some(r=>r[6]==='Missing'));
  assert.ok(compareBrief(now,prior).some(r=>r[6]==='Rule removed'));
  const x=enrich({},[row],{quotes:[],versions:[],runs:[]},[],prior,date);
  assert.equal(x.previous.positions.length,1);
  assert.equal(x.current.positions[0].rules[0].current,859.8);
});
