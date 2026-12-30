import {validDay} from './facts.js';
export const models={
  supply:['Units unavailable','Contribution ₹ per unit','Recovered %','Expediting cost ₹ cr'],
  outage:['Hours down','Transactions per hour','Net fee ₹','Deferred %','Recovery cost ₹ cr'],
  legal:['Claim ₹ cr','Settlement share %','Insurance recovery ₹ cr','Legal fees ₹ cr'],
  contract:['Order ₹ cr','Delivered %','Cash margin %','Working capital tied up ₹ cr','Setup ₹ cr']
};
const fail=s=>{throw Error(s);};
const positive=v=>Number.isFinite(v)&&v>0;
const source=s=>typeof s==='string'&&/^https:\/\//.test(s);
export function effect(kind,values){
  const names=models[kind];
  if(!Array.isArray(names)||!Array.isArray(values)||values.length!==names.length||
    names.some((n,i)=>!Number.isFinite(values[i])||values[i]<0||n.includes('%')&&values[i]>100))fail('Check cash assumptions and percentage ranges');
  const [a,b,c,d,e]=values;
  if(kind==='supply')return -a*b*(1-c/100)/1e7-d;
  if(kind==='outage')return -a*b*c*(1-d/100)/1e7-e;
  if(kind==='legal'){
    if(c>a*b/100)fail('Recovery exceeds settlement');
    return -a*b/100+c-d;
  }
  return a*b/100*c/100-d-e;
}
export function cashRows(cases){
  if(!Array.isArray(cases)||!cases.length)fail('Choose a cash study');
  return cases.flatMap(({symbol,title,url,day,kind,cases:matrix})=>{
    if(typeof symbol!=="string"||!symbol||typeof title!=="string"||!title||!source(url)||!validDay(day)||!Array.isArray(matrix)||matrix.length!==3)fail('Each dated source needs three scenarios');
    return matrix.map((values,i)=>({symbol,title,url,day,kind,scenario:'ABC'[i],change:effect(kind,values),values}));
  });
}
export function reconcile(list){
  if(!Array.isArray(list)||!list.length||new Set(list.map(x=>x.symbol)).size!==list.length)fail('Choose distinct issuers');
  return list.map(({symbol,quarters,price,provider,quote,date,unit})=>{
    if(typeof symbol!=="string"||!symbol||!Array.isArray(quarters)||quarters.length!==4||!source(quote)||!positive(price)||!positive(provider)||!validDay(date)||!['million','crore'].includes(unit))fail('Check four quarters, units and quote');
    const rows=quarters.map((x,i)=>{
      const dt=new Date(quarters[0].end);
      const end=new Date(Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1+3*i,0)).toISOString().slice(0,10);
      if(!validDay(x.end)||dt.getUTCMonth()%3!==2||!source(x.source)||x.end!==end||end>date||x.scope!=='consolidated'||!positive(x.capital)||!positive(x.face)||
        ![x.profit,x.eps,x.excluded,x.taxCredit].every(Number.isFinite))fail('Verify quarter order, consolidated scope, share units and filing amounts');
      const shares=x.capital/x.face,proxy=x.profit/shares;
      const alternate=x.method==='continuing'?x.eps-x.excluded:x.method==='exceptional'?x.eps+(x.excluded-x.taxCredit)/shares:null;
      if(!positive(shares)||!Number.isFinite(proxy)||!Number.isFinite(alternate)||x.method==='continuing'&&x.taxCredit!==0)fail('Separate discontinued EPS from pre-tax charges');
      return {...x,shares,proxy,alternate,rounding:x.eps-proxy};
    });
    const sum=k=>rows.reduce((v,r)=>v+r[k],0);
    const multiple=k=>sum(k)>0?price/sum(k):null;
    const revised=multiple('alternate');
    return {symbol,unit,rows,price,provider,date,quote,reported:sum('eps'),normalized:sum('alternate'),
      reportedPE:multiple('eps'),revised,gap:revised?100*(revised/provider-1):null};
  });
}
