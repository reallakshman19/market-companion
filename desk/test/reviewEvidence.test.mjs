import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {retention,savedReview} from '../server/retention.mjs';
import {history,measures} from '../server/reviewhistory.mjs';
import {calibration,bases} from '../../shared/rank/research.js';
import {checkpoint} from '../../shared/book/windows.js';

test('Blind labels bind to exact sources, preserve zeros and separate a pending second reader',()=>{
  const s=[{day:'2026-12-24',names:['TCS'],title:'TCS results date',url:'https://a.in/'}];
  const header='Day,URL,Title,A,B\n',line='2026-12-24,https://a.in/,TCS results date,0,';
  const read=x=>calibration(s,header+x);
  for(const v of [line+'2',line.replace('date','news'),line.replace('a.in','b.in'),line+'\n'+line,line.replace(',0,',',,1')])assert.throws(()=>read(v));
  assert.equal(read(line).b,'Pending');
  assert.equal(read(line+'1').agreement,'0/1 (0.0%)');
  assert.equal(read(line+'0').a,'1/1 (100.0%)');
});

test('Same close required and losses never produce a ratio',()=>{
  const v={symbol:'LT',price:4220,day:'2026-12-24',currency:'INR',eps:117.30,pe:35.98,source:'https://stockanalysis.com/quote/nse/LT/statistics/',basis:'Trailing'};
  const row=edit=>bases({...v,bases:[{...v,...edit}]},{total:129.82,rows:[v]}).at(-1);
  for(const bad of [{day:'2026-12-23'},{price:4219},{symbol:'TCS'},{currency:'USD'},{source:''},{eps:null}])assert.equal(row(bad)[0],'Excluded');
  assert.equal(row({eps:-1,pe:null})[3],null);
  assert.equal(row({})[6],'Matches rounded P/E');
  assert.equal(row({eps:129.82})[6],'Review basis');
});

test('Selective archive import, collision and journal protection',t=>{
  const db=createStore(':memory:');t.after(()=>db.close());
  const routes=retention(db),call=(name,body)=>routes['POST /personal/'+name]({body});
  const packet={run:'one',workflow:'Research',news:[],analysis:{metrics:[]}};
  const {id}=call('retain',{packet}),file=call('backup',{id});
  assert.throws(()=>call('import',{...file,sha256:'bad'}));
  assert.throws(()=>call('remove',{id,run:'two'}));
  assert.throws(()=>call('age',{days:-1}));
  call('age',{days:30});assert.equal(savedReview(db).age,30);
  db.putDoc('investmentMemo','note',{snapshotId:id});
  assert.throws(()=>call('remove',{id,run:'one'}));
  db.dropDoc('investmentMemo','note');
  call('remove',{id,run:'one'});
  assert.equal(call('import',file).status,'Restored');
  assert.deepEqual(call('backup',{id}),file);
  assert.equal(call('import',file).status,'Already present');
  db.putDoc('researchArchive',id,{packet,reply:'later'});
  assert.throws(()=>call('import',file));
});

test('Sample dispersion, peak loss, gaps, future marks, unknown index and short windows',t=>{
  const db=createStore(':memory:');t.after(()=>db.close());
  const key='NSE_INDEX|Nifty 50';
  const run=(windows,indices=[key])=>history(db,[],'2026-12-24',{windows,indices});
  assert.throws(()=>run([1]));assert.throws(()=>run([2],['unknown']));
  for(const p of [[1,0,2],[1,null,2],[1,2]])assert.deepEqual(measures(p),[null,null,null]);
  const [gain,vol,dd]=measures([100,110,99]);
  assert.ok(Math.abs(gain+1)<1e-10&&Math.abs(vol-Math.sqrt(200))<1e-10&&Math.abs(dd+10)<1e-10);
  assert.equal(measures([100,100,100])[1],0);
  db.putDays(key,[20261222,20261223,20261224,20261228].map(d=>[d,100,100,100,100,0,0]));
  const r=run([2,3]);assert.equal(r.paths.length,3);assert.equal(r.rows[1][7],null);
  assert.equal(r.rows[3][8],'Incomplete');
});

test('Future, duplicate, blank, stale and missing observation handling',()=>{
  const days=Array.from({length:14},(_,i)=>({day:'2027-01-'+String(i+1).padStart(2,'0'),current:i===5,future:i>5}));
  const header='Date (Muscat),Observation source,Rank date,Evidence gap\n';
  const line='2027-01-01,Review,2026-12-24,none\n';
  const r=checkpoint(header+line+line+'2027-01-02,,2026-12-24,none\n2027-01-03,Review,2027-01-04,none\n2027-01-04,Review,2027-01-01,missing\n2027-01-07,Review,2027-01-07,none',days);
  assert.deepEqual(r.ledger.slice(0,7).map(x=>x[1]),['Duplicate','Missing source','Check rank date','Evidence gap','Missing','Due or missing','Future']);
  assert.equal(r.ignored,1);
  assert.deepEqual(r.summaries.map(x=>x.slice(2,6)),[[0,1,4,2],[0,1,4,9]]);
  assert.equal(checkpoint(header+line,days).summaries[0][2],1);
});
