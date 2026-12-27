import { Table as IdentityTable } from './ReviewTable.jsx';
import { Calibration } from './Calibration.jsx';
import { Daily } from './Brief.jsx';
import { Restore } from './Restore.jsx';
import { Packet } from './Packet.jsx';
import React, { useState } from 'react';
import { reload, send, useData } from '../client.js';
import { Table } from './ReviewTable.jsx';
import { workflows, researchText, summarize } from './personal.js';
import './personal.css';

const fmt = v => Number.isFinite(v) ? v.toLocaleString('en-IN', { maximumFractionDigits:2 }) : '—';
const money = v => Number.isFinite(v) ? v.toLocaleString('en-IN',{style:'currency',currency:'INR'}) : '—';
const count = (n,word) => n + ' ' + word + (n===1?'':'s');
const tabs = ['Briefing','News','Research','Journal','Performance'];
const date = n => String(n).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
const delta = v => Number.isFinite(v) ? (v>0 ? '+' : '') + fmt(v) : '—';
const link = s => <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>;

function Briefing({d, open}) {
  const [focus,setFocus]=useState('All');
  const impact = d.book.filter(h => Number.isFinite(h.impact)).sort((a,b) => Math.abs(b.impact)-Math.abs(a.impact));
  const value = d.book.filter(h => Number.isFinite(h.value));
  const flags = d.book.filter(h => h.flags.length);
  const seen = new Set(d.stories.flatMap(s => s.direct));
  const out = summarize(d.performance.rows,d.performance.spans);
  const visible = focus==='Price moves' ? impact : focus==='Attention' ? flags : focus==='No direct story' ? d.book.filter(h=>h.asset==='share'&&!seen.has(h.key)) : d.book;
  const cards = [
    ['What moved?',impact.length ? money(impact.reduce((s,h)=>s+h.impact,0)) : 'No paired closes',impact.length+' of '+d.book.filter(h=>h.asset==='share').length+' shares priced',0],
    ['Company updates',d.stories.filter(s=>s.direct.length).length+' stories',seen.size+' holdings mentioned',1],
    ['Which shares lack news?',d.book.filter(h=>h.asset==='share'&&!seen.has(h.key)).length+' unmentioned',d.dates+' of 30 days with sources',2],
    ['What needs review?',count(flags.length,'holding'),d.notes.length+' journal entries',3],
    ['How did calls perform?',out.filter(r=>r.n).length+' of 4 measured',d.performance.rows.length+' recorded calls incl. formula',4],
  ];
  return <>
    <div className="mc-cards">{cards.map(([title,big,note,i])=><button key={title} onClick={()=>i===1||i===4 ? open(i) : setFocus(['Price moves',null,'No direct story','Attention'][i])}>
      <span>{title}</span><strong>{big}</strong><small>{note}</small></button>)}</div>
    <Daily d={d} open={open}/>
    <p>{money(value.length ? value.reduce((s,h)=>s+h.value,0) : null)} marked holdings · {value.length}/{d.book.length} with values, including any estimates. Share movement uses current quantities × closing price difference, excluding transactions, dividends and cash flows.</p>
    {impact.length>0 && <p>Largest contribution by magnitude · <b>{impact[0].symbol}</b> {money(impact[0].impact)} · {fmt(impact[0].qty)} × ({fmt(impact[0].close)} − {fmt(impact[0].last)})</p>}
    {flags.length>0 && <p className="mc-notice">Review · {flags.slice(0,3).map(h=>h.symbol+' — '+h.flags.join(', ')).join(' · ')}{flags.length>3?' · '+(flags.length-3)+' more':''}</p>}
    {d.stories.filter(s=>s.direct.length).slice(0,2).map(s=><p key={s.day+s.title}>{s.day} · {s.site} · {link(s)}</p>)}
    <label>Holding view <select value={focus} onChange={e=>setFocus(e.target.value)}>{['All','Price moves','Attention','No direct story'].map(x=><option key={x}>{x}</option>)}</select></label>
    <span> · {visible.length} of {d.book.length} holdings</span>
    <div className="mc-scroll"><table><thead><tr>{['Holding','Units','Marked ₹','Close move ₹','Rank change','Review','Explore'].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{visible.map(h=><tr key={h.key}><td>{h.symbol}</td><td>{fmt(h.qty)}</td><td>{fmt(h.value)}</td><td className={h.impact>0?'mc-up':h.impact<0?'mc-down':''}>{delta(h.impact)}</td>
        <td>{h.change ? (h.change.from ?? '—')+' → '+(h.change.to ?? '—') : '—'}</td>
        <td>{[...h.flags, h.asset==='share' && !seen.has(h.key) && 'No direct headline'].filter(Boolean).join(' · ') || '—'}</td>
        <td>{[1,2,3].map(i=><button type="button" key={i} onClick={()=>open(i,h.key)} aria-label={tabs[i]+' for '+h.symbol}>{tabs[i]}</button>)}</td></tr>)}</tbody></table></div>
    {!d.book.length && <p>Add or import holdings in Portfolio to personalize your briefing.</p>}
  </>;
}

function News({d,h,open}) {
  const [scope,set] = useState('All'), [type,choose] = useState('All'), [search,find] = useState('');
  const [limit,more]=useState(25);
  const selected = d.stories.filter(s => !h || s.direct.includes(h.key) || s.related.includes(h.key));
  const rows = selected.filter(s => (type==='All' || s.category===type) && (scope==='All' ||
    (h ? s.direct.includes(h.key) : !!s.direct.length) === (scope==='Direct')) && s.title.toLowerCase().includes(search.toLowerCase().trim()));
  const labels = keys => d.book.filter(x=>keys.includes(x.key)).map(x=>x.symbol).join(', ');
  return <>
    <div className="mb-tools"><label>Connection <select value={scope} onChange={e=>set(e.target.value)}>{['All','Direct','Sector only'].map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Topic <select value={type} onChange={e=>choose(e.target.value)}>{['All',...new Set(selected.map(s=>s.category))].map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Headline search <input value={search} onChange={e=>find(e.target.value)}/></label></div>
    <p>{rows.length} matching stories · {d.start} to {d.today}. Topics use headline keywords. Sector links indicate shared industries, not a proven financial effect.</p>
    <details><summary>Check issuer matches · all holdings</summary>
      <p>Source tags are provisional. Related names and ambiguous tax acronyms marked Review are excluded from that issuer’s news. Other issuers can still match.</p>
      <IdentityTable name="issuer checks" columns={['Day','Issuer','Decision','Title','URL']} rows={d.identity??[]}/>
    </details>
    <Calibration stories={rows}/>
    <div className="mc-scroll">{rows.slice(0,limit).map(s=><article key={s.day+s.title}>
      <small>{s.day} · {s.site} · {s.category}</small><div>{link(s)}</div>
      {s.direct.length>0 && <div>Direct · {labels(s.direct)}</div>}
      {s.related.length>0 && <div>Sector · {labels(s.related)} via {s.names.join(', ')}</div>}
      <button onClick={()=>open(2,h?.key || s.direct[0] || s.related[0],s)}>Research this story</button>
    </article>)}{rows.length>limit && <button onClick={()=>more(limit+25)}>Show more news</button>}</div>
  </>;
}

function Research({d,h,story,list,setList,attach}) {
  const [index,pick]=useState(0),[amounts,allow]=useState(false),[copied,notice]=useState('');
  const text=researchText(d,index,h,amounts,story);
  return <>
    <div className="mb-tools"><label>Research workflow <select value={index} onChange={e=>{pick(+e.target.value);notice('');}}>
      {workflows.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select></label>
      <label><input type="checkbox" checked={amounts} onChange={e=>{allow(e.target.checked);notice('');}}/> Include quantities and values</label></div>
    <p>Preview for an external assistant. The text includes company names and up to three links. Journal notes are excluded. Nothing is sent automatically.</p>
    <textarea readOnly aria-label="Research draft" rows="10" value={text}/>
    <button onClick={async()=>{try {await navigator.clipboard.writeText(text);notice('Copied');} catch {notice('Select the text above to copy.');}}}>Copy research draft</button> {copied}
    <Packet {...{d,h,index,amounts,story,list,setList,attach}}/>
  </>;
}

function Journal({d,h,snapshot,attach}) {
  const [status,set]=useState(''), [busy,wait]=useState(false);
  const [since,from]=useState('');
  const list=d.notes.filter(n=>!h||n.key===h.key);
  const anchor=list.find(n=>n.id===since) ?? list[0];
  const updates=h && anchor ? d.stories.filter(s=>s.day>anchor.day && s.direct.includes(h.key)) : [];
  async function submit(e) {
    e.preventDefault(); const form=e.currentTarget;
    wait(true);
    try {
      await send('/personal/note',{...Object.fromEntries(new FormData(form)),key:h.key});
      form.reset(); set('Saved on this PC'); await reload('/personal');
    } catch(err) {set(err.message);} finally {wait(false);}
  }
  return <>
    {h ? <form onSubmit={submit}>
      <p>Append a dated decision or review for {h.symbol}. Entries stay in the desktop database and do not create trades.</p>
      {snapshot&&<p>Research · {snapshot.workflow} · {snapshot.run} · {snapshot.id?'Private copy saved locally.':'No local snapshot. Keep the export.'} <button type="button" onClick={()=>attach(null)}>Detach snapshot</button></p>}
      <input type="hidden" name="snapshotId" value={snapshot?.id||''}/>
      <input type="hidden" name="reference"  value={snapshot?.run||''}/>
      <label>Decision date <input type="date" max={d.today} name="when" defaultValue={d.today}/></label>
      <label>Follow up on <select name="parent"><option value="">New decision</option>{list.map(n=><option key={n.id} value={n.id}>{n.day} · {n.reason}</option>)}</select></label>
      <label>Decision <input required name="reason" maxLength={2000}/></label>
      <label>Investment rationale <textarea required name="thesis" maxLength={2000}/></label>
      <label>Risk or reason to reconsider <textarea required name="risk" maxLength={2000}/></label>
      <div className="mb-tools"><label>Review date <input type="date" name="due"/></label><label>Evidence URL <input type="url" name="source" defaultValue={snapshot?.url||''}/></label>
        <button disabled={busy}>Save journal entry</button> <span role="status">{status}</span></div>
    </form> : <p>Select a holding to add a decision. All saved entries, including previous holdings, appear here.</p>}
    <p>{list.length} saved entries</p>
    {list.map(n=><article key={n.id}><b>{n.day} · {n.symbol} · {n.reason}</b>
      {n.snapshotId&&<Restore id={n.snapshotId}/>}
      {n.reference&&<p>Evidence · {n.reference}</p>}
      {n.recorded&&n.recorded!==n.day&&<p>Retrospective · recorded {n.recorded}, no historical position assumed</p>}
      {n.parent&&<p>Follow-up to {list.find(p=>p.id===n.parent)?.reason}</p>}
      <p>{n.thesis}</p><p>Risk · {n.risk}</p><small>{fmt(n.qty)} units · mark {money(n.price)} {n.due && ' · Review '+n.due}</small>
      {n.source && <> · {link({title:'Source',url:n.source})}</>}</article>)}
    {h && anchor && <details><summary>Subsequent company news · {updates.length}</summary>
      <label>Since decision <select value={anchor.id} onChange={e=>from(e.target.value)}>
        {list.map(n=><option key={n.id} value={n.id}>{n.day} · {n.reason}</option>)}</select></label>
      <p>Direct mentions after {anchor.day}. Available archive starts {d.start}. Same-day stories excluded.</p>
      {updates.map(s=><p key={s.day+s.title}>{s.day} · {link(s)}</p>)}</details>}
  </>;
}

function Performance({d,h}) {
  const [by,pick]=useState(''),[side,filter]=useState(''),[trial,set]=useState(null);
  const {rows,spans}=d.performance;
  const all=rows.filter(r=>(!h||r.key===h.key) && (!side||r.side===side));
  const names=[...new Set(all.map(r=>r.by))];
  const selected=all.filter(r=>!by||r.by===by);
  const scores=(by?[by]:names).flatMap(name=>summarize(all.filter(r=>r.by===name),spans).map(s=>[name,s.label,s.n,s.pending,s.missing,fmt(s.hit),fmt(s.mean)]));
  return <>
    <div className="mb-tools"><label>Assistant or formula <select value={by} onChange={e=>pick(e.target.value)}><option value="">All</option>
      {[...new Set(rows.map(r=>r.by))].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Direction <select value={side} onChange={e=>filter(e.target.value)}><option value="">Both</option><option>buy</option><option>sell</option></select></label></div>
    <p>Against NIFTY 50 from the next session close. Positive excess means a buy outperformed or a sell underperformed. Hit rate excludes missing and pending price pairs. Price changes exclude dividends and costs.</p>
    {!rows.some(r=>r.by!=='The formula alone') && <p>No eligible assistant calls yet. Formula results are shown separately.</p>}
    {!selected.length && <p>No eligible recorded calls for this selection. No accuracy estimate.</p>}
    {selected.length>0 && <Table name="call performance" columns={['Source','Period','Measured','Pending','Missing','Hit %','Mean excess pp']} rows={scores}/>}
    {selected.length>0 && <details><summary>Inspect {selected.length} recorded calls</summary><Table name="call history" columns={['Source','Company','Side','Asked',...spans]} rows={selected.map(r=>[r.by,r.symbol,r.side,r.asked,...r.periods.map(p=>p.status==='measured'?delta(p.excess)+' pp':p.status)])}/></details>}
    {h?.asset==='share' ? <form onSubmit={async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
      try {set(await send('/personal/replay',{key:h.key,...data}));} catch(err) {set({error:err.message});}}}>
      <h3>Historical replay · excluded from recorded calls</h3>
      <div className="mb-tools"><label>Decision date <input name="day" type="date" required max={d.today}/></label>
        <label>Scenario <select name="side" required><option value="">Choose</option><option>buy</option><option>sell</option></select></label>
        <button>Run replay</button></div>
      {trial?.error && <p>{trial.error}</p>}
      {trial?.periods && <><p>{trial.symbol} · {trial.side} on {trial.day} · start {date(trial.start)}</p>
        <Table name="historical replay" columns={['Horizon','End','Share start','Share end','Index start','Index end','Share %','Index %','Excess pp','Result']}
          rows={trial.periods.map((p,i)=>[spans[i],date(p.end),...p.closes.flat(),p.move?.own,p.move?.index,p.excess,p.status])}/></>}
    </form> : <p>Select a held share for a separate historical replay.</p>}
  </>;
}

export function Personal() {
  const {data:d,error}=useData('/personal',{on:'trades vault world'});
  const [tab,show]=useState(0), [key,choose]=useState(''), [story,select]=useState(null);
  const [snapshot,remember]=useState(null);
  const [list,setList]=useState([]);
  if (!d) return <p>{error?.message || 'Preparing your investment review…'}</p>;
  const h=d.book.find(r=>r.key===key);
  const open=(i,id='',s=null)=>{show(i);choose(id);select(s);};
  const View=[Briefing,News,Research,Journal,Performance][tab];
  return <section className="ms-box mc-personal" aria-label="Investment review">
    <header><h2>Investment review</h2><span>Closes · {d.last} to {d.day}</span><button onClick={()=>reload('/personal')}>Refresh review</button></header>
    <div className="mb-tools">{tabs.map((t,i)=><button key={t} aria-pressed={i===tab} onClick={()=>open(i,i===0?'':key)}>{t}</button>)}
      {tab!==0 && <label>Holding <select value={h?.key || ''} onChange={e=>open(tab,e.target.value)}><option value="">All holdings</option>
        {d.book.map(r=><option key={r.key} value={r.key}>{r.symbol}</option>)}</select></label>}</div>
    <View snapshot={snapshot?.key===key?snapshot:null} attach={ref=>{remember(ref?{...ref,key}:null);show(3);}} key={tab+key+(tab===3?snapshot?.run:0)} d={d} h={h} open={open} story={story} list={list} setList={setList}/>
  </section>;
}
