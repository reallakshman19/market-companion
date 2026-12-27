import test from 'node:test';
import assert from 'node:assert/strict';
import {exposure,preferences} from '../../shared/rank/exposure.js';
import {reconcileEPS} from '../../shared/rank/context.js';
import {reading} from '../../shared/rank/reading.js';
import {fieldWindows} from '../../shared/book/windows.js';
import {createStore} from '../server/store.mjs';
import {retention,savedReview} from '../server/retention.mjs';

test('Different reporting currencies never create a spurious multiple',()=>{
  const rows=['2025-12-31','2026-03-31','2026-06-30','2026-09-30'].map((end,i)=>({end,currency:'INR',eps:[23.36,38.70,29.96,37.80][i],source:'https://investors.larsentoubro.com/'}));
  const compare=comparison=>reconcileEPS({comparison,price:4220},{rows,total:129.86});
  assert.ok(Math.abs(compare(rows).pe-4220/129.82)<1e-10);
  assert.equal(compare(rows.map(r=>({...r,currency:'USD'}))).pe,null);
  for(const change of [{currency:'USD'},{source:''},{eps:null},{end:rows[1].end}])assert.equal(compare([{...rows[0],...change},...rows.slice(1)]),null);
});
test('Keep coverage, concentration and zero prices explicit',()=>{
  const held=[{symbol:'TCS',value:37123.5,group:'IT',impact:-376.50},{symbol:'INFY',value:null}];
  const r=exposure(held,{single:25,sector:100});
  assert.equal(r.missing,1);assert.equal(r.rows[0][3],'Review');assert.equal(r.rows[1][3],'Within');
  assert.equal(r.rows[7][1],1);assert.equal(r.rows[6][1],1.004);
  assert.equal(exposure([]).rows[0][1],null);
  for(const v of [{single:101},{issuers:0.2},{move:-1},{sector:'4'},{down:NaN}])assert.throws(()=>preferences(v));
});
test('Snapshots keep replies separate and avoid repeat writes',t=>{
  const store=createStore(':memory:');t.after(()=>store.close());
  const routes=retention(store);
  const save=body=>routes['POST /personal/retain']({body}).id;
  const packet={run:'TCS-2026-12-27',workflow:'Valuation',analysis:{metrics:[]},news:[]};
  const a=save({packet});assert.equal(save({packet}),a);assert.notEqual(save({packet,reply:'Review'}),a);
  assert.equal(savedReview(store).snapshots.length,2);
  assert.deepEqual(routes['POST /personal/restore']({body:{id:a}}).packet,packet);
  assert.throws(()=>save({}));assert.throws(()=>routes['POST /personal/restore']({body:{id:'missing'}}));
});
test('Observed price takes priority over a proposed action, risks stay visible',()=>{
  assert.equal(reading('Vedanta Aluminium shares fall 4% ahead of board meet to consider share buyback').signal,-1);
  assert.equal(reading('Kotak Bank faces major outage across India').signal,-1);
  assert.equal(reading('HCLTech bags IT outsourcing deal').signal,1);
  assert.equal(reading('Stocks to watch: HCLTech').signal,0);
  assert.equal(reading('Stock split record date').signal,0);
});
test('Future observations never count as completed',()=>{
  const days=Array.from({length:14},(_,i)=>({day:'2027-01-'+String(i+1).padStart(2,'0'),future:i>0}));
  const input='Date (Muscat),Observation source,Rank date,Evidence gap\n2027-01-02,Review,2027-01-02,none';
  assert.deepEqual(fieldWindows(input,days).map(r=>[r[2],r[7]]),[[0,6],[0,13]]);
});
