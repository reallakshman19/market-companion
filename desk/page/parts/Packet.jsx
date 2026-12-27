import React,{useState,useMemo} from 'react';
import { statements } from '../../../shared/rank/analysis.js';
import { build,assess,encode } from './packet.js';
import { Table } from './ReviewTable.jsx';

const scenarios=['Bear','Base','Bull'];
function download(p,type){
  const a=document.createElement('a');
  a.download='research-'+p.run+'.'+type;
  a.href=URL.createObjectURL(new Blob([encode(p,type)],{type:'text/plain;charset=utf-8'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
export function Packet({d,h,index,amounts,story,list,setList}) {
  const [selected,pick]=useState(''),[values,set]=useState({}),[problem,warn]=useState(''),[reply,paste]=useState('');
  const symbol=h?.symbol||selected;
  const packet=useMemo(()=>build(d,h,list,symbol,index,amounts,scenarios.map(n=>[n,...['EPS growth %','Exit P/E'].map(k=>{
    const v=values[symbol+n+k];return v?Number(v):null;
  })]),story),[d,h,list,symbol,index,amounts,values,story]);
  const {company,metrics,peers,sector}=packet.analysis;
  let checked,error;
  try {if(reply)checked=assess(packet,reply);}catch(e){error=e.message;}
  return <section>
    <h3>Evidence package · {packet.focus}</h3>
    <p>Local session only. Exports include company names and the selected financial history. Review sources before sharing.</p>
    <div className="mb-tools"><label>March statements JSON <input type="file" accept=".json" onChange={async e=>{
      const f=e.target.files[0];if(!f)return;
      try {const items=statements(await f.text(),d.today);setList(items);pick('');warn('');}
      catch(err){warn(err.message);setList([]);pick('');}
    }}/></label>
    {!h&&<label>Financial focus <select value={symbol} onChange={e=>pick(e.target.value)}>
      <option value="">Portfolio news and closes</option>{list.map(x=><option key={x.symbol}>{x.symbol}</option>)}
    </select></label>}</div>
    {problem&&<p role="alert">{problem}</p>}
    <details><summary>Statement format and limitations</summary>
      <p>Import a JSON array with symbol, day (YYYY-MM-DD), price, eps (trailing), book (per share), source and quote URLs, and years keyed by March year. Use numeric values in ₹ crore, per-share ₹ or percentages. Omit missing annual fields. Use null for missing eps or book. Compare companies on the same reporting basis.</p>
      <p>Annual fields include Sales, Net Profit, EPS in Rs, Total Assets, Equity Capital, Reserves, Borrowings, Operating Profit, Interest, Profit before tax, Cash from Operating Activity and Free Cash Flow.</p>
    </details>
    {!company?<p>No financial series selected for this scope. Select a company to include its ratios.</p>:<>
      <p>{sector||'Sector unavailable'} · {company.day} · {Object.keys(company.years).length} annual periods · <a href={company.source}>Statements</a> · <a href={company.quote}>Quote basis</a> · Peers {peers.map(p=>p.symbol).join(', ')||'unavailable'}</p>
      <p>One-year scenarios · trailing EPS × (1 + growth / 100) × exit multiple. Enter both assumptions to calculate.</p>
      {scenarios.map(n=><div className="mb-tools" key={n}>{['EPS growth %','Exit P/E'].map(k=><label key={k}>{n+' '+k}
        <input type="number" step="any" value={values[symbol+n+k]||''} onChange={e=>set({...values,[symbol+n+k]:e.target.value})}/></label>)}
        <strong>{metrics.find(m=>m.name===n)?.value.toFixed(2)??'—'}</strong></div>)}
      <details><summary>{metrics.length} measures and formulas</summary>
        <Table name="financial measures" columns={['ID','Value','Unit','Basis']} rows={metrics.map(m=>[m.id,m.value,m.unit,m.formula])}/>
      </details>
    </>}
    <p>{packet.sentiment.map(s=>s.relation+' · '+s.events+' events · mean tone '+(s.meanTone?.toFixed(2)??'unavailable')).join(' / ')}</p>
    <details><summary>{packet.news.length} events · {d.dates}/30 source days · headline tone</summary>
      <p>Keyword tone from −3 to +3. Ambiguous and neutral headlines can both score zero. Grouped articles share one mean vote.</p>
      <Table name="event sources" columns={['ID','Date','Relation','Tone','Sources','Headline','URL']} rows={packet.news.map(n=>[n.id,n.day,n.relation,n.tone,n.sources.length,n.sources[0].title,n.sources[0].url])}/>
    </details>
    <p>{packet.run} · {packet.workflow} · {amounts?'Includes position sizes':'Position sizes excluded'}</p>
    <div className="mb-tools">{['json','md','csv','txt'].map(t=><button key={t} onClick={()=>download(packet,t)}>Save {t.toUpperCase()}</button>)}</div>
    <details><summary>Preview complete package</summary><textarea readOnly rows={9} aria-label="Complete package" value={encode(packet,'json')}/></details>
    <h3>Check research response</h3>
    <p>Paste JSON matching the exported reply format. Values are checked against this snapshot. Source accuracy, interpretations and prior knowledge require review. Nothing is added to your trading record.</p>
    <textarea aria-label="Assistant JSON" rows={5} value={reply} onChange={e=>paste(e.target.value)}/>
    {error&&<p role="alert">{error}</p>}
    {checked&&<><Table name="claim checks" columns={['Reference','Claim','Record','Check']} rows={checked.rows}/>
      {checked.notes.map(([key,value])=><p key={key}><b>{key} · unverified</b> {value}</p>)}</>}
  </section>;
}
