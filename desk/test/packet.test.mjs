import test from 'node:test';
import assert from 'node:assert/strict';
import { statements,analyse } from '../../shared/rank/analysis.js';
import { events } from '../../shared/rank/events.js';
import { build,assess,encode } from '../page/parts/packet.js';

const x={symbol:'TCS',day:'2026-12-24',price:2474.9,eps:142.64,book:329,
  source:'https://www.screener.in/company/TCS/consolidated/',quote:'https://stockanalysis.com/quote/nse/TCS/statistics/',
  years:{2026:{Sales:267021,'Net Profit':49454}}};
const d={book:[{symbol:'TCS',qty:15,close:x.price}],today:'2026-12-27',stories:[]};
test('Reject invalid or ambiguous statement series and preserve missing denominators',()=>{
  for(const change of [{day:'2026-12-28'},{symbol:''},{price:0},{source:'javascript:alert(1)'},{years:{2027:{}}}])
    assert.throws(()=>statements(JSON.stringify([{...x,...change}]),d.today));
  assert.throws(()=>statements(JSON.stringify([x,x]),d.today));
  for(const eps of [null,0,-1])assert.ok(!analyse({...x,eps},[x]).metrics.some(m=>m.name==='P/E'));
  assert.ok(!analyse(x,[x]).metrics.some(m=>m.name==='Peer P/E'));
});
test('Research supports all workflows and separates claims from interpretation',()=>{
  for(let i=0;i<10;i++){
    const p=build(d,null,[x],x.symbol,i,false,[]);
    for(const f of ['md','json','csv','txt'])assert.ok(encode(p,f).includes(p.run));
    assert.ok(!('quantity' in p.positions[0]));
    const c=p.analysis.metrics.find(m=>m.name==='P/E');
    assert.ok(Math.abs(c.value-17.350673)<0.000001);
    const r={run:p.run,workflow:p.workflow,claims:[c],newsIds:[],interpretation:'Review',context:'Review',counterargument:'Review',gaps:'Review',followUp:'Review'};
    const read=o=>assess(p,JSON.stringify({...r,...o})).rows[0][3];
    assert.equal(read({}),'Numeric match');
    for(const m of [{period:'old'},{value:0},{unit:'%'},{id:'missing'}])assert.notEqual(read({claims:[{...c,...m}]}),'Numeric match');
    for(const o of [{run:''},{workflow:''},{context:''}])assert.throws(()=>read(o));
    assert.equal(read({claims:[],newsIds:['N1']}),'Unknown story');
  }
});
test('One vote for a proposed dividend, retain dates and other issuers',()=>{
  const a={day:x.day,companies:['TCS'],title:'TCS to consider interim dividend with Q3 results',tone:1};
  const b={...a,title:'TCS Q3 results, dividend announcement date and time',tone:1};
  assert.equal(events([a,b])[0].sources.length,2);
  for(const change of [{day:'2026-12-23'},{companies:['INFY']},{title:'TCS Q3 dividend approved'}])assert.equal(events([a,{...b,...change}]).length,2);
});
