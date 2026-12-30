import React,{useState} from 'react';
import {LocalFile,Table} from './ReviewTable.jsx';
import {reconcile,challenge,documents,checkpoints} from '../../../shared/rank/reliability.js';
const json=async f=>JSON.parse(await f.text());
function Results({rows}){
  const disagreements=rows.filter(r=>r[5]==='Review');
  const count=(a,i)=>a.filter(r=>r[i]==='Agree').length;
  return <>
    <p>Reference agreement across {rows.length} cases · headline {count(rows,5)} · operating effect {count(rows,6)} · {count(disagreements,6)} of {disagreements.length} previous disagreements resolved. A reference label can be wrong.</p>
    <Table name="economic review" rows={rows} columns={['ID','Symbol','Reference','Headline','Operations','Prior','Revised','Reason','Title','Source']}/>
  </>;
}
export function Reliability({d}){
  const [start,set]=useState('');
  const feed=d.receipts;
  return <details className="research-lab"><summary>Source coverage and operating impact</summary>
    <h3>Saved ranking and announcement history</h3>
    <p>Compare a Ranking CSV and Facts CSV with the last verified local run. Check the live export separately in Field review. Announcement history counts days with mapped feed reads, including weekends. A read cannot prove the feed was complete. Blank counts mean unknown.</p>
    {feed&&<>
      <p>{feed.start} to {feed.today} IST · {feed.run?'Local ranking '+feed.run.day+' saved '+feed.run.known:'No saved ranking'} · {feed.warning}</p>
      <LocalFile label="Ranking baseline" accept=".csv" parse={f=>f.text()}>{csv=>
        <LocalFile label="Research facts" accept=".csv" parse={async f=>reconcile(csv,await f.text(),d)}>{x=><>
          <Table name="saved comparison" columns={['ISIN','Issuer','Previous %','Facts','Estimate %','Saved %','Gap pp','State','Announcements in score','Current feed']} rows={x.rows}/>
          <Table name="issuer coverage" columns={['ISIN','Issuer','Read days','Unknown days','Notices','Feed state','Latest UTC']} rows={x.issuers}/>
          <Table name="daily receipts" columns={['Date','Status','Successful reads','Last items','Last mapped']} rows={x.days}/>
        </>}</LocalFile>}</LocalFile>
    </>}
    <h3>Business effects</h3>
    <p>Import an array with id, symbol, title, source URL and expected or direction (−1, 0, 1). Zero means unclear. These comparisons do not change scores.</p>
    <LocalFile label="Event references" accept=".json" parse={async f=>challenge(await json(f))}>{rows=><Results rows={rows}/>}</LocalFile>
    <h3>Original figures</h3>
    <p>Use dated quarters JSON plus archive (NSE URL), sym (filed symbol), end (DD-MM-YYYY), scope (Consolidated) and reported values for sales, profit in crore and basic eps in rupees. Compare to the nearest crore and paisa. Optional excise, diluted, shareFactor and actionLink test alternative bases without overwriting either value. Archive filename time is a clue only. Verify first publication before historical use.</p>
    <LocalFile label="Exchange figures" accept=".json" parse={async f=>documents(await json(f))}>{rows=><>
      <p>{rows.filter(r=>r[5]==='Within rounding').length} within rounding · {rows.filter(r=>r[5]==='Check basis').length} basis checks · {rows.filter(r=>r[5]==='Unverified').length} unverified</p>
      <Table name="original figures" rows={rows} columns={['Quarter','Measure','Series','Filed','Difference','Review','Document date','Filename time','Timing','Archive','Series source','Alternative basis','Calculated','Comparison','Action link']}/>
    </>}</LocalFile>
    <h3>Observation checkpoints</h3>
    <label>Checkpoint start <input type="date" value={start} onChange={e=>set(e.target.value)}/></label>
    {start&&<LocalFile key={start} label="Field records" accept=".csv" parse={async f=>checkpoints(await f.text(),start,d.muscat)}>{rows=>
      <Table name="checkpoint review" rows={rows} columns={['Day','Muscat date','Recorded','With gaps','Missing or invalid','Due or future','State']}/>}</LocalFile>}
  </details>;
}
