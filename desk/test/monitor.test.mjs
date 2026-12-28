import test from 'node:test';
import assert from 'node:assert/strict';
import {labels,business,stress,monitor,study} from '../../shared/rank/monitor.js';
import {benchmarks} from '../../shared/rank/valuationStudy.js';

const item={symbol:'TCS',key:'NSE_EQ|INE467B01029',value:37123.5,close:2474.9,flags:[],group:'IT'};
const d={day:'2026-12-24',today:'2026-12-28',book:[item],stories:[]};
const empty={rules:[],shocks:[],financials:[]};
const source='https://www.tcs.com/';
test('Headlines preserve uncertainty and reject malformed labels',()=>{
  const r={symbol:'TCS',title:'TCS signs agreement',source,expected:0};
  for(const bad of [{source:''},{source:'file:local'},{expected:2},{symbol:null},{title:''}])assert.throws(()=>labels([{...r,...bad}]));
  assert.throws(()=>labels([r,r]));
  assert.equal(business('TCS','TCS faces tax demand')[0],-1);
  assert.equal(business('TCS','Court quashes tax demand')[0],1);
  assert.equal(business('TCS','Outage has no impact')[0],0);
  assert.equal(business('TCS','TCS eyes cybersecurity opportunity')[0],0);
  assert.equal(business('TCS','Yet to restore services after outage')[0],-1);
});
test('Event timing, no future prices and aligned closes',()=>{
  const e={...item,title:'Results',date:'2026-12-23',source};
  const prices=[{day:20261222,c:100},{day:20261223,c:104},{day:20261224,c:98}];
  const data=Object.fromEntries([...benchmarks,item.key].map(k=>[k,{symbol:item.symbol,prices}]));
  const run=(ev,n=[1])=>study(ev,data,n,d.today);
  for(const n of [[],[0],[-1],[1,1],[1.2]])assert.throws(()=>run([e],n));
  assert.throws(()=>run([e,e]));
  assert.equal(run([e],[3])[0][10],'Pending');
  assert.equal(run([e])[0][7],4);
  assert.equal(run([e])[0][9],0);
  assert.equal(run([{...e,symbol:'X'}])[0][10],'Issuer mismatch');
  assert.equal(run([{...e,date:'2026-12-01'}])[0][10],'No baseline');
});
test('Thesis rules require identity and usable values',()=>{
  const r={key:item.key,symbol:item.symbol,metric:'price',op:'<',limit:2500};
  const run=x=>monitor(d,{...empty,rules:[{...r,...x}]}).checks[0][5];
  for(const bad of [{metric:'unknown'},{op:'='},{limit:null},{limit:NaN},{key:''}])assert.throws(()=>run(bad));
  assert.equal(run({}),'Review');
  assert.equal(run({symbol:'OTHER'}),'Missing');
  assert.equal(run({metric:'roe'}),'Missing');
  assert.equal(run({limit:2474.9}),'Within');
});
test('Independent shock totals and exclusions',()=>{
  const r={scope:'Sector IT',shock:-20,name:'IT'};
  for(const bad of [{name:''},{scope:''},{shock:-101},{shock:Infinity},{shock:null}])assert.throws(()=>stress(d.book,[{...r,...bad}]));
  assert.throws(()=>stress(d.book,[r,r]));
  assert.equal(stress(d.book,[r]).totals[0][6],-7424.7);
  assert.equal(stress(d.book,[{...r,scope:'Other'}]).totals[0][6],0);
  assert.equal(stress([{...item,value:null}],[r]).totals[0][4],1);
});
test('Monitor excludes future and indirect headlines and identifies gaps',()=>{
  const r={title:'TCS faces tax demand',day:d.day,direct:[item.key],url:source};
  const run=(stories,book=d.book)=>monitor({...d,stories,book},empty);
  for(const x of [{day:'2027-01-01'},{direct:[]},{direct:['other']}])assert.equal(run([{...r,...x}]).news.length,0);
  assert.equal(run([r,r]).news.length,1);
  assert.equal(run([r],[]).daily.length,0);
  assert.equal(run([r]).daily[0][4],1);
  assert.equal(run([]).daily[0][6],'No rules');
  assert.equal(run([],[{...item,value:null}]).daily[0][2],null);
});
