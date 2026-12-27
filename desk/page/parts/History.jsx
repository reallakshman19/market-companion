import React,{useState} from 'react';
import {send} from '../client.js';
import {Table} from './ReviewTable.jsx';

const tidy=rows=>rows.map(row=>row.map(v=>Number.isFinite(v)?+v.toFixed(6):v));
export function History({d}){
  const [r,set]=useState(null),[error,say]=useState(''),[busy,wait]=useState(false);
  async function run(e){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    wait(true);set(null);say('');
    try{
      set(await send('/personal/history',{windows:data.get('sessions').split(',').map(Number),indices:data.getAll('indices')}));
    }catch(err){say(err.message);}finally{wait(false);}
  }
  return <details><summary>Historical risk · current units</summary>
    <p>Reprices positive share quantities at stored closes on the first selected index’s dates. Excludes cash, flows and dividends. Check corporate actions and stale closes. This hypothetical basket uses present holdings and can have survivorship bias.</p>
    <form onSubmit={run} onChange={()=>set(null)}>
      <fieldset disabled={busy}>
        <label>Trading sessions, comma separated <input required name="sessions" placeholder="e.g. 21,63,126"/></label>
        <label>Local benchmarks <select aria-label="Local benchmarks" name="indices" multiple required>{d.benchmarks?.map(k=><option key={k}>{k}</option>)}</select></label>
        <button>Calculate historical risk</button>
      </fieldset>
    </form>
    {error&&<p role="alert">{error}</p>}
    {r&&<>
      <p>{r.positions.length} positions · {r.omitted} omitted · sample standard deviation of daily simple returns · worst decline from running peak · excess equals basket return less index. Missing prices suppress paired comparisons.</p>
      <details open><summary>Dated holdings and cash</summary>
        <p>Share accounts, including recorded dividends and charges. Each step divides closing net assets plus withdrawals by prior net assets plus deposits. Non-trading-day entries roll to the next session. First row includes opening movements. Benchmarks use price returns only.</p>
        {r.dated.reason&&<p className="ms-warn">{r.dated.reason}</p>}
        <Table name="dated returns" columns={['Sessions','Return %','Daily SD %','Drawdown %',...r.names.slice(1).map(k=>k+' excess pp'),'Status']} rows={tidy(r.returns)}/>
        <details><summary>Daily ledger and quantities</summary>
          <Table name="dated ledger" columns={['Day','Shares','Cash','Deposits','Withdrawals','Net assets','Missing']} rows={tidy(r.dated.ledger)}/>
          <Table name="dated units" columns={['Day',...r.dated.keys]} rows={r.dated.units}/>
        </details>
      </details>
      <h3>Fixed current quantities</h3>
      <Table name="historical risk"  columns={['Sessions','Series','Start','End','Return %','Daily SD %','Drawdown %','Excess pp','Coverage']} rows={tidy(r.rows)}/>
      <details><summary>Inspect input series</summary>
        <Table name="risk positions" columns={['Symbol','Key','Units']} rows={r.positions}/>
        <Table name="risk paths" columns={['Day',...r.names]} rows={r.paths}/>
      </details>
    </>}
  </details>;
}
