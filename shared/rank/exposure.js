export const limits=[
  ['single','Maximum holding %'],['sector','Maximum sector %'],['three','Maximum top three %'],
  ['unknown','Maximum unclassified %'],['estimates','Maximum flagged %'],['down','Maximum declining exposure %'],
  ['move','Maximum daily loss %'],['diversity','Minimum effective holdings'],['issuers','Minimum priced positions'],['groups','Minimum named sectors']
];
export function preferences(raw){
  const a={};
  for(const [k,name] of limits){
    const v=raw?.[k];
    if(v==null||v==='')continue;
    if(typeof v!=='number'||!Number.isFinite(v)||v<0||(name.includes('%')&&v>100)||
       (['issuers','groups'].includes(k)&&!Number.isInteger(v)))throw Error('Review '+name);
    a[k]=v;
  }
  return a;
}
export function exposure(book,profile={}){
  const a=book.filter(x=>Number.isFinite(x.value)&&x.value>0).sort((x,y)=>y.value-x.value);
  const total=a.reduce((s,h)=>s+h.value,0),groups=new Map();
  const pct=v=>total?100*v/total:null;
  const share=rows=>pct(rows.reduce((s,h)=>s+h.value,0));
  for(const h of a)if(h.group)groups.set(h.group,(groups.get(h.group)||0)+h.value);
  const leader=[...groups].sort((x,y)=>y[1]-x[1])[0];
  const paired=a.filter(h=>Number.isFinite(h.impact));
  const change=paired.reduce((s,h)=>s+h.impact,0);
  const prior=paired.reduce((s,h)=>s+h.value,0)-change;
  const values=[share(a.slice(0,1)),leader?pct(leader[1]):null,share(a.slice(0,3)),share(a.filter(h=>!h.group)),
    share(a.filter(h=>h.issue)),paired.length?share(paired.filter(h=>h.impact<0)):null,
    prior>0?100*Math.max(0,-change)/prior:null,total?1/a.reduce((s,h)=>s+(h.value/total)**2,0):null,a.length,groups.size];
  const rows=limits.map(([k,name],i)=>{
    const v=values[i],t=profile[k];
    return [name,v,t,v==null?'Unavailable':t==null?'No limit':(i<7?v>t:v<t)?'Review':'Within'];
  });
  return {rows,top:a[0]?.symbol,sector:leader?.[0],total,paired:paired.length,priced:a.length,missing:book.length-a.length};
}
