import { rationale } from './pairReview.mjs';
import { hash } from './ideaEvidence.mjs';
import { caseRequest } from './casePrompts.mjs';

export const method='it8-criteria-v1';
const median=values=>{
  const a=values.slice().sort((a,b)=>a-b),m=Math.floor(a.length/2);
  return a.length%2?a[m]:(a[m-1]+a[m])/2;
};
const value=(v,suffix)=>v.toFixed(2)+suffix;
function beforeSpecials(report) {
  if(!report || ![report.extra.preTax,report.extra.exceptional].every(Number.isFinite)) return null;
  return report.extra.preTax-report.extra.exceptional;
}

function test(row,others,{earnings=1,cashPoints=0,marginPoints=0}={}) {
  if(row.blocks.length || others.length<2) return {tier:'withheld',checks:[],reason:row.blocks.join(' · ')||'At least two comparable peers required'};
  const d=row.data;
  const prior=row.reports.find(r=>r.end===(Number(row.latest.slice(0,4))-1)+row.latest.slice(4));
  const now=beforeSpecials(row.reports[0]),then=beforeSpecials(prior);
  const margin=median(others.map(r=>r.data.op)),multiple=median(others.map(r=>r.data.pe));
  if(!(then>0 && now!==null && d.pe>0 && multiple>0) || ![margin,d.cash,d.op].every(Number.isFinite))
    return {tier:'withheld',checks:[],reason:'Insufficient comparable earnings or peer data'};
  const checks=[
    {key:'growth',label:'Pre-tax profit before exceptional items',actual:100*(now/then-1),threshold:0,unit:'%',operator:'>',pass:now>then,
      basis:'Current ₹'+now.toFixed(2)+' crore vs ₹'+then.toFixed(2)+' crore a year ago. Subtract signed exceptional items from profit before tax.'},
    {key:'cash',label:'Operating cash / group profit',actual:d.cash+cashPoints,threshold:100,unit:'%',operator:'≥',pass:d.cash+cashPoints>=100,
      basis:'Cumulative cash conversion through '+row.cashPeriod+'.'},
    {key:'margin',label:'Operating margin',actual:d.op+marginPoints,threshold:margin,unit:'%',operator:'≥',pass:d.op+marginPoints>=margin,
      basis:'Compare with the median margin of the other eligible companies.'},
    {key:'valuation',label:'Trailing P/E',actual:d.pe/earnings,threshold:multiple,unit:'×',operator:'≤',pass:d.pe/earnings<=multiple,
      basis:'Compare the trailing multiple with the median of the other eligible companies.'},
  ];
  const failed=checks.filter(c=>!c.pass);
  const tier=!failed.length?'research':failed.length===1 && checks[0].pass?'conditional watch':'pass';
  return {tier,checks,reason:failed.length?failed.map(c=>c.label+' '+value(c.actual,c.unit)+' fails '+c.operator+' '+value(c.threshold,c.unit)).join(' · '):
    'Growing pre-tax earnings, cash backing, competitive margins and a below-or-equal peer multiple.'};
}

export function screen(rows) {
  // Use a canonical peer set. A firm never contributes to its own benchmark.
  return rows.slice().sort((a,b)=>a.symbol.localeCompare(b.symbol)).map(row=>{
    const peers=rows.filter(p=>p.symbol!==row.symbol && !p.blocks.length && p.latest===row.latest && p.large===row.large && p.cashPeriod===row.cashPeriod)
      .sort((a,b)=>a.symbol.localeCompare(b.symbol));
    const baseline=test(row,peers);
    const stress=[];
    if(baseline.checks.length){
      for(const [label,params] of [['Trailing earnings −10% at the same price',{earnings:0.9}],['Cash conversion −10 pp',{cashPoints:-10}],['Margin −1 pp',{marginPoints:-1}]]){
        const s=test(row,peers,params);
        stress.push({label,tier:s.tier,changed:s.tier!==baseline.tier});
      }
      for(const drop of peers){
        const s=test(row,peers.filter(r=>r!==drop));
        stress.push({label:'Without '+drop.symbol,tier:s.tier,changed:s.tier!==baseline.tier});
      }
    }
    const price=baseline.checks.find(c=>c.key==='valuation');
    const room=price?100*(price.threshold/price.actual-1):null;
    return {symbol:row.symbol,...baseline,peers:peers.map(p=>p.symbol),stress,room};
  });
}

export function investmentReview(rows,request,answer) {
  if(!answer || answer.runtime!=='0.20.0' || !Array.isArray(answer.votes) || answer.votes.length ||
    !answer.cases || Object.keys(answer.cases).length!==2*rows.length || hash(request)!==hash(caseRequest(rows))) {
    throw Error('The independent case and challenge are incomplete or inputs changed');
  }
  const reviews=screen(rows).map(base=>{
    const {symbol}=base,row=rows.find(r=>r.symbol===symbol);
    const first=rationale(answer.cases[symbol+'-case'],row,true);
    const second=rationale(answer.cases[symbol+'-challenge'],row,true);
    return reviewCompany(base,row,first,second,true);
  });
  return rankReviews(reviews);
}

// Shared with the retrospective comparison. No-model controls only run
// the disclosure and quality checks, without inventing analyst text.
export function reviewCompany(base,row,first={},second={},withModel=false) {
    const conditions=[];
    let decision=base.tier;
    if(row.reconciliation?.useBridge) conditions.push('Annual roll-forward used because quarterly owner earnings conflict');
    if(withModel && (!first.analysis || !second.analysis || first.analysis===second.analysis)){
      conditions.push('Two distinct readable assessments required');
      if(!row.reconciliation || base.tier!=='pass')decision='withheld';
    }
    const sources=row.primary.sources;
    if(row.primary.errors.length || !sources.some(s=>s.topic==='event' && s.sha256)) conditions.push('Incomplete PDF coverage');
    if(row.cashPeriod===row.latest && row.data.ar>row.data.sales) conditions.push('Receivables grew faster than sales');
    if(row.data.profit<=0 && row.data.profit!=null) conditions.push('Owner profit did not grow');
    if(!sources.some(s=>s.topic!=='event' && s.sha256) || !sources.some(s=>s.topic==='event') ||
      row.primary.mismatch || row.primary.warnings.length) {
      decision='withheld';
      conditions.push('Incomplete or disputed evidence');
    }
    if(conditions.length && decision==='research') decision='conditional watch';
    return {...base,decision,conditions,analysis:first.analysis,challenge:second.analysis,
      filtered:(first.filtered??0)+(second.filtered??0),clipped:first.clipped||second.clipped,
      citations:sources.map(s=>s.id),packet:row.packet};

}
export function rankReviews(reviews) {
  const ranked=reviews.filter(x=>['research','conditional watch'].includes(x.decision))
    .sort((a,b)=>Number(b.decision==='research')-Number(a.decision==='research')||
      a.stress.filter(s=>s.changed).length-b.stress.filter(s=>s.changed).length||b.room-a.room||a.symbol.localeCompare(b.symbol));
  for(const extra of ranked.slice(3)) extra.decision='reserve';
  return {reviews,decisions:ranked.slice(0,3)};
}
