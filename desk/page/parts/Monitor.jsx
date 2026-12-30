import React,{useState} from 'react';
import {send} from '../client.js';
import {LocalFile,Table} from './ReviewTable.jsx';
import {monitor,labels,study,metrics} from '../../../shared/rank/monitor.js';

const display=rows=>rows.map(row=>row.map(v=>typeof v==='number'?+v.toFixed(2):v));
const empty={financials:[],rules:[],shocks:[]};
const storage='market-companion-monitor-v1';
function download(plan){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(plan)],{type:'application/json'}));
  a.download='research-plan.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
function Audit({rows}){
  const score=v=>{
    const group=rows.filter(x=>x[1]===v);
    return group.filter(x=>x[3]===v).length+'/'+group.length;
  };
  return <><p>Adverse {score(-1)} · Unclear {score(0)} · Favourable {score(1)}. Agreement with supplied labels only.</p>
    <Table name="event labels" columns={['Issuer','Label','Previous','Current','State','Mechanism','Headline','Source']} rows={rows}/></>;
}
export function Monitor({d,onSaved}){
  const [plan,set]=useState(()=>{
    try{const p=JSON.parse(localStorage.getItem(storage));monitor(d,p);return p;}catch{return empty;}
  });
  const [message,say]=useState(''),[windows,choose]=useState('');
  const [focus,filter]=useState('');
  const result=monitor(d,plan);
  const visible=rows=>focus?rows.filter(r=>r[0]===focus):rows;
  const gaps=result.daily.filter(r=>r[6]==='No rules').map(r=>r[0]);
  const heldAlerts=result.daily.filter(r=>!['No rules','None triggered'].includes(r[6])).map(r=>r[0]);
  const firms=new Map([...plan.financials,...d.book].map(r=>[r.key,r.symbol]));
  function update(next){
    try{monitor(d,next);set(next);say('Preview updated. Save to keep changes on this browser.');}
    catch(e){say(e.message);}
  }
  function add(e){
    e.preventDefault();
    const x=Object.fromEntries(new FormData(e.target));
    if(x.key)update({...plan,rules:[...plan.rules,{...x,symbol:firms.get(x.key),limit:Number(x.limit)}]});
    else update({...plan,shocks:[...plan.shocks,{...x,shock:Number(x.shock)}]});
  }
  return <details className="research-lab"><summary>Daily portfolio monitor · {result.daily.length} positions · {result.checks.filter(x=>x[5]==='Review').length} thesis alerts</summary>
    <p>Close {d.day} · {d.dates} days with sources since {d.start}. News counts refer to observed direct headlines. Repeated events may appear under different titles. Missing coverage can hide risks.</p>
    <p><b>Holdings to review</b> · {heldAlerts.join(', ')||'No triggers'} · <b>Without rules</b> · {gaps.join(', ')||'None'}</p>
    <label>Focus issuer <select value={focus} onChange={e=>filter(e.target.value)}><option value="">All issuers</option>{[...firms].map(([k,v])=><option key={k}>{v}</option>)}</select></label>
    <p>Focus filters the daily, thesis and news tables. Stress totals always include the full priced portfolio.</p>
    <Table name="daily monitor"  columns={['Issuer','Value ₹','Weight %','Daily ₹','Adverse','Stories','Thesis review','Unknown rules','Lowest scenario','Change ₹','Warnings','Headline']} rows={display(visible(result.daily))}/>
    <h3>Thesis and scenario settings</h3>
    <p>Import the financial history array to refresh annual metrics or a complete plan with financials, rules and shocks to replace the preview. Saving replaces this browser’s previous settings. Export before replacing.</p>
    <label>Research plan <input type="file" accept=".json" onChange={async e=>{
      const file=e.target.files[0];if(!file)return;
      try{const x=JSON.parse(await file.text());update(Array.isArray(x)?{...plan,financials:x}:x);}catch(err){say(err.message);}
    }}/></label>
    <button onClick={()=>{try{localStorage.setItem(storage,JSON.stringify(plan));onSaved?.(plan.rules);say('Plan saved on this browser.');}catch{say('Storage unavailable. Export your plan.');}}}>Save monitor plan</button>
    <button onClick={()=>download(plan)}>Export monitor plan</button>
    <p role="status">{message}</p>
    <p>Growth, margins, funding, weights and returns use percentages. Price is in ₹. Adverse counts observed headlines. Other ratios use multiples. Rules trigger a review, never an order.</p>
    <form onSubmit={add}>
      <label>Rule issuer <select name="key" required>{[...firms].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>Measure <select name="metric">{metrics.map(k=><option key={k}>{k}</option>)}</select></label>
      <label>Test <select name="op"><option value="&lt;">Below</option><option value="&gt;">Above</option></select></label>
      <label>Rule limit <input required name="limit" type="number" step="any"/></label><button>Add thesis rule</button>
    </form>
    <Table name="thesis review" columns={['Issuer','Measure','Test','Limit','Actual','Result','Period','Source','Key']} rows={visible(result.checks)}/>
    <h3>Portfolio stress</h3>
    <p>One independent price shock per scenario. Weight and impact use priced positions only. Unaffected holdings retain their value. The lowest scenario per row may differ across issuers.</p>
    <form onSubmit={add}>
      <label>Scenario name <input required name="name"/></label>
      <label>Shock scope <select name="scope">{[...new Set(['All',...d.book.filter(x=>x.group).map(h=>'Sector '+h.group),...d.book.map(h=>h.symbol)])].map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Price shock % <input required name="shock" type="number" step="any" min="-100"/></label><button>Add shock</button>
    </form>
    <Table name="stress totals" columns={['Name','Scope','Shock %','Affected','Unpriced','Base ₹','Change ₹','Result ₹','Change %']} rows={result.totals}/>
    {['rules','shocks'].map(k=>plan[k].length>0&&<form key={k} onSubmit={e=>{
      e.preventDefault();const index=Number(new FormData(e.target).get('index'));update({...plan,[k]:plan[k].filter((_,i)=>i!==index)});
    }}><label>Remove from {k} <select name="index">{plan[k].map((r,i)=><option value={i} key={i}>{r.name??[r.symbol,r.metric,r.op,r.limit].join(' ')}</option>)}</select></label><button>Remove selected</button></form>)}
    <Table name="shock breakdown" columns={['Scenario','Issuer','Value ₹','Shock %','Change ₹','After ₹']} rows={result.parts}/>
    <h3>Business news</h3>
    <p>−1 adverse · 0 unclear · +1 favourable. Confirm issuer and source before drawing conclusions.</p>
    <Table name="business news" columns={['Issuer','Date','Signal','Reason','Headline','Source']} rows={visible(result.news)}/>
    <LocalFile label="Labelled headlines" accept=".json" parse={async f=>labels(JSON.parse(await f.text()))}>{rows=><Audit rows={rows}/>}</LocalFile>
    <h3>Event study</h3>
    <p>Import a JSON array of symbol, key, title, date (YYYY-MM-DD) and source URL. Returns run from the previous index close through the selected sessions on or after the date. After-hours announcements can shift interpretation. Excess returns cannot establish causality.</p>
    <label>Event sessions <input value={windows} placeholder="Comma separated" onChange={e=>choose(e.target.value)}/></label>
    <LocalFile key={windows} label="Dated events" accept=".json" parse={async f=>{
      const events=JSON.parse(await f.text());
      const data=await send('/personal/event-series',{keys:events.map(r=>r.key),start:events.map(r=>r.date).sort()[0]});
      return study(events,data,windows.split(',').map(Number),d.today);
    }}>{rows=><Table name="event study" columns={['Issuer','Event','Date','Sessions','Index','Baseline','End','Issuer %','Index %','Excess pp','State','Source']} rows={rows}/>}</LocalFile>
  </details>;
}
