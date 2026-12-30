import {validDay} from './facts.js';
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const link=x=>typeof x==='string'&&/^https:\/\//.test(x);
export function impact(row,event,assumption){
  const {salesPct,marginPct,charge,taxPct,name}=assumption;
  if(!name?.trim()||![salesPct,marginPct,charge,taxPct].every(finite)||salesPct< -100||Math.abs(marginPct)>100||
    charge<0||taxPct<0||taxPct>100)throw Error('Check scenario name, percentages and cost');
  if(!row||row.symbol!==event.symbol||!row.groups.some(g=>g.id===event.id))throw Error('Select an event for this holding');
  const a=row.inputs.history.at(-1),value=row.inputs.value;
  const base={symbol:row.symbol,id:event.id,name,source:event.updates[0].sources[0].url,statement:row.inputs.source,period:a?.end,
    sales:a?.sales,profit:a?.profit,value,assumption};
  if(!positive(a?.profit)||a.months!==12||a.basis!=='consolidated'||!positive(a.sales)||!positive(value)||
    !positive(row.inputs.pricedTotal))return {...base,warning:'Needs positive annual profit, revenue and priced holding'};
  const salesChange=a.sales*salesPct/100;
  const profitChange=(salesChange*marginPct/100-charge)*(1-taxPct/100);
  const fraction=profitChange/a.profit;
  if(fraction<=-1)return {...base,salesChange,profitChange,warning:'Loss scenario. Constant multiple unavailable'};
  return {...base,salesChange,profitChange,earningsPct:100*fraction,positionChange:value*fraction,
    contributionBp:10000*value*fraction/row.inputs.pricedTotal};
}
export function earningsBridge(list){
  if(!Array.isArray(list)||!list.length||new Set(list.map(x=>x.symbol)).size!==list.length)throw Error('Choose a unique dated panel');
  return list.map(x=>{
    const {symbol,price,provider,quarters,source,date,stamp,adjustment:a}=x;
    if(!symbol||typeof symbol!=='string'||!link(source)||!validDay(date)||!stamp||!positive(price)||!positive(provider)||
      !Array.isArray(quarters)||quarters.length!==4||!quarters.every(q=>finite(q.eps)&&validDay(q.end)&&q.end<=date))throw Error('Check quote, four EPS periods and citation');
    const [first]=quarters;
    quarters.forEach((q,i)=>{
      const start=new Date(first.end);
      const expected=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1+i*3,0));
      if(expected.toISOString().slice(0,10)!==q.end)throw Error('Check consecutive quarter ends');
    });
    const eps=quarters.reduce((v,q)=>v+q.eps,0);
    const reported=positive(eps)?price/eps:null;
    const result={...x,eps,reported,implied:price/provider,gap:reported?100*(reported/provider-1):null};
    if(!a)return result;
    const q=quarters.find(t=>t.end===a.end);
    if(!q||!link(a.source)||!a.reason?.trim())throw Error('Cite the adjustment and affected quarter');
    let delta;
    if(a.method==='exclude'&&finite(a.eps))delta=-a.eps;
    else if(a.method==='profit ratio'&&positive(a.reported)&&finite(a.adjusted)&&positive(q.eps))delta=q.eps*(a.adjusted/a.reported-1);
    else throw Error('Use a signed EPS exclusion or a reported and adjusted profit pair');
    const revised=eps+delta,alternate=positive(revised)?price/revised:null;
    return {...result,delta,revised,alternate,residual:alternate?100*(alternate/provider-1):null};
  });
}
export function grade(sample,replies){
  if(!Array.isArray(replies)||new Set(replies.map(r=>r.url)).size!==replies.length)throw Error('Supply one answer per report');
  const known=new Map(sample.map(x=>[x.url,x]));
  const answers=new Map();
  for(const r of replies){
    const x=known.get(r.url);
    if(!x||x.symbol!==r.symbol||![-1,0,1].includes(r.direction)||typeof r.quote!=='string'||r.quote.length<8||
      !x.title.includes(r.quote)||![r.mechanism,r.counter].every(t=>typeof t==='string'&&t.trim()&&!/\d/.test(t)))
      throw Error('Check source, issuer, exact excerpt, direction and qualitative arguments');
    answers.set(r.url,r.direction);
  }
  const hit=sample.filter(x=>x.label===-1&&answers.get(x.url)===-1).length;
  return {hit,miss:sample.filter(x=>x.label===-1).length-hit,falseAlarm:replies.filter(x=>x.direction===-1).length-hit,
    unclear:sample.filter(x=>!answers.get(x.url)).length};
}
