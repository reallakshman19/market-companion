import React,{useState} from 'react';
import {send} from '../client.js';
import {Table,LocalFile} from './ReviewTable.jsx';
import {analyse} from '../../../shared/rank/valuationStudy.js';
import {packet,review} from '../../../shared/rank/thesis.js';

function save(p){
  const a=document.createElement('a');
  a.download=p.symbol+'-research.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(p)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
const fmt=n=>Number.isFinite(n)?+n.toFixed(3):'—';
function View({data}){
  const [selected,choose]=useState('');
  const f=data.firms.find(t=>t.symbol===selected)??data.firms[0],p=packet(data,f);
  const rows=data.firms.map(t=>[t.symbol,t.sector,t.asOf,fmt(t.price),fmt(t.eps),fmt(t.multiple),fmt(t.pe),fmt(t.pe>0&&t.multiple?100*(t.multiple/t.pe-1):null),fmt(t.pb),fmt(t.peerPE),fmt(t.relative),fmt(t.asset),fmt(t.implied),t.peerNames.join(', '),t.source]);
  const metrics=[...new Set(data.firms.flatMap(t=>Object.keys(t.history[0])))].filter(k=>k!=='year');
  return <>
    <label>Company analysis <select value={f.symbol} onChange={e=>choose(e.target.value)}>{data.firms.map(t=><option key={t.symbol}>{t.symbol}</option>)}</select></label>
    <h3>{f.symbol} · {f.sector} · {f.asOf}</h3>
    {(f.stale||!(f.eps>0))&&<p className="ms-warn">Stale, incomplete or non-positive earnings. Check quarter dates before comparing multiples.</p>}
    <p>Close ₹{fmt(f.price)} · trailing EPS ₹{fmt(f.eps)} · P/E {fmt(f.multiple)}× · peer P/E {fmt(f.peerPE)}× · implied annual growth {fmt(f.implied)}%</p>
    <p>Review changes in {f.checks.filter(r=>r[4]==='Review').map(r=>r[0]).join(', ')||'none flagged'}. Higher equity funding is treated as protective. Changes are directional screens. Missing data and low or negative earnings need separate review.</p>
    <Table name="quality changes" columns={['Measure','Previous FY','Latest FY','Difference','Direction']} rows={f.checks}/>
    <p>March financial years · ₹ crore except EPS in ₹. Margins, growth, returns, funding and accruals are percentages. ROE and ROA use average opening and closing balances. Equity = capital + reserves. {f.bank?'Operating margin uses financing profit. Interest burden = interest / revenue.':'Conversion = operating cash / profit. Accruals = (profit − operating cash) / average assets. Cover = (pre-tax profit + interest) / interest.'}</p>
    <Table name="financial history" columns={['Symbol','FY',...metrics]} rows={data.firms.flatMap(t=>t.history.map(r=>[t.symbol,r.year,...metrics.map(k=>fmt(r[k]))]))}/>
    <h3>Valuation and sensitivity</h3>
    <p>Trailing EPS sums four consecutive quarters through {f.quarters?.at(-1)?.end}. Check adjustments and one-offs against provider P/E. Peer prices apply the median of available same-sector multiples to EPS or book value. Peers exclude the selected company and can be sparse.</p>
    <Table name="valuations" columns={['Symbol','Sector','Date','Close','EPS','P/E','Provider','Difference %','P/B','Peer P/E','PE value','PB value','Implied growth %','Peer pool','Source']} rows={rows}/>
    <p>Discounted terminal price = peer earnings value × [(1 + growth) / (1 + discount)] raised to the selected years. Implied growth solves for the current price. Dividends excluded. These are scenarios.</p>
    <Table name="sensitivity" columns={['Symbol','Growth %','Years','Discount %','Exit ₹','Present ₹','Gap %']} rows={data.scenarios.filter(r=>r[0]===f.symbol)}/>
    <h3>Risk versus both indices</h3>
    <p>Current quantities held constant across history for {data.shares} shares. No cash, funds, trading costs or dividends. Missing holdings omit the portfolio. Daily close returns, sample volatility and tracking error annualised over 252 sessions. Downside uses negative returns with a zero target. Verify corporate actions before interpreting extremes.</p>
    <Table name="portfolio risk" columns={['Series','Benchmark','Sessions','Status','Return %','Index %','Excess pp','Daily mean %','Vol %','Downside %','Drawdown %','Beta','Correlation','Up %','Worst %','Best %','Tracking %']} rows={data.riskRows.filter(r=>[f.symbol,'Current holdings'].includes(r[0]))}/>
    <h3>Research with any assistant</h3>
    <p>Share the downloaded packet with your chosen assistant. Includes issuer and peer data, excludes holdings and journal. Import its JSON reply for local review. Check all interpretations manually.</p>
    <button onClick={()=>save(p)}>Export analyst questions</button>
    <LocalFile key={f.symbol} label="Analyst response" accept=".json" parse={async file=>review(p,JSON.parse(await file.text()))}>{answers=>
      <Table name="analyst review" columns={['ID','Question','Check','Reading','Counterpoint','Original evidence']} rows={answers}/>}</LocalFile>
  </>;
}
export function Analysis({d}){
  const [input,set]=useState(null),[result,show]=useState(null),[error,say]=useState('');
  async function run(e){
    e.preventDefault();show(null);say('');
    try{
      const form=new FormData(e.currentTarget);
      const list=JSON.parse(await input.text());
      if(!list?.length)throw Error('Choose a financial history JSON array');
      const keys=list.map(r=>r.key).concat(d.book.filter(h=>h.key?.startsWith('NSE_EQ|')).map(h=>h.key));
      const data=await send('/personal/series',{keys,day:list[0].asOf});
      show(analyse(list,data,d.book,{growth:['low','base','high'].map(k=>Number(form.get(k))),discount:Number(form.get('discount')),years:Number(form.get('years'))}));
    }catch(err){say(err.message);}
  }
  return <details className="research-lab"><summary>Company research and portfolio risk</summary>
    <p>Load consolidated financial histories as JSON. The desk joins local closes and portfolio quantities by ISIN. Enter annual scenario rates in percent.</p>
    <form onSubmit={run} onChange={()=>show(null)}>
      <label>Financial histories <input required type="file" accept=".json" onChange={e=>set(e.target.files[0])}/></label>
      {['low','base','high','discount','years'].map(k=><label key={k}>{k} {k==='years'?'':'%'}<input name={k} type="number" step={k==='years'?1:'any'} required/></label>)}
      <button>Analyse companies</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {result&&<View data={result}/>}
  </details>;
}
