import { readFacts, FIGURES } from '../../shared/rank/facts.js';
const names=new Map(Object.entries(FIGURES).map(([k,v])=>[v[0],k]));
export function reviewFacts(store,today){
  const groups=new Map();
  const rows=store.all("SELECT f.id,f.json,f.isin,i.symbol FROM facts f JOIN instruments i ON i.key='NSE_EQ|'||f.isin ORDER BY f.id");
  for(const x of rows){
    let row;
    try{row=JSON.parse(x.json);}catch{continue;}
    if(!x.symbol||!row||row.isin&&row.isin!==x.isin)continue;
    if(!groups.has(x.symbol))groups.set(x.symbol,[]);
    groups.get(x.symbol).push({...row,id:x.id});
  }
  return [...groups].map(([symbol,items])=>{
    const {figures,notes}=readFacts(items,{today});
    return {symbol,excluded:notes.length,items:Object.entries(figures).map(([field,v])=>({
      id:v.id,name:names.get(field),value:v.value,unit:v.unit,period:v.period||v.day,date:v.day,source:v.link,single:v.single,
      formula:'Local Facts record · '+v.id
    }))};
  }).filter(g=>g.items.length);
}
