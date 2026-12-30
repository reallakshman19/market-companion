import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseFiling, analyseCompany, evidencePacket } from '../../shared/rank/fundamentals.js';
import { parseColumns } from '../../shared/rank/filingTable.js';
import { NO_LENDER_CHECK } from '../../shared/rank/lenders.js';
import { extensions, businessType } from '../../shared/rank/fundamentalSectors.js';
import { history, tcs, infy, bank, itc, steel, dhfl, srei, reliance } from './fundamentalHistory.mjs';

const run = (input, asOf = input.asOf) => analyseFiling(input, { ...input, asOf }, input.asOf);
const values = report => Object.fromEntries(report.findings.map(x => [x.key, x.value]));
// Re-entered amounts from the linked reports. Do not derive expectations from the import.
const examples = {
  TCS: { salesGrowth: 14431/240893*100, profitGrowth:2698/46099*100, conversion:48908/48797,
    roa:48797/153039*100, roe:48797/93545*100, pe:3231.50/134.19 },
  INFY: { salesGrowth:715/18562*100, profitGrowth:-7/3169*100, operatingMargin:4071/19277*100,
    liabilityRatio:6164/17419*100, roa:3162/16971*100, roe:3162/10930*100 },
  HDFCBANK: { depositGrowth:346728.62/2397986.28*100, advancesGrowth:134747.09/2484861.52*100,
    loansDeposits:2619608.61/2744714.90*100, capitalMove:0.75, debtGrowth:-114222.17/662153.07*100, roa:67347.36/3763911*100 },
  ITC: { salesGrowth:7721.35/73891.43*100, profitGrowth:14301.12/20751.36*100, continuingGrowth:-154.35/20190.82*100,
    discontinued:15016.01, continuingMargin:20036.47/81612.78*100, conversion:17627.04/35052.48 },
  TATASTEEL: { salesGrowth:-10628/229171*100, profitChange:8084, margin:3174/218543*100,
    ebitdaMargin:25802/218543*100, ebitdaGrowth:2400/23402*100, netLeverage:82579/25802 },
  DHFL: { profitGrowth:-1724/2896*100, roa:1172/99935*100, nnpaMove:-0.02, capitalMove:-3.83 },
  SREINFRA: { profitGrowth:-398.03/486.78*100, salesGrowth:-542.43/6516.87*100 },
  RELCAPITAL: { profitChange:5917, roa:157/31045.5*100 },
};

for (const c of history) test('issuer comparison and claim trail ' + c.symbol, async () => {
  const result = run(c), metrics = values(result);
  for (const [key, expected] of Object.entries(examples[c.symbol])) {
    assert.ok(Math.abs(metrics[key] - expected) < 1e-8, key + ' got ' + metrics[key] + ', expected ' + expected);
  }
  assert.equal(result.coverage.length, 5);
  assert.equal(Object.hasOwn(result,'score'),false);
  const ids = new Set([...result.findings,...result.facts].map(x=>x.id));
  assert.equal(ids.size,result.findings.length+result.facts.length);
  for (const m of result.findings) {
    assert.ok(Number.isFinite(m.value) && m.formula && m.reason && m.unit && m.period && m.basis && m.knownOn <= c.asOf);
    assert.ok(m.inputIds.length && m.inputIds.every(id=>result.facts.some(f=>f.id===id && f.source.startsWith('https:') && f.location)));
  }
  for (const claim of [...result.thesis.supporting,...result.thesis.opposing,...result.thesis.revisit]) {
    assert.ok(claim.evidence.length && claim.evidence.every(id=>ids.has(id)));
  }
  assert.deepEqual(await evidencePacket(JSON.parse(JSON.stringify(result))),await evidencePacket(result));
});

test('a later filing cannot enter a replay, and a same-day conflict cannot win by row order', () => {
  const before = run(itc,'2025-05-21');
  assert.equal(before.facts.length,0);
  assert.equal(before.findings.length,0);
  assert.equal(before.period,undefined);
  const duplicate = { ...itc, annual:[...itc.annual,itc.annual[1]] };
  assert.throws(()=>run(duplicate),/duplicate/);
  assert.throws(()=>run({...duplicate,annual:[...duplicate.annual].reverse()}),/duplicate/);
  assert.deepEqual(run({...itc,annual:[...itc.annual].reverse()}),run(itc));
});
test('reject crossed issuers, currency, scope and invalid inputs', () => {
  assert.throws(()=>analyseFiling(tcs, infy, infy.asOf), /symbol/);
  for (const patch of [{basis:bank.basis}, {unit:infy.unit}, {isin:infy.isin}, {source:'javascript:void(0)'}, {profit:'48,797'}]) {
    assert.throws(()=>run({...tcs,annual:[tcs.annual[0],{...tcs.annual[1],...patch}]}));
  }
  assert.throws(()=>run({...bank,kind:'lender'}));
  assert.throws(()=>run({...tcs,quote:{...tcs.quote,currency:'USD'}}));
  assert.throws(()=>run({...tcs,quote:{...tcs.quote,isin:infy.isin}}));
  assert.throws(()=>run(tcs,'2025-04-12'));
});
test('a loss, a demerger and financing each require different explanations', () => {
  assert.equal(values(run(steel)).profitGrowth,undefined);
  assert.ok(run(steel).thesis.supporting.some(x=>/loss/.test(x.text)));
  assert.ok(run(itc).thesis.opposing.some(x=>x.evidence.length===2));
  assert.equal(values(run(itc)).margin,undefined);
  assert.equal(values(run(bank)).conversion,undefined);
  assert.ok(run(bank).missing.some(x=>x.key==='nnpa'));
  for (const c of [dhfl,srei,reliance]) {
    assert.ok(run(c).warnings.includes(NO_LENDER_CHECK));
    assert.equal(values(run(c)).loansDeposits,undefined);
  }
  assert.equal(businessType('HDFCAMC'),'company');
  assert.equal(businessType('BAJFINANCE'),'lender');
  assert.equal(businessType('SBILIFE'),'insurer');
  assert.ok(Object.keys(extensions).length>=6);
});
test('stale earnings, missing history, odd duration and close timing stay visible', async () => {
  assert.equal(values(run(tcs,'2025-04-10')).pe,undefined);
  assert.equal(values(run({...tcs,quote:{...tcs.quote,day:'2025-04-10'}})).pe,undefined);
  const one = run({...tcs,annual:tcs.annual.slice(1)});
  assert.equal(values(one).roa,undefined);
  assert.ok(one.missing.some(x => x.key==='salesGrowth'));
  const omitted = run({...tcs,annual:[{...tcs.annual[0],months:15},tcs.annual[1]]});
  assert.equal(values(omitted).roe,undefined);
  assert.ok(omitted.warnings.some(x=>x.includes('twelve months')));
  assert.notEqual((await evidencePacket(one)).runId,(await evidencePacket(run(tcs))).runId);
});
test('tabular input matches the signed release, and malformed columns cannot shift a balance', () => {
  const [b,a]=infy.annual;
  const meta={...infy,...a,priorEnd:b.end};
  const input = parseColumns(infy,meta,'sales\t19277\t18562\nop\t4071\t3834\nprofit\t3162\t3169');
  assert.equal(values(run(input)).operatingMargin,values(run(infy)).operatingMargin);
  assert.throws(()=>parseColumns(infy,meta,'sales\t19,277'));
  assert.throws(()=>parseColumns(infy,meta,'sales\t19277\nsales\t18562'));
});

test('the cache mapper preserves actual TCS amounts but never grants publication status', async () => {
  const { SHAPES } = await import('../server/calc/company.mjs');
  // Offline transcription of the public accounts into provider line names, not a live receipt.
  const input = (field,label) => ({category:label,particular:label,
    history:tcs.annual.map(r=>({period:'Mar '+r.end.slice(0,4), value:r[field]}))});
  const income = SHAPES.income({ income_statement:[input('profit','net_profit'),input('sales','revenue')],
    full_statement:[input('eps','EPS - Basic')] });
  const cash = SHAPES.cash({cash_flow:[input('cash','operating')]});
  const at=Date.parse(tcs.asOf);
  const snapshot={about:tcs,researchDay:tcs.asOf,income,cash,incomeKind:tcs.basis,cashKind:tcs.basis,incomeAt:at,cashAt:at};
  const cache=analyseCompany(snapshot);
  assert.equal(values(cache).conversion,values(run(tcs)).conversion);
  assert.equal(cache.facts.find(x=>x.field==='eps').value,134.19);
  assert.equal(values(cache).pe,undefined);
  assert.ok(cache.facts.every(x=>x.received&&!x.published));
  assert.equal(cache.feed.length,8);
  for (const change of [{cashKind:bank.basis},{cashEmpty:true},{staleAccounts:['cash']},{cashAt:undefined},{cashAt:at+86400000}]) {
    assert.equal(values(analyseCompany({...snapshot,...change})).conversion,undefined);
  }
  for (const about of history.slice(0,5)) {
    const withoutFeed=analyseCompany({about,researchDay:about.asOf});
    assert.equal(withoutFeed.feed.filter(x=>x.status==='Missing').length,8);
    assert.equal(withoutFeed.findings.length,0);
  }
});
