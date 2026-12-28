import React from 'react';
import {Table,LocalFile} from './ReviewTable.jsx';
import {capture,compareBrief,revisionView} from '../../../shared/rank/briefChanges.js';
import {consolidate} from '../../../shared/rank/economicEvents.js';
const fmt=x=>Number.isFinite(x)?+x.toFixed(4):x;
import {storage} from './researchBaseline.js';
export function ResearchChanges({all,rows,day,log,save,busy,prior,remember,say,focus}){
  const view=revisionView(rows,log),now=capture(all,day);
  const diff=prior?compareBrief(prior,now).filter(r=>!focus||r[0]===focus):[];
  function update(x){
    try{
      if(x)localStorage.setItem(storage,JSON.stringify(x));
      else localStorage.removeItem(storage);
      remember(x);say(x?'Comparison saved locally':'Comparison cleared');
    }catch{say('Browser storage unavailable');}
  }
  return <>
    <details><summary>Changes since saved brief · {prior?.day??'No baseline'} · {diff.filter(r=>r[6]==='Within → Review').length} new rule breaches</summary>
      <p>Stores all shares and rule inputs in this browser. Dates describe desk closes. News can arrive later. Missing coverage is not a sale.</p>
      <button disabled={!all.length||busy} onClick={()=>update(now)}>Save current brief</button>
      <button disabled={!prior} onClick={()=>update(null)}>Forget saved brief</button>
      <Table name="brief changes" columns={['Issuer','Measure','From','Before','To','Now','Change','Evidence']}
        rows={diff.sort((a,b)=>Number(b[6]==='Within → Review')-Number(a[6]==='Within → Review')).map(r=>r.map(fmt))}/>
    </details>
    <details><summary>Source revisions and bank quality · {view.runs.length} imports</summary>
      <p>Import dated quote observations separately from the desk close. Only held symbols are retained. Earlier readings stay in the log. P/E uses saved quarterly EPS, so revisions can change comparisons.</p>
      <LocalFile label="Quote observations" accept=".json" parse={async f=>JSON.parse(await f.text())}>{observations=>
        <button disabled={busy} onClick={()=>save({observations})}>Record observations</button>}</LocalFile>
      <Table name="source rounds" columns={['Day','Held','Changed','Older ignored','Outside book']} rows={view.runs.map(x=>[x.day,x.held,x.changed,x.older,x.excluded])}/>
      <Table name="quote revisions" columns={['Issuer','Date','Source time','Price','Provider P/E','Calculated P/E','Gap %','Implied EPS','Source']}
        rows={view.quotes.map(x=>[x.symbol,x.date,x.stamp,x.price,x.pe,x.calc,x.error,x.implied,x.source].map(fmt))}/>
      <p>Standalone banks only. Changes in basis points compare adjacent available observations. Consolidated NPA gaps remain visible.</p>
      <Table name="standalone quality" columns={['Bank','Quarter','Gross %','Net %','Gross Δ bp','Net Δ bp','Source']}
        rows={view.banks.map(x=>[x.symbol,x.end,x.gnpa,x.nnpa,x.grossChange,x.netChange,x.source].map(fmt))}/>
      <Table name="statement versions" columns={['Issuer','Recorded','File date','Latest period','Annual rows','Quarter rows','Source']}
        rows={view.versions.map(({snapshot:x,day:date})=>[x.symbol,date,x.asOf,x.annual.at(-1)?.end,x.annual.length,x.quarters.length,x.source||'Provider'])}/>
    </details>
  </>;
}
export function Impact({groups,reviews}){
  const events=consolidate(groups,reviews);
  return <>
    <p>{events.length} possible events · {events.filter(x=>x.impact==='Adverse').length} adverse · {events.filter(x=>x.impact==='Conflicting').length} conflicting. Assistant grouping does not overwrite raw rule counts.</p>
    <Table name="economic events" columns={['Issuer','Impact','Reports','Reviewed groups','Role','Mechanism','Counterpoint','Source']}
      rows={events.map(x=>[x.symbol,x.impact,x.reports,x.reviewed,x.arguments[0].role,x.arguments[0].mechanism,x.arguments[0].counter,x.links[0]])}/>
  </>;
}
