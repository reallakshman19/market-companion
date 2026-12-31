// Render verifiable comparisons separately from the two model judgments.
export function reasoningMemo(api,rows){
 const [first,second]=api.ranking;
 if(!second||!api.votes.length)return null;
 const lead=api.pool.find(x=>x.symbol===first);
 const rival=api.pool.find(x=>x.symbol===second);
 const claim=(r,k)=>r.claims.find(x=>x.metric===k);
 const fields=['pe','growth','margin','cash'];
 const contrasts=fields.map(k=>{
   const a=claim(lead,k),b=claim(rival,k);
   const comparable=a.period===b.period;
   const advantage=!comparable||a.value===b.value?null:(k==='pe'?a.value<b.value:a.value>b.value)?first:second;
   return {label:a.label,left:a.value+a.unit,right:b.value+b.unit,advantage,period:comparable?a.period:a.period+' / '+b.period};
 });
 const row=rows.find(r=>r.symbol===first);
 const quotes=row.primary.sources.filter(s=>s.page&&s.sha256);
 const main=quotes.find(s=>s.topic==='demand')??quotes.find(s=>s.topic==='currency')??quotes[0];
 const conflict=quotes.find(s=>s.topic==='caution'&&s!==main)??quotes.find(s=>s.topic!=='event'&&s!==main);
 const price=contrasts[0].advantage;
 const valuation=price===first?'The lower multiple could be attractive if earnings hold up. Check whether the discount reflects weaker future growth.':
   price===second?'The premium needs durable earnings. Test whether sales gains persist without weaker margins or collections.':
   'A similar multiple puts more weight on the quality and durability of earnings.';
 const check=({'Conversion of orders into sales':'Compare new business with reported sales and organic growth in the next release.',
 'Collections and cash quality':'Check whether receivables rise faster than revenue and whether operating cash covers group profit.',
 'Margin pressure':'Check whether the next reported operating margin falls year on year.',
 'Valuation risk':'Recompute trailing earnings after the next filing and test whether the premium persists.'})[api.risk]??lead.test;
 return {first,second,contrasts,valuation,check,caveat:lead.caveat,main:main?.id??null,conflict:conflict?.id??null};
}
