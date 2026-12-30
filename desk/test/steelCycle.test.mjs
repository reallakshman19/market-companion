import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseFiling, evidencePacket } from '../../shared/rank/fundamentals.js';
import { steelMeasures, isSteel } from '../../shared/rank/steelCycle.js';
import { tata } from './steelHistory.mjs';
import { tcs, bank, steel } from './fundamentalHistory.mjs';

const run = x=>analyseFiling(x,x,x.asOf);
const metric = (r,k)=>r.findings.find(x=>x.key===k)?.value;
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);
for (const [year,n,margin,losses] of [[2022,7,8190/156294,2],[2024,9,8075/243353,3],[2025,10,(3174/218543+8075/243353)/2,3]]) {
  test('Tata Steel annual history '+year,async()=>{
    const x=tata(year,n),r=run(x);
    assert.equal(r.steel.ends.length,n);
    close(metric(r,'steelMargin'),100*margin);
    close(metric(r,'steelGap'),metric(r,'margin')-100*margin);
    assert.equal(metric(r,'steelLosses'),losses);
    assert.equal(metric(r,'steelConversion'),undefined);
    const refs=new Set(r.facts.map(f=>f.id));
    assert.equal(refs.size,r.facts.length);
    assert.ok(r.findings.every(f=>f.inputIds.every(id=>refs.has(id)) && f.knownOn<=x.asOf));
    assert.ok(r.findings.find(f=>f.key==='steelGap').inputIds.length===2*n);
    assert.equal('score' in r,false);
    assert.deepEqual(await evidencePacket(r),await evidencePacket(run({...x,annual:x.annual.slice().reverse()})));
  });
}
test('price to book uses parent equity and closing count. Cash uses purchases, not total investing flow',()=>{
  const r=run(tata(2025,10));
  close(metric(r,'steelPB'),153.01*1247.1847611/91169.63);
  close(metric(r,'pe'),153.01/2.74);
  close(metric(r,'steelUnit'),258020/30.96);
  close(metric(r,'free'),7841.29);
  close(metric(r,'netLeverage'),82579/25802);
  assert.equal(metric(r,'profitGrowth'),undefined);
});
test('later documents and stale closes cannot rewrite a historical analysis',()=>{
  const x=tata(2025,9);
  x.asOf='2024-05-29';
  const r=run(x);
  assert.deepEqual(r.findings,run(tata(2024,9)).findings);
  assert.ok(r.facts.every(f=>f.published<=x.asOf));
  const old=tata(2025,10);
  old.quote.day='2025-06-06';
  assert.equal(metric(run(old),'steelPB'),undefined);
});
test('a missing or short year cannot be silently replaced by an older observation',()=>{
  for (const drop of [false,true]) {
    const x=tata(2025,7);
    if (drop) x.annual.splice(6,1); else x.annual[6].months=9;
    const r=run(x);
    assert.equal(r.steel.ends.length,6);
    assert.equal(metric(r,'steelGap'),undefined);
    assert.equal(metric(r,'steelUnit')>0,true);
  }
});
test('steel remains optional, issuer specific and scope specific',()=>{
  assert.equal(run(steel).steel,undefined);
  assert.equal(isSteel(tcs),false);
  for (const patch of [tcs,bank,{isin:tcs.isin},{basis:'standalone'},{unit:'USD million'},{steelYears:6}]) {
    assert.throws(()=>run({...tata(2024,7),...patch}));
  }
  const x=tata(2025,10);
  x.annual.at(-1).ordinaryShares=1247.1847611;
  assert.throws(()=>run(x));
});
test('no unit economics with zero volume and no invented book multiple with missing equity',()=>{
  const x=tata(2025,10);
  x.annual.at(-1).deliveriesMt=0;
  delete x.annual.at(-1).ownerEquity;
  const r=run(x);
  for (const k of ['steelSales','steelUnit','steelPB']) assert.equal(metric(r,k),undefined);
  assert.ok(metric(r,'pe')>0);
});
test('a negative prior margin stays in the cycle even for an odd window',()=>{
  const rows=tata(2022,7).annual.reverse();
  const a=steelMeasures(rows,7);
  assert.equal(a.find(x=>x.key==='steelPAT').value,8190);
  assert.equal(a.find(x=>x.key==='steelLosses').value,2);
});
