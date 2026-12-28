import {effect} from './reliability.js';
import {company,benchmarks} from './valuationStudy.js';
import {validDay} from './facts.js';
import {attribution} from './attribution.js';

const num=Number.isFinite;
const round=x=>num(x)?+x.toFixed(6):null;
export function business(symbol,title){
  const t=title.toLowerCase();
  if(attribution(symbol,title).startsWith('Review'))return [0,'Related party or ambiguous issuer'];
  if(/yet to restore|not restored|remains offline/.test(t))return [-1,"Service still disrupted"];
  if(/cybersecurity (?:budget|opportunity)|no material operational impact|no customer data breach/.test(t))return [0,"Check whether exposure has materialised"];
  if(/no (?:financial )?loss|attempted|denies|no impact|false alarm|without disruption/.test(t))return [0,'Verify actual impact'];
  if(/restores? |back online|stays proceedings|quashes|relief in/.test(t))return [1,'Recovery or relief. Check residual costs'];
  if(/fire incident|plant fire|factory fire|production disruption|(?:fssai|product|drug|safety) (?:orders? )?recall|approval delay|injunction (?:over|against)|rejects .*plea|penalty (?:over|proceedings)|cyberattacks?|fraud:|unauthori[sz]ed (?:payments|transfers)|service disruption/.test(t))return [-1,'Potential interruption or legal loss. Check scope and response'];
  if(/tax demand|gst (?:demand|penalty)|penalty (?:order|threat|risk)|vat dispute|tax arrears|prohibition order|orders? (?:a )?probe|rejects .*injunction|ed searches|cbi (?:books|probes)|fraud.*chargesheet|cyber (?:attack|incident|breach)|unauthorised transactions|flight cancellations|cancels .*flights|supplier.*fire|fire .*supplier|shutdown risk|suspends .*banking|yet to restore|post-application action letter|outage/.test(t))return [-1,'Legal, safety or service exposure. Verify severity'];
  if(/\bfrom\b/.test(t)&&t.split(/\bfrom\b/).at(-1).replace(/[^a-z]/g,'').includes(symbol.toLowerCase()))return [0,'Possible purchaser'];
  if(/(?:wins|bags|secures|receives) .*?(?:work orders?|order worth|orders worth|contract|fda approval)|order win/.test(t)&&!/bidder|proposed|l1\b/.test(t))return [1,'Commercial progress. Check who receives payment'];
  return effect(symbol,title);
}
export function labels(list){
  const seen=new Set();
  return list.map(r=>{
    if(typeof r.symbol!=='string'||!r.symbol||typeof r.title!=='string'||!r.title||!/^https:\/\//.test(r.source)||seen.has(r.source)||![-1,0,1].includes(r.expected))throw Error('Check references, labels and repeated links');
    seen.add(r.source);
    const [v,reason]=business(r.symbol,r.title);
    return [r.symbol,r.expected,effect(r.symbol,r.title)[0],v,v===r.expected?'Match':'Review',reason,r.title,r.source];
  });
}
export function study(events,series,horizons,today){
  if(!horizons.length||horizons.some(n=>!Number.isInteger(n)||n<1)||new Set(horizons).size!==horizons.length)throw Error('Use distinct positive sessions');
  const seen=new Set();
  return events.flatMap(e=>{
    const id=e.key+'/'+e.date;
    if(typeof e.symbol!=='string'||typeof e.title!=='string'||!validDay(e.date)||!e.symbol||!e.title||!/^https:\/\//.test(e.source)||seen.has(id))throw Error('Check event dates, sources and duplicates');
    seen.add(id);
    const day=Number(e.date.replaceAll('-','')),end=Number(today.replaceAll('-',''));
    const asset=series[e.key],prices=new Map(asset?.prices.map(r=>[r.day,r.c]));
    return benchmarks.flatMap(k=>{
      const index=series[k].prices.filter(r=>r.day<=end);
      const start=index.findLastIndex(r=>r.day<day);
      return horizons.map(n=>{
        const a=index[start],b=index[start+n],x=prices.get(a?.day),y=prices.get(b?.day);
        const state=asset?.symbol!==e.symbol?'Issuer mismatch':!a?'No baseline':!b?'Pending':
          ![a.c,b.c,x,y].every(v=>num(v)&&v>0)?'Missing close':'Observed';
        const stock=state==='Observed'?100*(y/x-1):null,market=stock==null?null:100*(b.c/a.c-1);
        return [e.symbol,e.title,e.date,n,k,a?.day,a?b?.day:null,round(stock),round(market),stock==null?null:round(stock-market),state,e.source];
      });
    });
  });
}
export function stress(book,shocks){
  const totals=[],parts=[],names=new Set();
  for(const {name,scope,shock} of shocks){
    if(!name?.trim()||names.has(name)||typeof scope!=='string'||!scope||!num(shock)||shock< -100)throw Error('Check shock percentages, scope and unique names');
    names.add(name);
    let base=0,impact=0,affected=0,missing=0;
    for(const h of book){
      const hit=scope==='All'||scope===h.symbol||scope==='Sector '+h.group;
      const value=h.value;
      if(!num(value)){missing++;parts.push([name,h.symbol,null,null,null,'Unpriced']);continue;}
      if(hit)affected++;
      const loss=hit?value*shock/100:0;
      base+=value;impact+=loss;
      parts.push([name,h.symbol,value,hit?shock:0,round(loss),round(value+loss)]);
    }
    totals.push([name,scope,shock,affected,missing,round(base),round(impact),round(base+impact),base>0?round(100*impact/base):null]);
  }
  return {totals,parts};
}
export const metrics=['roe','roa','margin','salesGrowth','profitGrowth','epsGrowth','depositFunding','conversion','cover','debtEquity','freeMargin','price','weight','adverse'];
export function monitor(d,plan){
  const {financials,rules,shocks}=plan;
  const map=new Map(),news=[],seen=new Set();
  for(const r of financials){
    if(typeof r.symbol!=='string'||typeof r.key!=='string'||!r.key||map.has(r.key)||r.asOf>d.today)throw Error('Check duplicate or future company data');
    map.set(r.key,company(r));
  }
  const base=d.book.reduce((s,h)=>s+(num(h.value)?h.value:0),0);
  for(const h of d.book)for(const s of d.stories){
    const id=h.key+'|'+s.title.toLowerCase().trim();
    if(!s.direct.includes(h.key)||seen.has(id)||s.day>d.today)continue;
    seen.add(id);news.push([h.symbol,s.day,...business(h.symbol,s.title),s.title,s.url]);
  }
  const checks=rules.map(r=>{
    if(typeof r.symbol!=='string'||typeof r.key!=='string'||!metrics.includes(r.metric)||!['<','>'].includes(r.op)||!num(r.limit)||!r.symbol||!r.key)throw Error('Check metric, comparison and limit');
    const f=map.get(r.key),h=d.book.find(x=>x.key===r.key);
    const related=news.filter(x=>x[0]===r.symbol);
    const values={...f?.history.at(-1),price:h?.close,weight:base>0&&num(h?.value)?100*h.value/base:null,
      adverse:related.length?related.filter(x=>x[2]<0).length:null};
    const v=(h&&h.symbol!==r.symbol)||(f&&f.symbol!==r.symbol)?null:values[r.metric];
    const state=!num(v)?'Missing':(r.op==='<'?v<r.limit:v>r.limit)?'Review':'Within';
    const live=['price','weight','adverse'].includes(r.metric);
    return [r.symbol,r.metric,r.op,r.limit,round(v),state,live?d.day:f?.history.at(-1).year,live?'Local desk':f?.source,r.key];
  });
  const scenarios=stress(d.book,shocks);
  const daily=d.book.map(h=>{
    const own=checks.filter(x=>x[8]===h.key),stories=news.filter(x=>x[0]===h.symbol),bad=stories.filter(x=>x[2]<0);
    const worst=scenarios.parts.filter(x=>x[1]===h.symbol&&num(x[4])).sort((a,b)=>a[4]-b[4])[0];
    return [h.symbol,round(h.value),base>0&&num(h.value)?round(h.value*100/base):null,round(h.impact),bad.length,stories.length,
      own.length?own.filter(x=>x[5]==='Review').map(x=>x[1]).join(', ')||'None triggered':'No rules',
      own.filter(x=>x[5]==='Missing').length,worst?.[0],worst?.[4],h.flags.join(', '),bad[0]?.[4]??stories[0]?.[4]];
  });
  return {daily,news,checks,...scenarios};
}
