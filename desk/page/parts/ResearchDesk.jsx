import {DecisionReview,CashScale} from './DecisionReview.jsx';
import React,{useState} from 'react';
import {reports,researchRequest,review,linked,priorities,linkStats} from '../../../shared/rank/assistantDesk.js';
import {cashRows,reconcile,models} from '../../../shared/rank/cashEffects.js';
import {Table,LocalFile} from './ReviewTable.jsx';
const read=async f=>JSON.parse(await f.text());
const fmt=x=>Number.isFinite(x)?+x.toFixed(6):x;
const pct=(x,y)=>x+y?(100*x/(x+y)).toFixed(1)+'%':'—';
function LinkReview({items,rows,download}){
  const [answers,set]=useState([]),[changes,edit]=useState(new Map()),[limit,top]=useState(5);
  const [reference,ref]=useState(null),[query,filter]=useState('');
  const groups=linked(answers,changes),risks=priorities(groups,rows,limit);
  const details=groups.flatMap(f=>f.updates.map(x=>({...x,conflict:f.conflict})));
  const stats=reference?linkStats(items,groups,reference):[];
  return <>
    <p>{items.length} distinct dated source reports with valid identities. Export includes issuer identities and headlines. No quantities or rule decisions. Treat proposed links as hypotheses.</p>
    <button disabled={!items.length} onClick={()=>download(researchRequest(items),'reports-to-link.json')}>Export reports to link</button>
    <LocalFile label="Linked assistant response" accept=".json" parse={async f=>{
      const list=review(items,await read(f));set(list);edit(new Map());return list.length;
    }}>{n=><p>{n} source matches</p>}</LocalFile>
    {answers.length>0&&<>
      <p>{groups.length} proposed incidents · {groups.filter(g=>g.conflict).length} conflicting · {items.length-answers.length} unanswered. Corrections apply locally to this review.</p>
      <label>Priority count <input type="number" min="1" max="50" value={limit} onChange={e=>top(Math.min(50,Math.max(1,Math.floor(+e.target.value))))}/></label>
      <p>Latest non-uncertain adverse hypothesis per priced issuer, sorted by portfolio weight. Exposure is not estimated loss. Investigate the cited source.</p>
      <Table name="research priorities" columns={['Issuer','Weight %','Report date','Evidence','Possible impact','Counterargument','Contrary report','Source','Warnings']}
        rows={risks.map(x=>[x.symbol,fmt(x.weight),x.evidence.day,x.evidence.quote,x.evidence.mechanism,x.evidence.counter,x.other?.quote,x.evidence.url,x.warnings.join(' · ')])}/>
      <button onClick={()=>download({groups,risks,limit},'private-research-priorities.json')}>Export private priorities</button>
      <label>Find reviewed report <input value={query} onChange={e=>filter(e.target.value)}/></label>
      <p>Showing up to 30 matches. Detach children before moving their root. Choose a same-issuer anchor to correct a link. Uncertain reports stay separate.</p>
      <div style={{maxHeight:'16rem',overflow:'auto'}}>{details.filter(x=>(x.symbol+' '+x.title).toLowerCase().includes(query.toLowerCase())).slice(0,30).map(x=>{
        const root=x.uncertain||answers.some(y=>y.id!==x.id&&(changes.get(y.id)??y.anchor)===x.id);
        return <div key={x.id}><b>{x.symbol} · {x.day} · {x.uncertain?'Uncertain':x.conflict?'Conflicting':'Reviewed'}</b> {x.title}
          {!root&&<label>Link report <select style={{maxWidth:'100%'}} value={x.anchor} onChange={e=>{
            const next=new Map(changes);if(e.target.value===x.original)next.delete(x.id);else next.set(x.id,e.target.value);edit(next);
          }}>{answers.filter(y=>y.id===x.id||y.symbol===x.symbol&&y.anchor===y.id&&!changes.has(y.id)&&!y.uncertain).map(y=><option key={y.id} value={y.id}>{y.id===x.id?'Separate':y.day+' '+y.title}</option>)}</select></label>}
        </div>;
      })}</div>
      <Table name="reviewed links" columns={['Issuer','Date','Actor','Action','Direction','Uncertain','Anchor','Corrected','Quote','Counterargument','URL']}
        rows={details.map(x=>[x.symbol,x.day,x.actor,x.action,x.direction,x.uncertain?'Yes':'No',x.anchor,x.corrected?'Yes':'No',x.quote,x.counter,x.url])}/>
      <LocalFile label="Independent reference" accept=".json" parse={async f=>{const a=await read(f);linkStats(items,groups,a);ref(a);return true;}}>{()=>null}</LocalFile>
      {stats.length>0&&<Table name="review scores" columns={['Scope','Replies','Pairs','False links','Missed pairs','Pair precision','Pair recall','Adverse hits','False alerts','Misses','Precision','Recall']}
        rows={stats.map(({tp,fp,fn,hit,wrong,miss,answered},i)=>[i?'Largest incident removed':'All',answered,tp,fp,fn,pct(tp,fp),pct(tp,fn),hit,wrong,miss,pct(hit,wrong),pct(hit,miss)])}/>}
    </>}
  </>;
}
function Cash({list,download,rows}){
  const [entries,set]=useState(list),[idx,select]=useState(0);
  const x=entries[idx];
  let results=[],error;
  try{results=cashRows(entries);}catch(e){error=e.message;}
  return <>
    <label>Cash event <select style={{maxWidth:'100%'}} value={idx} onChange={e=>select(+e.target.value)}>
      {entries.map((r,i)=><option key={i} value={i}>{r.symbol} · {r.kind} · {r.title}</option>)}</select></label>
    <p>{x.title} · <a href={x.url} target="_blank" rel="noreferrer">Source</a></p>
    <p>All numerical inputs are editable assumptions per incident. Incremental pre-tax cash in ₹ crore. No probabilities, discounting or aggregation. Working capital is a temporary cash use.</p>
    {x.cases.map((values,i)=><fieldset key={i}><legend>Case {'ABC'[i]}</legend>{values.map((v,j)=><label key={j}>{models[x.kind][j]} <input style={{width:'6rem'}} type="number" step="any" value={v??''} onChange={e=>{
      const next=structuredClone(entries);next[idx].cases[i][j]=e.target.value===''?null:Number(e.target.value);set(next);
    }}/></label>)}</fieldset>)}
    {error&&<p role="alert">{error}</p>}
    <button onClick={()=>download(entries,'cash-assumptions.json')}>Export cash assumptions</button>
    <Table name="cash effects" columns={['Issuer','Model','Case','Cash Δ ₹ cr','Source report','URL']} rows={results.map(y=>[y.symbol,y.kind,y.scenario,fmt(y.change),y.title,y.url])}/>
    <CashScale cases={results} rows={rows}/>
  </>;
}
export function ResearchDesk({rows,data,download,busy,save}){
  const [external,load]=useState(null),[version,bump]=useState(0);
  const desk=reportsFromRows(rows),items=external??desk;
  const [cashKey,reset]=useState(0);
  const comparison=data.rows.filter(r=>rows.some(x=>x.symbol===r.symbol));
  return <>
    <DecisionReview {...{rows,data,download}}/>
    <details><summary>Assistant research and priority review</summary>
      <LocalFile label="External reports" accept=".json" parse={async f=>{const x=reports(await read(f));load(x);bump(n=>n+1);return true;}}>{()=>null}</LocalFile>
      <button onClick={()=>{load(null);bump(n=>n+1);}}>Return to desk reports</button>
      <p>{external?'External set':'Current desk'} · Changing report sets clears the current review. Export to keep it.</p>
      <LinkReview key={version+'|'+items.map(x=>x.id).join('|')} {...{rows,items,download}}/>
    </details>
    <details><summary>Cash effects by event type</summary>
      <p>Import a JSON array of events with symbol, day, title, url, kind and cases. Each case is an ordered array of inputs. Supply three cases per event.</p>
      {Object.entries(models).map(([name,fields])=><p key={name}>{name} · {fields.join(' / ')}</p>)}
      <LocalFile label="Cash scenarios" accept=".json" parse={async f=>{const x=await read(f);cashRows(x);reset(n=>n+1);return x;}}>{x=><Cash rows={rows} key={cashKey} list={x} download={download}/>}</LocalFile>
    </details>
    <details><summary>Quarterly reconciliation and provider comparison</summary>
      <p>Paid-up capital divided by face value estimates closing shares. Differences from weighted average shares and rounding can affect EPS. Adjustments remain separate.</p>
      <LocalFile label="Quarterly filing inputs" accept=".json" parse={async f=>reconcile(await read(f))}>{list=><>
        <Table name="quarter reconciliation" columns={['Issuer','End','Unit','Owner PAT','Closing shares','Proxy EPS','Reported EPS','Residual','Method','Excluded','Tax credit','Alternate EPS','Filing']}
          rows={list.flatMap(x=>x.rows.map(r=>[x.symbol,r.end,x.unit,r.profit,r.shares,r.proxy,r.eps,r.rounding,r.method,r.excluded,r.taxCredit,r.alternate,r.source].map(fmt)))}/>
        <Table name="adjusted comparison" columns={['Issuer','Quote date','TTM EPS','Alternate EPS','Reported P/E','Alternate P/E','Provider P/E','Gap %','Price','Quote source']}
          rows={list.map(x=>[x.symbol,x.date,x.reported,x.normalized,x.reportedPE,x.revised,x.provider,x.gap,x.price,x.quote].map(fmt))}/>
      </>}</LocalFile>
      <p>Provider {data.connected?'token present':'disconnected'}. Compare overlapping periods and scope. Verify units before treating any difference as a revision.</p>
      <button disabled={busy} onClick={()=>save({refresh:true,force:true})}>Check all held statements</button>
      <button onClick={()=>download({connected:data.connected,refresh:data.refresh,records:comparison.map(x=>({symbol:x.symbol,comparison:x.comparison}))},'private-provider-audit.json')}>Export provider audit</button>
      <Table name="provider comparison" columns={['Issuer','Part','Measure','Period','Scope','Provider scope','File','Provider','Raw difference','State','Age']}
        rows={comparison.flatMap(x=>x.comparison.map(y=>[x.symbol,y.part,y.field,y.period,y.scope,y.basis,y.file,y.feed,fmt(y.gap),y.result,y.freshness]))}/>
    </details>
  </>;
}
function reportsFromRows(rows){
  const list=rows.flatMap(x=>x.groups.flatMap(g=>g.sources.map(s=>({...s,symbol:x.symbol}))));
  const clean=new Map();
  for(const row of list){
    try{const [item]=reports([row]);clean.set(item.id,item);}
    catch { /* Unidentifiable reports cannot be linked to a source. */ }
  }
  return [...clean.values()];
}
