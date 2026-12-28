import {consolidate} from './economicEvents.js';
const finite=Number.isFinite;
export function compareQuote(x,eps){
  const calc=finite(eps)&&eps>0&&x.price>0?x.price/eps:null;
  const error=calc&&x.pe>0?100*(calc/x.pe-1):null;
  return {...x,calc,error,implied:x.pe>0?x.price/x.pe:null};
}
export function revisionView(rows,log){
  const symbols=new Set(rows.map(x=>x.symbol));
  const quotes=log.quotes.filter(q=>symbols.has(q.symbol)).map(q=>{
    const h=rows.find(x=>x.symbol===q.symbol);
    return compareQuote(q,h.inputs.asOf<=q.date?h.metrics.eps:null);
  });
  const latest=rows.map(x=>quotes.findLast(q=>q.symbol===x.symbol)).filter(Boolean);
  const banks=latest.flatMap(x=>(x.bank??[]).map((r,i)=>{
    const prev=x.bank[i-1];
    return {...r,symbol:x.symbol,basis:'Standalone',source:x.bankSource,date:x.date,
      grossChange:prev?100*(r.gnpa-prev.gnpa):null,netChange:prev?100*(r.nnpa-prev.nnpa):null};
  }));
  return {quotes,banks,versions:log.versions.filter(x=>symbols.has(x.symbol)),runs:log.runs};
}
export function capture(rows,day){
  return {day,positions:rows.map(({symbol,metrics:m,thesis,inputs,groups})=>({
    symbol,day:m.day,close:m.price,weight:m.weight,pe:m.pe,source:inputs.source,asOf:inputs.asOf,
    evidence:groups.map(g=>({id:g.id,title:g.sources[0].title,url:g.sources[0].url,direction:g.direction})),
    rules:thesis.map(({metric,op,limit,current,now,to})=>({metric,op,limit,current,now,to}))
  }))};
}
export function compareBrief(previous,current){
  const out=[];
  for(const b of current.positions){
    const a=previous?.positions.find(x=>x.symbol===b.symbol);
    const item=(metric,from,to,note,source)=>out.push([b.symbol,metric,previous?.day,from,current.day,to,note,source]);
    if(!a){item('Coverage',null,b.close,'New in brief',b.source);continue;}
    for(const k of ['close','weight','pe']){
      const v=a[k],w=b[k];
      item(k,v,w,!finite(v)||!finite(w)?'Missing':w>v?'Higher':w<v?'Lower':'Unchanged',k==='weight'?'Desk portfolio':k==='close'?'Desk closes':b.source);
    }
    const same=(x,y)=>x.metric===y.metric&&x.limit===y.limit&&x.op===y.op;
    for(const r of b.rules){
      const was=a.rules.find(x=>same(x,r));
      item(r.metric+' '+r.op+' '+r.limit,was?.current,r.current,was?was.now+' → '+r.now:'New rule',
        ['price','weight','adverse'].includes(r.metric)?'Desk / '+r.to:b.source);
    }
    for(const r of a.rules)if(!b.rules.some(x=>same(x,r)))item(r.metric+' '+r.op+' '+r.limit,r.current,null,'Rule removed',a.source);
    for(const e of b.evidence)if(!a.evidence.some(x=>x.id===e.id))item('New report',null,e.direction,e.title,e.url);
  }
  for(const a of previous?.positions??[])if(!current.positions.some(b=>b.symbol===a.symbol))
    out.push([a.symbol,'Coverage',previous.day,a.close,current.day,null,'Absent from current brief',a.source]);
  return out;
}
export function enrich(payload,rows,log,reviews,prior,day){
  const now=capture(rows,day),selected=new Set(rows.map(r=>r.symbol));
  const before=prior?{...prior,positions:prior.positions.filter(x=>selected.has(x.symbol))}:null;
  return {...payload,comparison:before?compareBrief(before,now):[],previous:before,current:now,
    assessment:consolidate(rows.flatMap(x=>x.groups),reviews),research:revisionView(rows,log),
    caveat:'Quotes are timestamped observations compared with current saved EPS. Bank series are standalone. Rule counts and reviewed events differ. Show disagreement and missing values. Desk date refers to prices only.'};
}
