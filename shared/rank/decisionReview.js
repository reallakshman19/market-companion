import {validDay} from './facts.js';
const ok=Number.isFinite;
const pct=(n,d)=>ok(n)&&ok(d)&&d>0?100*n/d:null;
const fail=s=>{throw Error(s);};
const calendar=n=>String(n).replace(/^(....)(..)(..)$/,'$1-$2-$3');
const unique=(a,key)=>new Set(a.map(x=>x[key])).size===a.length;

export function timeline(rows,count){
  return rows.flatMap(({symbol,inputs,thesis})=>{
    const rules=thesis.filter(t=>!['price','adverse','weight'].includes(t.metric));
    const history=inputs.history;
    return history.slice(-count).map(x=>{
      const prev=history[history.indexOf(x)-1];
      const annual=r=>r?.basis==='consolidated'&&r.months===12;
      const pair=annual(prev)&&annual(x)&&x.year-prev.year===1&&x.end.slice(0,3)===prev.end.slice(0,3);
      const checks=rules.map(({metric,limit,op})=>{
        const breach=v=>op==='<'?v<limit:v>limit;
        const value=annual(x)?x[metric]:null,before=pair?prev[metric]:null;
        const status=!ok(value)?'Missing':!ok(before)?(breach(value)?'Below standard':'Within'):
          breach(value)?breach(before)?'Persistent':'New breach':breach(before)?'Recovered':'Within';
        return {metric,limit,op,before,value,status};
      });
      return {profit:annual(x)?x.profit:null,priorProfit:pair?prev.profit:null,growth:pair?x.profitGrowth:null,symbol,end:x.end,from:pair?prev.end:null,checks,source:inputs.source,asOf:inputs.asOf};
    });
  });
}

export function materiality(cases,rows,extra=[]){
  if(!Array.isArray(extra)||!unique(extra,'symbol')||extra.some(r=>
    typeof r.symbol!=='string'||!r.symbol||!validDay(r.end)||!/^https:\/\//.test(r.source)||typeof r.source!=='string'||
    typeof r.bank!=='boolean'||!['standalone','consolidated'].includes(r.basis)||
    ![r.profit,r.cash].every(v=>v==null||ok(v))))fail('Check distinct annual sources, basis, date and ₹ crore amounts');
  return cases.map(x=>{
    const local=rows.find(r=>r.symbol===x.symbol)?.inputs;
    const annual=local?.history.findLast(r=>r.months===12&&r.basis==='consolidated'&&r.end.startsWith('Mar ')&&r.year+'-03-31'<=x.day);
    const ext=extra.find(r=>r.symbol===x.symbol);
    const base=ext??(annual&&{...annual,end:annual.year+'-03-31',source:local.source,bank:annual.depositFunding!==undefined});
    const reason=!base?'No annual source':base.end>x.day?'Later period':base.basis!=='consolidated'?'Standalone only':'';
    const earnings=reason?null:pct(x.change,base.profit);
    const operating=reason||base.bank?null:pct(x.change,base.cash);
    return {...x,base,earnings,operating,note:reason||[earnings==null?'PAT missing or nonpositive':'',
      base.bank?'Bank cash excluded':operating==null?'Cash missing or nonpositive':''].filter(Boolean).join(' · ')};
  });
}

export function scoreNews(predictions,labels){
  if(!Array.isArray(predictions)||!predictions.length||!unique(predictions,'url')||
    predictions.some(x=>!/^https?:\/\//.test(x.url)||![x.rules,x.tone].every(v=>[-1,0,1].includes(v))))fail('Check prediction URLs and both signed votes');
  if(labels==null)return [];
  if(!Array.isArray(labels)||!unique(labels,'url')||labels.length!==predictions.length)fail('Match each reference URL once');
  const ref=new Map(labels.map(x=>[x.url,x.adverse]));
  return ['rules','tone'].map(method=>{
    let hits=0,miss=0,falseAlerts=0,abstain=0;
    const errors=[];
    for(const p of predictions){
      const truth=ref.get(p.url),alert=p[method]===-1;
      if(typeof truth!=='boolean')fail('Supply matched boolean labels');
      if(!p[method])abstain++;
      if(alert&&truth)hits++;
      if(alert!==truth){
        if(alert)falseAlerts++;else miss++;
        errors.push({url:p.url,reason:alert?'False alert':'Miss',vote:p[method]});
      }
    }
    return {method,hits,falseAlerts,miss,abstain,precision:pct(hits,hits+falseAlerts),recall:pct(hits,hits+miss),errors};
  });
}

// Rank with information through the chosen close only. The next close scores the list.
export function replay(rows,days,window,count){
  if(![days,window,count].every(n=>Number.isInteger(n)&&n>0)||!unique(rows,'symbol'))fail('Check sessions, count and unique issuers');
  const held=rows.filter(r=>r.inputs.value>0&&r.metrics.price>0&&r.inputs.prices.length);
  const books=held.map(({symbol,inputs,metrics})=>{
    const bars=inputs.prices;
    if(bars.some(({day,c},i)=>!validDay(calendar(day))||!Number.isInteger(day)||!ok(c)||c<=0||i&&day<=bars[i-1].day)||
      bars.at(-1).c!==metrics.price||calendar(bars.at(-1).day)!==inputs.day)fail('Check ordered closes and valuation date');
    return {symbol,units:inputs.value/metrics.price,bars:new Map(bars.map(b=>[b.day,b.c]))};
  });
  const dates=[...(books[0]?.bars.keys()??[])].filter(d=>books.every(x=>x.bars.has(d)));
  const rounds=[];
  for(let i=Math.max(window,dates.length-days-1);i<dates.length;i++){
    const day=dates[i],next=dates[i+1];
    const values=books.map(({symbol,units,bars})=>{
      const close=bars.get(day);
      let sum=0;
      for(let j=i-window+1;j<=i;j++){
        const ret=bars.get(dates[j])/bars.get(dates[j-1])-1;
        sum+=Math.min(0,ret)**2;
      }
      const value=units*close;
      return {symbol,value,score:value*Math.sqrt(sum/window),loss:next?units*Math.max(0,close-bars.get(next)):null};
    });
    const largest=key=>[...values].sort((a,b)=>b[key]-a[key]||b.value-a.value||a.symbol.localeCompare(b.symbol)).slice(0,count);
    const losses=next?largest('loss').filter(x=>x.loss>0):[];
    for(const key of ['score','value']){
      const picks=largest(key),missed=losses.filter(x=>!picks.includes(x));
      rounds.push({day,next,key,picks,missed,losses,uncovered:next?values.reduce((s,x)=>s+(picks.includes(x)?0:x.loss),0):null});
    }
  }
  const summary=['score','value'].map(key=>{
    const scored=rounds.filter(r=>r.key===key&&r.next);
    return {key,scored:scored.length,missed:scored.reduce((a,r)=>a+r.missed.length,0),
      total:scored.reduce((a,r)=>a+r.losses.length,0),uncovered:scored.reduce((a,r)=>a+r.uncovered,0)};
  });
  return {summary,rounds,excluded:rows.length-held.length,common:dates.length};
}

export function receiptChanges(refresh){
  const [last,first]=[...refresh].reverse();
  if(!last)return [];
  const seen=new Map();
  for(const r of [first,last])for(const c of r?.checks??[]){
    const key=JSON.stringify([c.symbol,c.name]);
    const x=seen.get(key)??{symbol:c.symbol,name:c.name};
    const slot=r===last?'after':'before';
    if(x[slot])fail('Repeated provider component');
    x[slot]=c;seen.set(key,x);
  }
  return [...seen.values()].map(x=>{
    const {before:a,after:b}=x;
    const fresh=c=>['Changed','Checked, same values'].includes(c.status)&&ok(c.at);
    const result=!a||!b?'Incomplete':!fresh(a)||!fresh(b)?'Unverified':!a.basis||a.basis!==b.basis?'Check scope':
      b.at<=a.at?'No newer receipt':b.status==='Changed'?'Component changed':'Same';
    return {...x,result};
  });
}
