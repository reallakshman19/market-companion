import {Dossier} from "./Dossier.jsx";
import {Monitor} from './Monitor.jsx';
import {Analysis} from './Analysis.jsx';
import {Reliability} from './Reliability.jsx';
import {Field} from './Field.jsx';
import {Lab} from './Lab.jsx';
import {History} from './History.jsx';
import React,{useState} from 'react';
import { exposure,limits } from '../../../shared/rank/exposure.js';
import { fieldQuality,checkpoint,fieldWindows } from '../../../shared/book/windows.js';
import { Table,LocalFile } from './ReviewTable.jsx';
import { reload,send } from '../client.js';

export function Daily({d,open}){
  const [rules,saveRules]=useState(()=>{try{
    const list=JSON.parse(localStorage.getItem('market-companion-monitor-v1'))?.rules;
    return Array.isArray(list)?list.filter(x=>x&&typeof x.metric==='string'):[];
  }catch{return [];}});
  const [message,say]=useState('');
  const risk=exposure(d.book,d.limits),warnings=risk.rows.filter(r=>r[3]==='Review');
  const [start,choose]=useState('');
  const days=start?Array.from({length:14},(_,i)=>{
    const day=new Date(Date.parse(start+'T00:00:00Z')+86400000*i).toISOString().slice(0,10);
    return {day,current:day===(d.muscat||d.today),future:day>(d.muscat||d.today)};
  }):[];
  const held=new Set(d.book.map(h=>h.symbol));
  const found=(d.facts??[]).filter(g=>held.has(g.symbol));
  const latest=new Map();
  for(const note of d.notes)if(!latest.has(note.key))latest.set(note.key,note);
  const due=[...latest.values()].filter(n=>n.due&&n.due<=d.today);
  const news=d.stories.filter(s=>s.direct.length);
  async function save(e){
    e.preventDefault();
    try{
      const entries=[...new FormData(e.currentTarget)].filter(([,v])=>v!=='').map(([k,v])=>[k,Number(v)]);
      await send('/personal/limits',{limits:Object.fromEntries(entries)});
      await reload('/personal');say('Preferences saved locally');
    }catch(err){say(err.message);}
  }
  return <section>
    <h3>Daily review · {d.today}</h3>
    <Dossier d={d} rules={rules}/>
    <Monitor d={d} onSaved={saveRules}/>
    <Analysis d={d}/>
    <Lab d={d}/>
    <Field d={d}/>
    <Reliability d={d}/>
    <p><b>Exposure</b> · Largest holding {risk.top??'—'} · largest sector {risk.sector??'—'} · {warnings.length} limits to review</p>
    <details><summary>Risk and personal limits · {risk.priced} priced · {risk.missing} omitted</summary>
      <p>Weights use positive marked positions, excluding cash. Sector weights use assigned groups. Effective holdings = 1 / sum of squared weights. Declining exposure uses the total marked value as denominator. Daily loss uses the prior value of the {risk.paired} paired positions only. Flagged positions carry a valuation or transaction warning.</p>
      <Table name="risk measures" columns={['Preference','Actual','Limit','Status']} rows={risk.rows.map(([label,v,...r])=>[label,v==null?null:+v.toFixed(6),...r])}/>
      <form onSubmit={save}><div className="mc-cards">{limits.map(([k,label])=><label key={k}>{label}
        <input name={k} type="number" step={['issuers','groups'].includes(k)?1:'any'} min={0} max={label.includes('%')?100:undefined} defaultValue={d.limits?.[k]??''}/></label>)}</div>
        <button>Save limits</button> <span role="status">{message}</span> Clear a field to disable its limit.</form>
    </details>
    <History key={JSON.stringify(d.book.map(h=>[h.key,h.qty]))+d.day} d={d}/>
    <p><b>Fundamentals</b> · {found.length} of {d.book.length} positions with local facts · {found.reduce((n,g)=>n+g.items.length,0)} records</p>
    <p><b>News</b> · {d.dates}/30 days covered · {news[0]?.title??'No direct news'} {news.length>0&&<button onClick={()=>open(2,news[0].direct[0],news[0])}>Investigate</button>}</p>
    <p><b>Decisions</b> · {due.length} due {due.map(n=>n.symbol).join(', ')} · {d.snapshots?.length??0} private snapshots</p>
    <details><summary>Field evidence · day 7 and day 14</summary>
      <label>Observation start <input type="date" value={start} onChange={e=>choose(e.target.value)}/></label>
      <p>Use the Observation CSV and the start date in Muscat. Missing today may mean the observation is still due. Future days are excluded.</p>
      {start&&<LocalFile key={start} label="Field records CSV" accept=".csv" parse={async f=>{
        const text=await f.text();
        return {quality:fieldQuality(text,days),...checkpoint(text,days),rows:fieldWindows(text,days)};
      }}>{({quality,ledger,summaries,ignored,rows})=><>
        <p>{ignored} future or out-of-window rows excluded. Recorded means source and rank date present with no reported gap. Coverage alone cannot establish prototype readiness.</p>
        <p>Calendar lag includes weekends and holidays. Repeated closes do not establish a refresh failure.</p>
        <Table name="field quality" columns={["Day","Rank date","Lag days","Ranked","Shares","Coverage %","Facts","Answers","Review"]} rows={quality}/>
        <Table name="checkpoint assessment" columns={['Day','End','Recorded','Missing','Review','Pending','Assessment']} rows={summaries}/>
        <Table name="observation ledger" columns={['Date','State','Rank date','Gap']} rows={ledger}/>
        <Table name="briefing windows" columns={['Day','Through','Observed','Closes','Duplicates','Review','Missing','Future']} rows={rows}/></>}</LocalFile>}
    </details>
  </section>;
}
