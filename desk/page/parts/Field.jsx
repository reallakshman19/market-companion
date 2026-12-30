import React,{useState} from 'react';
import {refresh,mentions,eventPacket,auditEvents,directionCounts,releases,windows} from '../../../shared/rank/field.js';
import {Table,LocalFile} from './ReviewTable.jsx';

const json=async f=>JSON.parse(await f.text());
function download(data,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
function Distribution({rows}){
  const [positive,negative,unclear,review]=directionCounts(rows);
  return <p>{positive} favourable · {negative} adverse · {unclear} unclear · {review} need review. Counts describe linked interpretations, not market returns or accuracy.</p>;
}
export function Field({d}){
  const [start,setStart]=useState(''),[day,setDay]=useState('');
  return <details className="research-lab"><summary>Field review and publication history</summary>
    <p>Local files only. Check names and links before sharing packets. A linked answer still needs a reader to check its meaning.</p>
    <h3>Did the refresh match?</h3>
    <p>Compare two Ranking CSV exports and the intervening Facts. A local JSON run uses an after array of isin, data (%) and missing items. Local results cannot confirm a sync.</p>
    <LocalFile label="Previous Ranking" accept=".csv" parse={f=>f.text()}>{rank=>
      <LocalFile label="Intervening Facts" accept=".csv" parse={f=>f.text()}>{facts=>
        <LocalFile label="Updated Ranking" accept=".csv,.json" parse={async f=>refresh(rank,facts,f.name.endsWith('.json')?await json(f):await f.text(),d.today,d.rankWeights)}>{x=><>
          <Table name="refresh comparison" columns={['ISIN','Issuer','Previous %','Facts','Estimate %','Observed %','Gap pp','State','Missing','Date']} rows={x.result}/>
          <Table name="refresh sources" columns={['ID','Issuer','Field','Added','Disposition','Source']} rows={x.log}/>
        </>}</LocalFile>}</LocalFile>}</LocalFile>
    <h3>Issuer attribution</h3>
    <p>JSON array with id, symbol, title, source URL and direct (true or false). A source tag counts as direct unless flagged.</p>
    <LocalFile label="Issuer labels" accept=".json" parse={async f=>mentions(await json(f))}>{x=><>
      <p>{x.counts[0]} direct retained · {x.counts[1]} missed · {x.counts[2]} false positives · {x.counts[3]} indirect flagged</p>
      <Table name="issuer checks" columns={['ID','Issuer','Label','Rule','Review','Title','Source']} rows={x.rows}/>
    </>}</LocalFile>
    <h3>Interpret news</h3>
    <p>One JSON record per event in an array with id, symbol, title, source URL and at (ISO timestamp). Consolidate syndicated stories before importing. Direction describes possible business effects. Answers never change the ranking.</p>
    <LocalFile label="Event headlines" accept=".json" parse={async f=>eventPacket(await json(f),d.today)}>{p=><>
      <button onClick={()=>download(p,'events')}>Export event questions</button>
      <LocalFile label="Event answers" accept=".json" parse={async f=>auditEvents(p,await json(f))}>{rows=>
        <><Distribution rows={rows}/><Table name="event review" columns={['ID','Issuer','Checks','Action','Beneficiary','Direction','Mechanism','Counterargument','Headline','Source','Time']} rows={rows}/></>}</LocalFile>
    </>}</LocalFile>
    <h3>What was public?</h3>
    <p>Use consolidated quarters JSON with published (YYYY-MM-DD) and filing URL added. Only earlier dates enter the packet. Verify publication and original figures separately. Restatements can change history.</p>
    <label>Decision date <input type="date" value={day} max={d.today} onChange={e=>setDay(e.target.value)}/></label>
    {day&&day<=d.today&&<LocalFile key={day} label="Dated quarters" accept=".json" parse={async f=>releases(await json(f),day)}>{x=><>
      <button onClick={()=>download(x.packet,'dated')}>Export dated questions</button>
      <Table name="release history" columns={['Issuer','Period','Published','Review','Document','Figures']} rows={x.rows}/>
    </>}</LocalFile>}
    <h3>Observation calendar</h3>
    <label>First observation <input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
    {start&&<LocalFile key={start} label="Observation CSV" accept=".csv" parse={async f=>windows(await f.text(),start,d.today)}>{rows=>
      <Table name="field dates" columns={['Day','Muscat date','Review','State','Rank date','Ranked','Shares','Gap']} rows={rows}/>}</LocalFile>}
  </details>;
}
