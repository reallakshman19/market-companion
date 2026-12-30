import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseFiling, evidencePacket } from '../../shared/rank/fundamentals.js';
import { filings } from './cementHistory.mjs';

const run=x=>analyseFiling(x,x,x.asOf);
const copy=()=>structuredClone(filings[0]);
const keys=r=>r.findings.filter(x=>x.group==='Cement operations').map(x=>x.key);
const ratios=[
  [135.83,119.04,75955.13,70908.14,18419.15,17459.83],
  [360.64/10,355.41/10,18037.33,19476.68,4472.95,4154.53],
  [65.2,59.2,35044.76-1347.06,33159.64-351.71,8347.84,8301.19],
];
for (const [i,row] of filings.entries()) {
  test(row.symbol+' FY25 ratios use filed comparisons and dated inputs',async()=>{
    const [v,w,x,y,e,f]=ratios[i];
    const expected={cementVolume:(v-w)*100/w,cementRevenue:x*10/v,cementMove:100*(x*w-y*v)/(y*v),
      cementPower:e*10/v,cementTransport:f*10/v};
    const {report:r}=await evidencePacket(run(row));
    assert.deepEqual(keys(r),Object.keys(expected));
    for(const key of keys(r)) {
      const item=r.findings.find(t=>t.key===key);
      assert(Math.abs(item.value-expected[key])<1e-8);
      assert(r.thesis.revisit.some(t=>t.evidence.includes(item.id)));
      for(const id of item.inputIds) {
        const fact=r.facts.find(t=>t.id===id);
        assert(fact.location && fact.source===row.annual[1].source && fact.published===item.knownOn);
      }
    }
    assert(!('score' in r));
  });
}
test('Incompatible ISIN, scope, unit or accounting basis cannot supply ratios',()=>{
  for(const patch of [{isin:filings[1].isin},{basis:'standalone'},{unit:'USD million'}]) {
    assert.deepEqual(keys(run({...copy(),...patch})),[]);
  }
  const x=copy();
  x.annual[1].cement.scope=filings[1].annual[1].cement.scope;
  assert.deepEqual(keys(run(x)),[]);
});
test('Unavailable or invalid dispatch denominator cannot generate unit amounts',()=>{
  for(const value of [undefined,0,-1,'135.83',Infinity]) {
    const x=copy();
    x.annual[1].cement.volumeMt=value;
    assert.deepEqual(keys(run(x)),[]);
  }
});
test('Mixed releases, short periods and future rows cannot drive growth',()=>{
  for(const patch of [{source:filings[1].annual[0].source},{months:15},{published:'2025-07-29'}]) {
    const x=copy();
    Object.assign(x.annual[0],patch);
    assert.deepEqual(keys(run(x)),['cementRevenue','cementPower','cementTransport']);
  }
});
test('Unavailable costs are not zero and missing revenue preserves physical growth',()=>{
  const x=copy();
  delete x.annual[1].sales;
  delete x.annual[1].cement.freight;
  x.annual[1].cement.powerFuel=-1;
  assert.deepEqual(keys(run(x)),['cementVolume']);
});
test('Conventional analysis remains usable without the optional data',()=>{
  const x=copy(),withCement=run(x);
  for (const r of x.annual) delete r.cement;
  const plain=run(x);
  assert(!plain.cement);
  assert.deepEqual(plain.findings,withCement.findings.filter(f=>f.group!=='Cement operations'));
});
