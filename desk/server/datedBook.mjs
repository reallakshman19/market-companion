import {replay} from '../../shared/book/ledger.js';
import {dayText} from './clock.mjs';

// Keep account-level units until each close. Deposits enter at the start of
// the next available session and withdrawals leave at its end.
export function datedBook(store,dates){
  const empty=reason=>({reason,ledger:[],units:[],keys:[]});
  if(!dates.length)return empty('No sessions');
  const rows=store.all('SELECT * FROM trades WHERE day<=? ORDER BY day,seq,id',dates.at(-1))
    .map(r=>({...r,terms:r.terms?JSON.parse(r.terms):null}));
  if(!rows.length)return empty('No dated trades');
  if(rows.some(r=>!['share','cash'].includes(r.asset)||r.kind==='hold'))
    return empty('Dated replay requires share and cash transactions with an opening funding history.');
  const changes=new Map();
  const result=replay(rows,(r,h)=>changes.set(r.id,h.qty));
  const unfunded=new Set(result.accounts.filter(a=>!a.funded).map(a=>a.name));
  if(result.problems.length)
    return empty('Review ledger errors and account funding before interpreting dated returns.');
  const keys=[...new Set(rows.filter(r=>r.asset==='share').map(r=>r.key))];
  const prices=keys.map(k=>new Map(store.all('SELECT day,c FROM candles_day WHERE key=? AND day BETWEEN ? AND ?',k,dates[0],dates.at(-1)).map(r=>[r.day,r.c])));
  const byAccount=new Map(),totals=new Map(),ledger=[],units=[];
  let cursor=0,cash=0;
  for(const day of dates){
    let added=0,removed=0;
    while(cursor<rows.length&&rows[cursor].day<=day){
      const r=rows[cursor++],sum=r.price*r.qty,fee=r.charges??0;
      if(changes.has(r.id)){
        const key=JSON.stringify([r.account,r.key]),qty=changes.get(r.id);
        totals.set(r.key,(totals.get(r.key)??0)+qty-(byAccount.get(key)??0));
        byAccount.set(key,qty);
      }
      if(unfunded.has(r.account)){
        if(r.kind==='charge')added+=sum;
        if(['sell','dividend'].includes(r.kind))removed+=sum-fee;
        if(['buy','sip'].includes(r.kind))added+=sum+fee;
        continue;
      }
      if(r.kind==='deposit'){added+=sum;cash+=sum;}
      if(r.kind==='withdraw'){removed+=sum;cash-=sum;}
      if(r.kind==='charge')cash-=sum;
      if(['sell','dividend'].includes(r.kind))cash+=sum-fee;
      if(['buy','sip'].includes(r.kind))cash-=sum+fee;
    }
    const q=keys.map(k=>totals.get(k)??0);
    units.push([dayText(day),...q]);
    const missing=keys.filter((k,i)=>q[i]>0&&!(prices[i].get(day)>0));
    const shares=missing.length?null:q.reduce((v,n,i)=>n?v+n*prices[i].get(day):v,0);
    ledger.push([dayText(day),shares,cash,added,removed,shares==null?null:shares+cash,missing.join(', ')]);
  }
  const warnings=[];
  if(unfunded.size)warnings.push(unfunded.size+' accounts without cash records. Purchases and charges count as contributions, sales and dividends as withdrawals.');
  if(rows.some(r=>['split','bonus'].includes(r.kind)&&r.day>=dates[0]))warnings.push(
    'Corporate action in range. Verify that prices are unadjusted.');
  if(result.holdings.some(h=>h.noCharges))warnings.push('Some trade charges are unavailable and excluded.');
  return {ledger,keys,units,reason:warnings.join(' ')};
}

export function chain(rows){
  const levels=[1];
  if(!rows.length||!(rows[0][5]>0))return [];
  for(let i=1;i<rows.length;i++){
    const [, , ,inflow,outflow,net]=rows[i],base=rows[i-1][5]+inflow;
    if(net==null||base<=0||net+outflow<=0)return [];
    levels.push(levels.at(-1)*(net+outflow)/base);
  }
  return levels;
}
