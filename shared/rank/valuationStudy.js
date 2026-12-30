import {validDay} from './facts.js';
const ok=Number.isFinite,all=a=>a.every(ok),total=a=>a.length&&all(a)?a.reduce((s,x)=>s+x,0):null;
const ratio=(a,b,k=1)=>ok(a)&&ok(b)&&b>0?a*k/b:null;
const pct=(a,b)=>ratio(a,b,100);
const delta=(a,b)=>all([a,b])?a-b:null;
const change=(a,b)=>pct(delta(a,b),b);
const mean=a=>ratio(total(a),a.length);
const round=x=>ok(x)?+x.toFixed(6):null;
export function annual(x,prior,bank){
  const equity=total([x.capital,x.reserves]);
  const avg=k=>prior?mean([prior[k],x[k]]):null;
  const roe=pct(x.profit,mean([equity,prior?.equity]));
  const m={...x,equity,roe,roa:pct(x.profit,avg('assets')),margin:pct(x.profit,x.sales),
    operatingMargin:pct(x.op,x.sales),turnover:ratio(x.sales,avg('assets')),leverage:ratio(x.assets,equity),
    debtEquity:ratio(x.debt,equity),equityRatio:pct(equity,x.assets),
    salesGrowth:change(x.sales,prior?.sales),profitGrowth:change(x.profit,prior?.profit),epsGrowth:change(x.eps,prior?.eps),
    assetGrowth:change(x.assets,prior?.assets),equityGrowth:change(equity,prior?.equity)};
  if(bank)Object.assign(m,{depositGrowth:change(x.deposits,prior?.deposits),depositFunding:pct(x.deposits,x.assets),
    interestBurden:pct(x.interest,x.sales),borrowingFunding:pct(x.debt,x.assets)});
  else Object.assign(m,{conversion:ratio(x.cash,x.profit),freeMargin:pct(x.free,x.sales),cashMargin:pct(x.cash,x.sales),
    cover:ratio(total([x.pbt,x.interest]),x.interest),accruals:pct(delta(x.profit,x.cash),avg('assets'))});
  return m;
}
export function company(r){
  if(!r.symbol||!r.sector||typeof r.bank!=='boolean'||!validDay(r.asOf)||!/^https:\/\//.test(r.source)||!r.annual?.length)throw Error('Check company, date, sector and HTTPS source');
  const history=[];
  for(const x of r.annual){
    if(!Number.isInteger(x.year)||x.year+'-03-31'>r.asOf||history.length&&history.at(-1).year+1!==x.year)throw Error('Check consecutive March year ends');
    history.push(annual(x,history.at(-1),r.bank));
  }
  const a=history.at(-1),b=history.at(-2);
  const tests=['sales','profit','eps','roe','roa','margin','operatingMargin','equityRatio',
    ...r.bank?['deposits','depositFunding','interestBurden','borrowingFunding']:['conversion','freeMargin','cover','accruals']];
  const checks=tests.map(k=>{
    const d=delta(a[k],b?.[k]),lower=['interestBurden','borrowingFunding','accruals'].includes(k);
    return [k,round(b?.[k]),round(a[k]),round(d),d==null?'Missing':d===0?'Flat':(d<0)===lower?'Improved':'Review'];
  });
  const q=r.quarters??[];
  const ends=q.map(x=>{
    const [m,y]=String(x.end).split(' '),i=['Mar','Jun','Sep','Dec'].indexOf(m);
    const day=y+'-'+['03-31','06-30','09-30','12-31'][i];
    return validDay(day)&&day<=r.asOf?Number(y)*4+i:NaN;
  });
  const eps=q.length===4&&ends.every((v,i)=>ok(v)&&(!i||v===ends[i-1]+1))?total(q.map(x=>x.eps)):null;
  const latest=ends.at(-1);
  const asQuarter=Number(r.asOf.slice(0,4))*4+Math.floor((Number(r.asOf.slice(5,7))-1)/3);
  return {...r,history,checks,eps:round(eps),stale:ok(latest)&&asQuarter-latest>1};
}
export function risk(prices,index,n){
  const d=index.slice(-n-1),p=new Map(prices.map(r=>[r.day,r.c]));
  if(!Number.isInteger(n)||n<2||d.length!==n+1||d.some((r,i)=>!(r.c>0&&p.get(r.day)>0)||i&&r.day<=d[i-1].day))return null;
  const a=d.map(r=>p.get(r.day)),b=d.map(r=>r.c);
  const returns=v=>v.slice(1).map((x,i)=>change(x,v[i]));
  const x=returns(a),y=returns(b),mx=mean(x),my=mean(y);
  const variance=v=>total(v.map(t=>t*t))/(n-1);
  const vx=variance(x.map(t=>t-mx)),vy=variance(y.map(t=>t-my));
  const cov=total(x.map((t,i)=>(t-mx)*(y[i]-my)))/(n-1);
  let peak=a[0],low=0;
  for(const v of a){peak=Math.max(peak,v);low=Math.min(low,change(v,peak));}
  const stock=change(a[n],a[0]),benchmark=change(b[n],b[0]);
  return {stock,benchmark,excess:stock-benchmark,dailyMean:mx,volatility:Math.sqrt(vx*252),
    downside:Math.sqrt(mean(x.map(t=>Math.min(0,t)**2))*252),drawdown:low,
    beta:ratio(cov,vy),correlation:ratio(cov,Math.sqrt(vx*vy)),positive:pct(x.filter(t=>t>0).length,n),
    worst:Math.min(...x),best:Math.max(...x),tracking:Math.sqrt(variance(x.map((t,i)=>t-y[i]-mx+my))*252)};
}
export const benchmarks=['NSE_INDEX|Nifty 50','NSE_INDEX|Nifty 500'];
export function analyse(list,series,holdings,settings){
  const {growth,discount,years}=settings;
  if(growth.length!==3||!all(growth)||growth.some(x=>x<=-100)||!ok(discount)||discount<=-100||!Number.isInteger(years)||years<1)throw Error('Check three growth rates, discount rate and whole years');
  const firms=list.map(company),day=Number(list[0].asOf.replaceAll('-',''));
  if(new Set(firms.map(x=>x.key)).size!==firms.length||new Set(firms.map(x=>x.symbol)).size!==firms.length)throw Error('Duplicate company');
  if(growth[0]>growth[1]||growth[1]>growth[2])throw Error('Order growth rates from low to high');
  const riskRows=[];
  function measure(name,prices){
    for(const k of benchmarks)for(const n of [21,63,126,252]){
      const index=series[k].prices;
      const v=index.at(-1)?.day===day?risk(prices,index,n):null;
      riskRows.push([name,k,n,v?'Aligned':'Missing dates',...Object.values(v??{}).map(round)]);
    }
  }
  for(const f of firms){
    const feed=series[f.key];
    if(feed?.symbol!==f.symbol||f.asOf!==list[0].asOf)throw Error('Check symbol, ISIN and common date for '+f.symbol);
    const last=feed.prices.at(-1);
    f.price=last?.day===day&&last.c>0?last.c:null;
    f.multiple=f.stale?null:ratio(f.price,f.eps);
    f.pb=ratio(f.price,f.book);
    measure(f.symbol,feed.prices);
  }
  const shares=holdings.filter(h=>h.qty>0&&h.key?.startsWith('NSE_EQ|'));
  const held=shares.filter(h=>series[h.key]?.prices.length);
  if(held.length&&held.length===shares.length){
    const maps=held.map(h=>new Map(series[h.key].prices.map(r=>[r.day,r.c*h.qty])));
    measure('Current holdings',series[benchmarks[0]].prices.map(r=>({day:r.day,c:total(maps.map(m=>m.get(r.day)))})));
  }
  const scenarios=[];
  for(const f of firms){
    const peers=firms.filter(t=>t!==f&&t.sector===f.sector&&t.bank===f.bank&&t.quarters?.at(-1)?.end===f.quarters?.at(-1)?.end);
    const median=k=>{
      const v=peers.map(x=>x[k]).filter(x=>x>0).sort((a,b)=>a-b);
      return v.length?mean([v[Math.floor((v.length-1)/2)],v[Math.floor(v.length/2)]]):null;
    };
    f.peerPE=median('multiple');f.peerPB=median('pb');
    f.peerNames=peers.map(t=>t.symbol);
    f.implied=f.multiple>0&&f.peerPE>0?100*((f.multiple/f.peerPE)**(1/years)*(1+discount/100)-1):null;
    f.relative=!f.stale&&f.eps>0&&f.peerPE?f.eps*f.peerPE:null;
    f.asset=f.book>0&&f.peerPB?f.book*f.peerPB:null;
    for(const g of growth){
      const terminal=f.relative?f.relative*(1+g/100)**years:null;
      const pv=terminal?terminal/(1+discount/100)**years:null;
      scenarios.push([f.symbol,g,years,discount,round(terminal),round(pv),round(change(pv,f.price))]);
    }
  }
  return {firms,scenarios,riskRows,shares:shares.length,settings};
}
