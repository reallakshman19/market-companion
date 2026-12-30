import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseFiling, evidencePacket } from '../../shared/rank/fundamentals.js';
import { filings } from './aluminiumHistory.mjs';

const run=x=>analyseFiling(x,x,x.asOf);
const metric=(r,k)=>r.findings.find(f=>f.key===k);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);
const history=()=>structuredClone(filings[0]);
const rows=[
  [4045.51/11113.16,1526.46/9556.53,3165.94/16787.63,460137/463428],
  [16262/38268,9161/32382,14396/238496,1323/1331],
  [17798/58522,9657/48371,22599/150725,2422/2370],
];
for (const [i,x] of filings.entries()) {
  test(x.symbol+' FY25 operating measures trace to dated filing inputs',async()=>{
    const r=run(x);
    const [margin,prior,power,production]=rows[i];
    close(metric(r,'alMargin').value,100*margin);
    close(metric(r,'alMove').value,100*(margin-prior));
    close(metric(r,'alPower').value,100*power);
    close(metric(r,'alVolume').value,100*(production-1));
    close(metric(r,'alPrice').value,100*(2525/2200-1));
    assert.equal('score' in r,false);
    const {report}=await evidencePacket(r);
    for(const f of report.findings.filter(f=>f.group==='Aluminium operations')) {
      const sources=f.inputIds.map(id=>report.facts.find(t=>t.id===id));
      assert.equal(f.knownOn,sources.map(s=>s.published).sort().at(-1));
      assert.ok(sources.every(s=>s.location && s.source && s.published<=r.asOf));
    }
    assert.ok(r.thesis.revisit.some(v=>v.evidence.includes(metric(r,'alMove').id)));
  });
}
test('optional disclosure stays out of ordinary reports',()=>{
  const x=history();
  x.annual.forEach(a=>delete a.aluminium);
  const r=run(x);
  assert.equal('aluminium' in r,false);
  assert.ok(!r.coverage.some(a=>a.group==='Aluminium operations'));
});
test('a later or wrong-period market quote cannot enter the ratio',()=>{
  for(const patch of [{published:'2025-09-03'},{end:'2024-03-31'},{source:'unavailable'}]){
    const x=history();
    Object.assign(x.annual[1].aluminium.lme,patch);
    const r=run(x);
    assert.equal(metric(r,'alPrice'),undefined);
    assert.equal(r.facts.filter(a=>a.field==='alBenchmark').length,1);
    assert.ok(metric(r,'alMargin'));
  }
});
test('mismatched segment, standalone accounts and wrong ISIN cannot supply group margin',()=>{
  for(const field of ['basis','isin','scope','measure','unit']){
    const x=history();
    if(field==='basis') x.basis='standalone';
    else if(field==='isin') x.isin=filings[1].isin;
    else if(field==='unit') x.unit='USD million';
    else x.annual[1].aluminium[field]=filings[1].annual[1].aluminium[field];
    const r=run(x);
    assert.equal(metric(r,'alMargin'),undefined);
    assert.ok(metric(r,'margin'));
  }
});
test('no zero denominators or inferred energy observations',()=>{
  const x=history();
  x.annual[0].aluminium.outputKt=0;
  delete x.annual[1].aluminium.powerFuel;
  x.annual[1].aluminium.revenue=0;
  const r=run(x);
  for(const k of ['alPower','alVolume','alMargin','alMove'])assert.equal(metric(r,k),undefined);
  assert.ok(metric(r,'alPrice'));
});
test('a scope change preserves current margin but prevents a misleading change',()=>{
  const x=history();
  x.annual[0].aluminium.scope=filings[1].annual[0].aluminium.scope;
  const r=run(x);
  assert.ok(metric(r,'alMargin'));
  assert.equal(metric(r,'alMove'),undefined);
  assert.equal(metric(r,'alVolume'),undefined);
});
