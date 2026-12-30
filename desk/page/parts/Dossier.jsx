import {ResearchDesk} from './ResearchDesk.jsx';
import {IncidentStudy} from './IncidentStudy.jsx';
import {incidents} from '../../../shared/rank/incidents.js';
import React,{useState,useEffect,useMemo} from 'react';
import {daily,packet,interpretations} from '../../../shared/rank/dailyResearch.js';
import {send} from '../client.js';
import {Table,LocalFile} from './ReviewTable.jsx';

import {loadBaseline} from './researchBaseline.js';
import {ResearchChanges,Impact} from './ResearchChanges.jsx';
import {blind} from '../../../shared/rank/economicEvents.js';
import {enrich} from '../../../shared/rank/briefChanges.js';
const request=body=>send('/personal/dossier',body);
const fmt=v=>typeof v==='number'?+v.toFixed(4):v;
function download(data,name='private-daily-research.json'){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
export function Dossier({d,rules}){
  const [data,set]=useState(null),[status,say]=useState('Reading local desk…'),[busy,wait]=useState(true);
  const [n,sessions]=useState(63),[focus,choose]=useState(''),[reviews,accept]=useState([]);
  const [prior,remember]=useState(loadBaseline);
  const [days,span]=useState(2),[similarity,threshold]=useState(55);
  const [windowDays,setWindow]=useState(7);
  const keys=d.book.map(x=>x.key).join(',');
  useEffect(()=>{
    let active=true;
    wait(true);
    request({}).then(result=>{
      if(!active)return;
      set(result);say('Checking configured company feed…');
      return request({refresh:true}).then(next=>{if(active){set(next);say('Local snapshot ready');}});
    }).catch(e=>{if(active)say(e.message);}).finally(()=>{if(active)wait(false);});
    return ()=>{active=false;};
  },[keys,d.today,d.day]);
  async function save(body){
    wait(true);
    try{set(await request(body));say(body.clear?'Statement files cleared':'Local history updated');}
    catch(e){say(e.message);}
    finally{wait(false);}
  }
  const rows=useMemo(()=>data?daily(d,data,n,rules,{days,similarity}):[],[d,data,n,rules,days,similarity]);
  const selected=rows.filter(x=>!focus||x.symbol===focus);
  const groups=selected.flatMap(x=>x.groups);
  const matched=reviews.filter(x=>groups.some(g=>g.id===x.id&&g.sources.some(s=>s.url===x.url&&s.title.includes(x.quote))));
  const valid=matched.filter(x=>matched.some(a=>a.id===x.anchor));
  return <details open className="research-lab">
    <summary>Daily research · {rows.length} shares · {rows.filter(x=>x.change.length).length} with declining metrics</summary>
    <p role="status">{status} · Desk {d.day} · {d.book.filter(x=>!Number.isFinite(x.value)).length} unpriced holdings · News from {d.dates??0} of 30 days</p>
    <label>Research issuer <select value={focus} onChange={e=>choose(e.target.value)}>
      <option value="">All shares</option>{rows.map(x=><option key={x.symbol}>{x.symbol}</option>)}</select></label>
    <label>Risk sessions <select value={n} onChange={e=>sessions(Number(e.target.value))}>{[21,63,126,252].map(x=><option key={x}>{x}</option>)}</select></label>
    <button disabled={busy} onClick={()=>save({refresh:true})}>Refresh statements</button>
    <button disabled={!selected.length} onClick={()=>download(enrich({...packet(selected,valid),grouping:{days,similarity,windowDays},incidents:incidents(groups,windowDays)},selected,data.log,valid,prior,d.day))}>Export private research</button>
    <p>Private export includes position values and public headlines. Share only with a trusted assistant. Weights use positive priced holdings. News counts are possible events.</p>
    <Table name="daily research" columns={['Issuer','Weight %','Close date','P/E','Normal P/E','P/B','Rank %','Years used','Drawdown %','Adverse','Thesis','Declines','Review']}
      rows={selected.map(({symbol,metrics:m,thesis,change,warnings})=>[symbol,m.weight,m.day,m.pe,m.normalizedPE,m.pb,m.percentile,m.observations,m.drawdown,m.adverse,thesis.length?thesis.filter(x=>x.now==='Review').length:'No rules',change.join(', '),warnings.join(' · ')].map(fmt))}/>
    {data&&<ResearchDesk rows={selected} {...{data,download,busy,save}}/>}
    {data&&<IncidentStudy rows={selected} grouping={{days,similarity}} {...{data,download,busy,save,windowDays,setWindow}}/>}
     {data&&<ResearchChanges all={rows} rows={selected} log={data.log} day={d.day} {...{save,busy,prior,remember,say,focus}}/>}
    <details><summary>Thesis changes · saved monitor rules</summary>
      <p>Annual rules compare the latest periods. Price compares adjacent closes. Weight and news use current evidence only. Adverse counts here use grouped reports.</p>
      <Table name="thesis changes" columns={['Issuer','Metric','Rule','From','Before','State','To','Now','Current']}
        rows={selected.flatMap(x=>x.thesis.map(t=>[x.symbol,t.metric,t.op+' '+t.limit,t.from,t.before,t.previous,t.to,t.current,t.now].map(fmt)))}/>
    </details>
    <details><summary>Statement history and sources</summary>
      <p>Configured feed adds new consolidated periods. Saved file takes precedence for matching periods. Refresh requires a connected provider. Saving replaces included issuers. Use end (Mar 2026), basis and months on annual rows.</p>
      <LocalFile label="Statement history" accept=".json" parse={async f=>JSON.parse(await f.text())}>{items=>
        <button disabled={busy} onClick={()=>save({items})}>Save statement history</button>}</LocalFile>
      <button disabled={busy} onClick={()=>{if(window.confirm('Clear all imported daily statements, source rounds and statement versions?'))save({clear:true});}}>Clear imported statements</button>
      <p>Historical rank compares current trailing P/E with fiscal closing prices divided by annual EPS. Retrospective only. Check splits and reporting dates. Normal P/E uses three-year median EPS.</p>
      <Table name="annual evidence" columns={['Issuer','Period','Scope','Months','Sales ₹ cr','Profit ₹ cr','EPS','ROE %','ROA %','Close','P/E','Source','Date','Provider']}
        rows={selected.flatMap(({symbol,inputs:i})=>i.history.map(x=>[symbol,x.end,x.basis,x.months,x.sales,x.profit,x.eps,x.roe,x.roa,x.close,x.pe,x.source||i.source,x.received?new Date(x.received).toISOString():i.asOf,i.status].map(fmt)))}/>
    </details>
    <details><summary>Research questions and event evidence · {groups.length} groups</summary>
      <p>Filter by issuer to inspect the evidence. Assistant views remain separate from measurements. Export includes the reply format.</p>
      <label>Grouping days <select value={days} onChange={e=>{span(+e.target.value);accept([]);}}>{[0,1,2,3,5,7].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Word overlap % <input type="range" min="40" max="100" value={similarity} onChange={e=>{threshold(+e.target.value);accept([]);}}/>{similarity}</label>
      <p>Changing grouping clears the current assistant review. Export it first to retain a copy.</p>
      <button disabled={!groups.length} onClick={()=>download(blind(groups),'event-review.json')}>Export headlines only</button>
      <p>This includes issuer identities and public reports. Rule outputs and position sizes are excluded. Returned interpretations are temporary until exported.</p>
      <LocalFile label="Assistant event review"  accept=".json" parse={async f=>interpretations(JSON.parse(await f.text()),groups)}>{list=>
        <button onClick={()=>accept(list)}>Use {list.length} interpretations</button>}</LocalFile>
      <p>{valid.length} reviewed groups · {new Set(valid.map(x=>x.anchor)).size} assistant events · {valid.filter(x=>x.disagrees).length} rule disagreements</p>
      <Impact groups={groups} reviews={valid}/>
      <Table name="event evidence"   columns={['Issuer','Date','Reports','Rule','Reason','Headline','Source','Assistant','Role','Mechanism','Counterargument','Conflict','Assistant event']}
        rows={groups.map(g=>{const a=valid.find(x=>x.id===g.id);return [g.id.split('|')[0],g.day,g.sources.length,g.direction,g.reason,g.sources[0].title,g.sources[0].url,a?.direction,a?.role,a?.mechanism,a?.counter,a?.disagrees?'Review':'',a?.anchor];})}/>
      <Table name="research questions" columns={['Reference','Question','Measure','Result']}
        rows={selected.flatMap(x=>x.answers.map(a=>[a.id,a.question,a.key,fmt(a.value)]))}/>
    </details>
  </details>;
}
