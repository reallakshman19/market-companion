import React,{useState} from 'react';
import {timeline,materiality,scoreNews,replay,receiptChanges} from '../../../shared/rank/decisionReview.js';
import {Table,LocalFile} from './ReviewTable.jsx';
const fmt=v=>Number.isFinite(v)?+v.toFixed(6):v;
const read=async file=>JSON.parse(await file.text());
function Count({title,n,set,max}){
  return <label>{title} <input type="number" value={n} min="1" max={max} onChange={e=>set(Math.max(1,Math.min(max,Math.floor(+e.target.value))))}/></label>;
}

export function CashScale({cases,rows}){
  const [extra,set]=useState([]);
  const results=materiality(cases,rows,extra);
  return <>
    <p>Scenario as a percentage of annual profit and operating cash. Scale only, not a change in EPS. Uses March consolidated history. A separate annual file overrides matching issuers. Verify publication dates.</p>
    <p>JSON array fields · symbol, end (YYYY-MM-DD), source, bank (boolean), basis, profit and cash in ₹ crore.</p>
    <LocalFile label="Annual scale file" accept=".json" parse={async f=>{
      const list=await read(f);materiality(cases,rows,list);set(list);return true;
    }}>{()=>null}</LocalFile>
    <button onClick={()=>set([])}>Use holding history only</button>
    <Table name="event materiality" columns={['Issuer','Model','Case','Cash Δ ₹ cr','Year end','PAT','Operating cash','% PAT','% cash','Note','Accounts','Event']}
      rows={results.map(x=>[x.symbol,x.kind,x.scenario,x.change,x.base?.end,x.base?.profit,x.base?.cash,x.earnings,x.operating,x.note,x.base?.source,x.url].map(fmt))}/>
  </>;
}

function Challenge({predictions}){
  return <LocalFile label="Adverse reference" accept=".json" parse={async f=>scoreNews(predictions,await read(f))}>{scores=><>
    <Table name="unseen scores" columns={['Method','Hits','False alerts','Missed','Abstained','Precision %','Recall %']}
      rows={scores.map(s=>[s.method,s.hits,s.falseAlerts,s.miss,s.abstain,s.precision,s.recall].map(fmt))}/>
    <Table name="missed and false alerts" columns={['Method','Reason','Vote','Source']}
      rows={scores.flatMap(s=>s.errors.map(x=>[s.method,x.reason,x.vote,x.url]))}/>
  </>}</LocalFile>;
}

function PriorityReplay({rows,download}){
  const [days,span]=useState(10),[window,look]=useState(5),[count,limit]=useState(5);
  let result,error;
  try{result=replay(rows,days,window,count);}catch(e){error=e.message;}
  const rounds=result?.rounds??[];
  return <>
    <Count title="Review sessions" n={days} set={span} max={252}/>
    <Count title="Downside window" n={window} set={look} max={126}/>
    <Count title="List size" n={count} set={limit} max={50}/>
    <p>Fixed current quantities on shared close dates. Downside score = position value × root mean square of negative daily returns, with gains counted as zero. Compare against position size. Uncovered loss includes every omitted decline. No trading, dividends or corporate action adjustments.</p>
    {error?<p role="alert">{error}</p>:<p>{result.common} common closes · {result.excluded} excluded holdings · {rounds.filter(r=>r.next&&r.key==='score').length} scored sessions. Increase Risk sessions for more history.</p>}
    {result&&<Table name="replay summary" columns={['Method','Scored sessions','Largest declines','Missed','Total uncovered loss ₹']}
      rows={result.summary.filter(x=>x.scored).map(x=>[x.key==='score'?'Downside':'Weight',x.scored,x.total,x.missed,fmt(x.uncovered)])}/>}
    <Table name="priority replay" columns={['Close','Method','Priority order','Next close','Largest declines missed','Uncovered loss ₹']}
      rows={[...rounds].reverse().map(r=>[r.day,r.key==='score'?'Downside':'Weight',r.picks.map(x=>x.symbol).join(', '),r.next,r.next?r.missed.map(x=>x.symbol).join(', '):'Pending',fmt(r.uncovered)])}/>
    <button onClick={()=>download({days,window,count,rounds},'private-priority-replay.json')}>Export replay detail</button>
  </>;
}

export function DecisionReview({rows,data,download}){
  const [years,set]=useState(3);
  const points=timeline(rows,years);
  let receipts=[],error;
  try{receipts=receiptChanges(data.refresh??[]);}catch(e){error=e.message;}
  const detail=c=>c.metric+' '+(fmt(c.value)??'—')+' ('+c.status+')';
  return <>
    <details><summary>Thesis timeline and evidence</summary>
      <Count title="Annual checkpoints" n={years} set={set} max={5}/>
      <p>Current monitor rules applied retrospectively to fiscal periods. Only consecutive comparable years can establish a change. These are not historical decision or publication dates.</p>
      <Table name="thesis timeline" columns={['Issuer','Period','Prior PAT','PAT','Growth %','For review','Within limits','Missing','Snapshot','Source']}
        rows={points.map(p=>[p.symbol,p.end,fmt(p.priorProfit),fmt(p.profit),fmt(p.growth),p.checks.filter(c=>['Persistent','New breach','Below standard'].includes(c.status)).map(detail).join(' · '),
          p.checks.filter(c=>['Recovered','Within'].includes(c.status)).map(detail).join(' · '),
          p.checks.length?p.checks.filter(c=>c.status==='Missing').map(c=>c.metric).join(', '):'No annual rule',p.asOf,p.source])}/>
      <Table name="rule history" columns={['Issuer','Prior','Period','Metric','Test','Limit','Previous','Current','Finding']}
        rows={points.flatMap(p=>p.checks.map(c=>[p.symbol,p.from,p.end,c.metric,c.op,c.limit,c.before,c.value,c.status].map(fmt)))}/>
      <button onClick={()=>download(points,'private-thesis-history.json')}>Export timeline evidence</button>
    </details>
    <details><summary>Priority replay and next close</summary><PriorityReplay {...{rows,download}}/></details>
    <details><summary>Compare frozen news predictions</summary>
      <p>First load a JSON array of unique URLs with rules and tone votes (−1 adverse, 0 abstain, 1 other). Then load matching url and adverse boolean labels. Abstaining on adverse reports counts as a miss. Freeze predictions externally before labelling.</p>
      <LocalFile label="Frozen predictions" accept=".json" parse={async f=>{const a=await read(f);scoreNews(a);return a;}}>{a=><Challenge predictions={a}/>}</LocalFile>
    </details>
    <details><summary>Provider receipt changes</summary>
      <p>Last two statement checks for all holdings. Use Check all held statements in Quarterly reconciliation. Only successful components with increasing receipt times and matching scope can show revisions.</p>
      {error&&<p role="alert">{error}</p>}
      <Table name="receipt changes" columns={['Issuer','Part','Earlier','Latest','Earlier time ms','Latest time ms','Earlier basis','Latest basis','Result']}
        rows={receipts.map(x=>[x.symbol,x.name,x.before?.status,x.after?.status,x.before?.at,x.after?.at,x.before?.basis,x.after?.basis,x.result])}/>
    </details>
  </>;
}
