import { readTable } from '../book/windows.js';
import { reading } from './reading.js';
import { events } from './events.js';

export function blind(stories){
  return events(stories.map(s=>({...s,companies:s.names,tone:0}))).map(s=>[s.day,s.url,s.title,'','']);
}

export function calibration(stories,text){
  const pool=new Map(blind(stories).map(([day,url,title])=>[JSON.stringify([day,url]),title]));
  const seen=new Set(),rows=[];
  let first=0,second=0,pairs=0,same=0;
  for(const {Day,URL,Title,A,B} of readTable(text,['Day','URL','Title','A','B'])){
    if(!A&&!B)continue;
    const key=JSON.stringify([Day,URL]),title=pool.get(key);
    if(!title||!(Title===title||Title==="'"+title)||seen.has(key))throw Error('Duplicate or unmatched source. Check filters and dates.');
    if(!['-1','0','1'].includes(A)||B&&!['-1','0','1'].includes(B))throw Error('Enter A and optional B as -1, 0 or 1');
    seen.add(key);
    const {signal,reason}=reading(title);
    first+=signal===+A;
    if(B){pairs++;second+=signal===+B;same+=A===B;}
    rows.push([Day,URL,title,+A,B?+B:null,signal,reason,signal===+A?'Match':'Review']);
  }
  const rate=(n,total)=>total?n+'/'+total+' ('+(100*n/total).toFixed(1)+'%)':'Pending';
  const recall=[-1,0,1].map(label=>{
    const subset=rows.filter(r=>r[3]===label);
    return [label,subset.length,rate(subset.filter(r=>r[5]===label).length,subset.length)];
  });
  return {rows,recall,a:rate(first,rows.length),b:rate(second,pairs),agreement:rate(same,pairs)};
}

export function bases(x,bridge,comparison){
  const rows=[];
  function add(name,eps,source,day=x.day,pe=null){
    const ratio=eps>0?x.price/eps:null;
    const gap=pe>0&&ratio!=null?ratio-pe:null;
    rows.push([name,day,eps,ratio,pe,gap,gap==null?'Derived only':Math.abs(gap)<=0.005?'Matches rounded P/E':'Review basis',source]);
  }
  add('Quarter sum',bridge.total,bridge.rows[0].source);
  if(comparison?.currency==='INR')add('Comparison quarters',comparison.total,x.comparison[0].source);
  if(Number.isFinite(x.eps))add('Imported trailing',x.eps,x.source);
  for(const v of Array.isArray(x.bases)?x.bases:[]){
    if(v?.symbol!==x.symbol||v.day!==x.day||v.price!==x.price||v.currency!=='INR'||!Number.isFinite(v.eps)||
      typeof v.basis!=='string'||!v.basis.trim()||!/^https:\/\/[^/\s]+\//.test(v.source)||
      (v.pe!=null&&(!Number.isFinite(v.pe)||v.pe<=0||v.eps<=0))){
      rows.push(['Excluded',null,null,null,null,null,'Check identity, date, close, currency and source',null]);continue;
    }
    add(v.basis,v.eps,v.source,v.day,v.pe);
  }
  return rows;
}
