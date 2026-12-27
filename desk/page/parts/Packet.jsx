import { Restore } from './Restore.jsx';
import { reload,send } from '../client.js';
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
export function Packet({d,h,index,amounts,story,list,setList,attach}) {
  const [selected,pick]=useState(''),[values,set]=useState({}),[problem,warn]=useState(''),[reply,paste]=useState('');
  const [second,compare]=useState('');
  const choices=[...new Set([...list,...(d.facts??[])].map(x=>x.symbol))];
  const [status,say]=useState(''),[keep,toggle]=useState(()=>{
    try{return localStorage.getItem('mc-retention')!=='off';}catch{return true;}
  });
  const symbol=h?.symbol||selected;
  const packet=useMemo(()=>build(d,h,list,symbol,index,amounts,scenarios.map(n=>[n,...['EPS growth %','Exit P/E'].map(k=>{
    const v=values[symbol+n+k];return v?Number(v):null;
  })]),story),[d,h,list,symbol,index,amounts,values,story]);
  const {company,metrics,peers,sector}=packet.analysis;
  const facts=d.facts?.find(g=>g.symbol===symbol);
  const reference=facts?.items.find(f=>f.name==='P/E'&&f.value>0);
  let other,secondError;
  try {if(second)other=assess(packet,second);}catch(e){secondError=e.message;}
  let checked,error;
  try {if(reply)checked=assess(packet,reply);}catch(e){error=e.message;}
  async function retain(link=false){
    let id='';
    if(keep){
      try{
        const result=await send('/personal/retain',{packet,reply:checked?reply:'',second:other?second:''});
        id=result.id;
        say('Saved locally · '+packet.run+((error||secondError)?' · invalid replies excluded':''));
        await reload('/personal');
      }catch(e){say('Snapshot error · '+e.message);}
    }else say('Local retention off');
    if(link)attach({id,run:packet.run,workflow:packet.workflow,url:story?.url||''});
  }
  return <section>
    <Restore age={d.age} items={d.snapshots}/>
    <h3>Evidence package · {packet.focus}</h3>
    <p>Local session only. Exports include company names and the selected financial history. Review sources before sharing.</p>
    <div className="mb-tools"><label>March statements JSON <input type="file" accept=".json" onChange={async e=>{
      const f=e.target.files[0];if(!f)return;
      try {const items=statements(await f.text(),d.today);setList(items);pick('');warn('');}
      catch(err){warn(err.message);setList([]);pick('');}
    }}/></label>
    {!h&&<label>Financial focus <select value={symbol} onChange={e=>pick(e.target.value)}>
      <option value="">Portfolio news and closes</option>{choices.map(x=><option key={x}>{x}</option>)}
    </select></label>}</div>
    {problem&&<p role="alert">{problem}</p>}
    <details><summary>Statement format and limitations</summary>
      <p>Import a JSON array with symbol, day (YYYY-MM-DD), price, eps (trailing), book (per share), source and quote URLs, and years keyed by March year. Use numeric values in ₹ crore, per-share ₹ or percentages. Omit missing annual fields. Use null for missing eps or book. Compare companies on the same reporting basis.</p>
      <p>Annual fields include Sales, Net Profit, EPS in Rs, Total Assets, Equity Capital, Reserves, Borrowings, Operating Profit, Interest, Profit before tax, Cash from Operating Activity and Free Cash Flow.</p>
    </details>
    {facts&&<details><summary>{facts.items.length} local Facts · {facts.excluded} review notices</summary>
      <p>Read from the local ledger after sync. Confirm source dates and definitions before combining these with imported statements.</p>
      <Table name="dated facts" columns={['Record','Field','Value','Unit','Day','URL']} rows={facts.items.map(f=>[f.id,f.name,f.value,f.unit,f.date,f.source])}/>
    </details>}
    {company?.quarters && (packet.analysis.bridge?<details open><summary>Four-quarter EPS comparison</summary>
      <p>Quarter sum ₹{packet.analysis.bridge.total.toFixed(3)} · imported trailing EPS ₹{company.eps??'—'} · quarterly P/E {packet.analysis.bridge.pe?.toFixed(3)??'—'}. Confirm dilution, bonus adjustments and currency. Neither series overwrites the other.</p>
      <Table name="quarterly comparison" columns={['End','EPS ₹','Source']} rows={packet.analysis.bridge.rows.map(r=>[r.end,r.eps,r.source])}/>
    </details>:<p>Quarter series incomplete or incompatible. Use four consecutive INR quarter ends and HTTPS sources.</p>)}
    {packet.analysis.epsAudit?.length>0&&<details open><summary>Basic and diluted EPS</summary>
      <p>For each comparison quarter supply basic, eps (diluted), basis “consolidated diluted”, currency, end and source. A rounded match alone does not establish a vendor’s method.</p>
      <Table name="accounting audit" columns={['Quarter','Feed','Issuer basic','Issuer diluted','Feed − basic','Feed − diluted','Matches','Filing']} rows={packet.analysis.epsAudit}/>
    </details>}
    {packet.analysis.bases?.length>0&&<details open><summary>Valuation bases · {company.day} · ₹{company.price}</summary>
      <p>All INR multiples use one close. A matching multiple checks arithmetic only. Quarterly sums can differ from reported trailing EPS due to share weights and adjustments.</p>
      <Table name="valuation bases" columns={['Basis','Date','EPS ₹','Repriced P/E','Published P/E','Difference x','Status','Source']} rows={packet.analysis.bases}/>
    </details>}
    {company?.comparison&&(packet.analysis.comparison?<details open><summary>Compare EPS sources</summary>
      <p>Comparison sum {packet.analysis.comparison.total.toFixed(3)} {packet.analysis.comparison.currency} · {packet.analysis.comparison.currency!=='INR'?'Currency mismatch · no INR multiple': 'P/E '+(packet.analysis.comparison.pe?.toFixed(3)??'unavailable')+' · EPS difference '+packet.analysis.comparison.delta.toFixed(3)}</p>
      {reference&&<p>Local reference P/E {reference.value} ({reference.date}) · implied EPS ₹{(company.price/reference.value).toFixed(3)} at ₹{company.price} ({company.day}). {reference.date!==company.day?'Different dates. Treat as a sensitivity check.':''}</p>}
      <Table name="EPS witnesses"  columns={['Quarter','First INR',packet.analysis.comparison.currency,'Difference INR','Comparison source']} rows={packet.analysis.comparison.rows}/>
    </details>:<p>Check comparison currency, four matching dates and sources.</p>)}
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
    <p>{packet.sentiment.map(s=>s.relation+' · '+s.events+' events · context '+(s.direction?.toFixed(2)??'—')+' · mean tone '+(s.meanTone?.toFixed(2)??'unavailable')).join(' / ')}</p>
    <details><summary>{packet.news.length} events · {d.dates}/30 source days · headline tone</summary>
      <p>Context rules mark mixed signals zero. Compare with assistant interpretations below. Screening only. Keyword tone from −3 to +3. Ambiguous and neutral headlines can both score zero. Grouped articles share one mean vote.</p>
      <Table name="event sources" columns={['ID','Date','Relation','Issuers','Scope','Context','Reason','Tone','Sources','Headline','URL']} rows={packet.news.map(n=>[n.id,n.day,n.relation,n.issuers.join(', '),n.scope,n.signal,n.reason,n.tone,n.sources.length,n.sources[0].title,n.sources[0].url])}/>
    </details>
    <p>{packet.run} · {packet.workflow} · {amounts?'Includes position sizes':'Position sizes excluded'}</p>
    <label><input type="checkbox" checked={keep} onChange={e=>{
      toggle(e.target.checked);
      try{localStorage.setItem('mc-retention',e.target.checked?'on':'off');}catch{say('Preference applies to this view only');}
    }}/> Save a private copy on this PC when exporting or linking, including valid replies</label>
    <p role="status">{status}</p>
    <div className="mb-tools">{keep&&<button onClick={()=>retain()}>Save snapshot</button>}{['json','md','csv','txt'].map(t=><button key={t} onClick={()=>{download(packet,t);retain();}}>Save {t.toUpperCase()}</button>)}</div>
    <details><summary>Preview complete package</summary><textarea readOnly rows={9} aria-label="Complete package" value={encode(packet,'json')}/></details>
    <h3>Check research response</h3>
    <p>Paste JSON matching the exported reply format. Values are checked against this snapshot. Source accuracy, interpretations and prior knowledge require review. Nothing is added to your trading record.</p>
    <textarea aria-label="Assistant JSON" rows={5} value={reply} onChange={e=>paste(e.target.value)}/>
    {h&&<button onClick={()=>retain(true)}>Link snapshot to journal</button>}
    {error&&<p role="alert">{error}</p>}
    {checked?.events.length>0&&<p>Reviewed {checked.events.length}/{packet.news.length} events · {checked.events.filter(row=>row[2]!==row[3]).length} rule disagreements. Open the source before relying on either reading.</p>}
    {checked?.events.length>0&&<Table name="context review" columns={['Event','Relation','Rule','Assistant','Reason · unverified','Source','Issuer','Impact','Extract','Trace']} rows={checked.events}/>}
    <details><summary>Compare a second assistant</summary>
      <textarea aria-label="Second assistant JSON" rows={4} value={second} onChange={e=>compare(e.target.value)}/>
      {secondError&&<p role="alert">{secondError}</p>}
      {other&&<Table name="second checks" columns={['Reference','Claim','Record','Check']} rows={other.rows}/>}
      {checked&&other&&<><Table name="interpretations" columns={['Field','First · unverified','Second · unverified']} rows={checked.notes.map(([k,v],i)=>[k,v,other.notes[i][1]])}/>
        <Table name="event differences" columns={['Event','First','Second']} rows={[...new Set([...checked.events,...other.events].map(r=>r[0]))].map(id=>[id,checked.events.find(r=>r[0]===id)?.[3],other.events.find(r=>r[0]===id)?.[3]])}/></>}
    </details>
    {checked&&<><Table name="claim checks" columns={['Reference','Claim','Record','Check']} rows={checked.rows}/>
      {checked.notes.map(([key,value])=><p key={key}><b>{key} · unverified</b> {value}</p>)}</>}
  </section>;
}
