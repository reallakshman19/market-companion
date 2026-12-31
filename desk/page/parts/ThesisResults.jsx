import React,{useState} from 'react';
const fmt=(x,u='')=>Number.isFinite(x)?x.toFixed(2)+u:'Unavailable';
const link=(href,label)=><a href={href} target="_blank" rel="noreferrer">{label}</a>;
function Thesis({r,run}){
 const row=run.rows.find(x=>x.symbol===r.symbol);
 const index=run.theses.picks.indexOf(r.symbol);
 const notes=run.decisions.find(x=>x.symbol===r.symbol);
 const f=Object.fromEntries(r.claims.map(c=>[c.metric,c]));
 const src=row.primary.sources.find(s=>s.id===r.reference);
 const gate=run.theses.gates.find(x=>x.symbol===r.symbol);
 const reasons=r.reasons.filter(x=>!x.startsWith('Pilot check'));
 const tension=r.hurdle!==null&&((r.hurdle<0&&r.price==='Demanding')||(r.hurdle>0&&r.price==='Attractive'));
 const metric=k=>f[k].label+' '+fmt(f[k].value,f[k].unit)+' · '+f[k].period;
 return <details className="mc-thesis" open={index>=0}>
  <summary><strong>{r.symbol}</strong> &nbsp; {index>=0?'Research candidate '+(index+1):r.status} &nbsp; · &nbsp; {r.driver} &nbsp; · &nbsp; {fmt(f.pe.value,'×')} P/E</summary>
  <div className="mc-content">
   <p><b>Model view</b> · {r.modelView} · {r.price} valuation</p>
   {reasons.length>0&&<p className="mc-warning">{reasons.join(' ')}</p>}
   {gate&&<p><b>Original pilot assessment</b> · {gate.decision==='pass'?'Skip':gate.decision}. {gate.conditions.join(' · ')}</p>}
   <div className="mc-pair">
    <div><b>Upside hypothesis</b><p>{r.premise||'No valid conditional statement.'}</p><small>{metric(r.anchor)}</small></div>
    <div><b>Downside hypothesis</b><p>{r.challenge||'No valid conditional statement.'}</p><small>{metric(r.counter)}</small></div>
   </div>
   <blockquote>{src.text}<br/>{link(src.url+'#page='+src.page,src.kind+' · '+src.published.slice(0,10)+' · p. '+src.page)}</blockquote>
   <p><b>Price test</b> · {fmt(f.pe.value,'×')} trailing P/E against {fmt(f.pe.peer,'×')} for comparable peers. {r.hurdle===null?'No valid comparison.':<>If the multiple returns to the median in a year, EPS must {r.hurdle>=0?'rise by ':'fall by '}{fmt(Math.abs(r.hurdle),'%')} for the price to stay flat. This scenario assumes unchanged share basis.</>}</p>
   {tension&&<p className="mc-warning"><b>Valuation conflict</b> · The model sees a {r.price.toLowerCase()} price despite a {r.hurdle<0?'discount to':'premium over'} the peer median. The current assessment does not establish why the multiple should differ. Treat this judgment as unresolved.</p>}
   {r.conflict.length>0&&<p><b>Contrary evidence</b> · {r.conflict.join(' ')}</p>}
   <p><b>Risk identified</b> · {r.risk}</p>
   <p><b>Reassess if</b> · {r.test}</p>
   {notes?.rival&&<p><b>Comparison with {notes.rival}</b> · {notes.reason}</p>}
   <details><summary>Figures, filings and additional disclosures</summary>
    <p>{link(row.quote.source,'NSE close ₹'+fmt(row.quote.close))} · {row.isin}</p>
    {r.claims.map(c=><div key={c.metric}>{metric(c.metric)}{c.peer!==null&&' · peer median '+fmt(c.peer,c.unit)}</div>)}
    <p>{row.reports.map(x=><React.Fragment key={x.end}>{link(x.xml,x.end+' XML')} &nbsp;</React.Fragment>)}</p>
    {row.primary.sources.filter(d=>d.id!==r.reference).map(d=><p key={d.id}>{d.text} {link(d.url+(d.page?'#page='+d.page:''),d.published.slice(0,10)+(d.page?' · p. '+d.page:' · headline'))}</p>)}
   </details>
  </div>
 </details>;
}
export function ThesisResults({run}){
 const {reviews,picks,financial,excluded}=run.theses;
 const [filter,setFilter]=useState('All');
 const list=[...picks,...financial.filter(x=>!picks.includes(x))].map(s=>reviews.find(x=>x.symbol===s));
 return <section className="mc-theses">
  <style>{'.mc-theses{overflow-wrap:anywhere}.mc-thesis{border:1px solid #879f9e66;border-radius:10px;margin:12px 0}.mc-thesis summary{cursor:pointer;padding:14px}.mc-content{padding:0 15px 16px}.mc-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,255px),1fr));gap:12px}.mc-pair>div{background:#719e9917;padding:14px;border-radius:9px}.mc-thesis blockquote{border-left:3px solid #61998e;margin:16px 0;padding-left:15px}.mc-warning{padding:12px;background:#dea34822}.mc-theses small{opacity:.85}'}</style>
  <h3>{picks.length?'Research candidates · '+picks.join(' · '):'No recommendation'}</h3>
  <p>{run.session} · {reviews.length} independent reviews · {excluded.length} excluded · Twelve-month research horizon</p>
  {reviews.length>1&&new Set(reviews.map(x=>x.driver)).size===1&&<p className="mc-warning">Every company received the same driver label. This limits its value for distinguishing the companies.</p>}
  <p className="mc-warning"><b>Experimental model</b> · In a separate three-company check, reordering the answer options changed two decisions and reversed one valuation assessment. Require independent confirmation.</p>
  <p>Each hypothesis is an unverified model interpretation. The app checks financial values and disclosure references. Read the linked passages before relying on any thesis.</p>
  <div style={{overflowX:'auto',margin:'12px 0 18px'}}><table style={{width:'100%',whiteSpace:'nowrap'}}>
   <thead><tr>{['Company','Model','P/E','Peer median','EPS to hold price','Main risk'].map(x=><th key={x}>{x}</th>)}</tr></thead>
   <tbody>{list.map(x=>{const pe=x.claims.find(c=>c.metric==='pe');return <tr key={x.symbol}><td>{x.symbol}</td><td>{x.modelView}</td><td>{fmt(pe.value,'×')}</td><td>{fmt(pe.peer,'×')}</td><td>{fmt(x.hurdle,'%')}</td><td>{x.risk}</td></tr>})}</tbody>
  </table></div>
  <small>EPS to hold price assumes the multiple returns to the peer median in a year. A negative figure is the earnings decline that would leave the price unchanged.</small>
  <p />
  <label>Show <select value={filter} onChange={e=>setFilter(e.target.value)}>{['All','Advance','Watch','Pass'].map(k=><option key={k}>{k}</option>)}</select></label>
  {filter!=='All'&&!list.some(x=>x.status===filter)&&<p>No cases in this category.</p>}
  {list.filter(r=>filter==='All'||filter===r.status).map(r=><Thesis key={r.symbol} run={run} r={r}/>)}
  <details><summary>Selection rules and exclusions</summary>
   <p>Every eligible company receives its own review. Advance requires a complete case, positive financial support, a separate risk check and a supported valuation. Attractive cases come before fair ones. The financial screen breaks ties. Up to three qualify.</p>
   {excluded.map(v=><p key={v.symbol}><b>{v.symbol}</b> · {v.reason}</p>)}
  </details>
 </section>;
}
