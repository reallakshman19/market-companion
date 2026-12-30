import {chain,datedBook} from './datedBook.mjs';
import {dayNumber,dayText} from './clock.mjs';

export function benchmarks(store){
  return store.all("SELECT DISTINCT key FROM candles_day WHERE key LIKE 'NSE_INDEX|%' OR key LIKE 'BSE_INDEX|%' ORDER BY key").map(r=>r.key);
}
export function measures(values){
  if(values.length<3||values.some(v=>!Number.isFinite(v)||v<=0))return [null,null,null];
  const changes=values.slice(1).map((v,i)=>v/values[i]-1);
  const n=changes.length,mean=changes.reduce((a,b)=>a+b,0)/n;
  const sigma=Math.sqrt(changes.reduce((a,b)=>a+(b-mean)**2,0)/(n-1));
  let peak=values[0],loss=0;
  for(const v of values){peak=Math.max(v,peak);loss=Math.min(loss,v/peak-1);}
  return [100*(values.at(-1)/values[0]-1),100*sigma,100*loss];
}
export function history(store,holdings,today,{windows,indices}){
  const available=benchmarks(store);
  if(!Array.isArray(windows)||!windows.length||windows.some(n=>!Number.isSafeInteger(n)||n<2)||
    !Array.isArray(indices)||!indices.length||indices.some(k=>!available.includes(k)))
    throw Object.assign(Error('Select local indices and enter whole session counts of at least two'),{status:400});
  const book=holdings.filter(h=>h.asset==='share'&&h.qty>0&&Number.isFinite(h.qty));
  const keys=[...new Set(indices)],size=Math.max(...windows);
  const load=key=>store.all('SELECT day,c FROM candles_day WHERE key=? AND day<=? ORDER BY day DESC LIMIT ?',key,dayNumber(today),size+1);
  const dates=load(keys[0]).map(r=>r.day).reverse();
  const series=[...book.map(h=>h.key),...keys].map(k=>new Map(load(k).map(r=>[r.day,r.c])));
  const paths=dates.map(day=>{
    const prices=series.map(m=>m.get(day));
    const complete=book.length&&prices.slice(0,book.length).every(p=>p>0);
    const basket=complete?book.reduce((s,h,i)=>s+prices[i]*h.qty,0):null;
    return [dayText(day),basket,...prices.slice(book.length).map(v=>v>0?v:null)];
  });
  const dated=datedBook(store,dates),returns=[];
  const names=['Current units',...keys],rows=[];
  for(const n of new Set(windows)){
    const span=paths.slice(-n-1);
    const levels=chain(dated.ledger.slice(-n-1));
    const result=levels.length===n+1?measures(levels):[null,null,null];
    const spreads=keys.map((_,i)=>{
      const index=measures(span.map(row=>row[i+2]))[0];
      return index==null||result[0]==null?null:result[0]-index;
    });
    returns.push([n,...result,...spreads,result[0]==null?'Incomplete':'Calculated']);
    const matched=span.length===n+1&&span.every(r=>r.slice(1).every(v=>v>0));
    const stats=names.map((_,i)=>span.length===n+1?measures(span.map(r=>r[i+1])):[null,null,null]);
    names.forEach((name,i)=>rows.push([n,name,span[0]?.[0],span.at(-1)?.[0],...stats[i],
      i&&matched?stats[0][0]-stats[i][0]:null,stats[i][0]==null?'Incomplete':matched?'Paired':'Unpaired']));
  }
  return {dated,returns,names,paths,rows,positions:book.map(h=>[h.symbol,h.key,h.qty]),omitted:holdings.length-book.length};
}
