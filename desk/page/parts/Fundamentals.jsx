import { cementScope } from '../../../shared/rank/cement.js';
import { aluminiumScope } from '../../../shared/rank/aluminium.js';
import React, { useState } from 'react';
import { analyseCompany, analyseFiling, evidencePacket } from '../../../shared/rank/fundamentals.js';
import { isSteel } from '../../../shared/rank/steelCycle.js';
import { fields } from '../../../shared/rank/fundamentalSources.js';
import { parseColumns } from '../../../shared/rank/filingTable.js';
import './fundamentals.css';

const format = (value, unit) => new Intl.NumberFormat('en-IN', { maximumFractionDigits:4 }).format(value) + ' ' + unit;
function Trace({ input }) {
  return <li><b>{input.label}</b> · {format(input.value,input.unit)} · {input.end || 'Period unknown'} · {input.basis}
    <br/><a href={input.source} target="_blank" rel="noreferrer">{input.location}</a>
    {' · '}{input.published ? 'Published ' + input.published : 'Received ' + input.received}</li>;
}
function Reading({ title, points, report, empty }) {
  return <div><h3>{title}</h3>{points.length ? <ul>{points.map(point => <li key={point.text}>{point.text}
    {point.evidence.map(id => {
      const item = report.findings.find(x => x.id === id) ?? report.facts.find(x => x.id === id);
      return <details key={id}><summary>{item.label} · {format(item.value,item.unit)}</summary>
        <ul>{(item.inputIds ?? [item.id]).map(ref => <Trace key={ref} input={report.facts.find(x => x.id === ref)}/>)}</ul></details>;
    })}</li>)}</ul> : <p>{empty}</p>}</div>;
}
function SteelHistory({ report }) {
  const find = key => report.findings.find(f=>f.key===key);
  const list = report.steel.ends.map(end => {
    const fact = key => report.facts.find(x=>x.field===key && x.end===end);
    const sales=fact('sales'), profit=fact('profit');
    return {end,sales,profit};
  });
  return <section aria-label="Steel history" className="mc-area">
    <h3>Steel cycle · {list.length} of {report.steel.years} annual periods</h3>
    <div className="mc-reasons">
      {['steelMargin','steelGap','steelLosses','steelUnit','netLeverage','pe','steelPB','free'].map(key=>{
        const x=find(key);
        return x && <div key={key}>{x.label}<br/><b>{format(x.value,x.unit)}</b></div>;
      })}
    </div>
    <details><summary>Check annual figures and sources</summary>
      <ul>{list.map(({end,sales,profit})=><li key={end}><a href={(profit||sales)?.source} target="_blank" rel="noreferrer">{end}</a>
        {' · Sales '}{sales ? format(sales.value,sales.unit) : 'missing'}
        {' · Profit '}{profit ? format(profit.value,profit.unit) : 'missing'}</li>)}</ul>
    </details>
    <p>Compare valuation with the margin gap and loss years. Open the calculations below for formulas and source rows.</p>
  </section>;
}
function Findings({ report }) {
  const t = report.thesis;
  const [error, setError] = useState('');
  async function download() {
    try {
      const packet = await evidencePacket(report);
      const a = document.createElement('a');
      a.download = report.symbol + '-' + report.asOf + '-fundamentals.json';
      a.href = URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)], { type:'application/json' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (err) { setError(err.message); }
  }
  return <section aria-label="Fundamental findings">
    <div className="mb-tools"><b>{report.symbol} · {report.type} · {report.origin} · as of {report.asOf}</b>
      <button type="button" onClick={download}>Export AI evidence</button></div>
    {error && <p role="alert">{error}</p>}
    <p>{report.period ? 'Period ending ' + report.period + ' · ' + report.basis + ' · ' + report.unit : 'No annual period in scope.'}</p>
    <p className="ms-note">{t.scope} Exports include source links and inputs, without portfolio quantities or a trade instruction.</p>
    {!!report.warnings.length && <ul className="mc-cautions">{report.warnings.map((x,i) => <li key={i}>{x}</li>)}</ul>}
    {report.cement && <section aria-label="Cement evidence" className="mc-area">
      <h3>{report.cement.scope} · {report.basis}</h3>
      <div className="mc-reasons">{report.findings.filter(f=>f.group==='Cement operations').map(f=>
        <div key={f.id}>{f.label}<br/><b>{format(f.value,f.unit)}</b></div>)}</div>
      <p>These ratios spread company totals over tonnes sold. Other businesses can affect them.
        Open Cement operations below for formulas and dated sources.</p>
    </section>}
    {report.aluminium && <section aria-label="Aluminium evidence" className="mc-area">
      <h3>{report.aluminium.scope} · {report.aluminium.measure}</h3>
      <div className="mc-reasons">{report.findings.filter(f=>f.group==='Aluminium operations').map(f=>
        <div key={f.id}>{f.label}<br/><b>{format(f.value,f.unit)}</b></div>)}</div>
      <p>Open Aluminium operations below for formulas and dated sources. LME measures the market price.
        Group power and fuel includes other businesses.</p>
    </section>}
    {report.steel && <SteelHistory report={report}/>}
    <h3>Interpretation</h3>
    <div className="mc-reasons">
      <Reading title="Supporting evidence" points={t.supporting} report={report} empty="No supporting observation established."/>
      <Reading title="Contrary evidence" points={t.opposing} report={report} empty="No adverse observation established. Check the gaps."/>
      <Reading title="What would change the view" points={t.revisit} report={report} empty="Obtain comparable filings and a dated valuation."/>
    </div>
    <h3>Calculations and coverage</h3>
    {report.coverage.map(({ group, present, total }) => <section key={group} className="mc-area">
      <b>{group} · {present} of {total} measures available</b>
      {report.findings.filter(x => x.group === group).map(item => <details key={item.id}>
        <summary>{item.label} · {format(item.value,item.unit)}</summary>
        <p>{item.formula} · {item.reason}</p>
        <ul>{item.inputIds.map(ref => <Trace key={ref} input={report.facts.find(x => x.id === ref)}/>)}</ul>
      </details>)}
    </section>)}
    <details><summary>Missing evidence ({report.missing.length})</summary>
      <ul>{report.missing.map(x => <li key={x.key}><b>{x.label}</b> · {x.reason}</li>)}</ul>
    </details>
    {report.feed && <details><summary>Provider coverage</summary><ul>{report.feed.map(x =>
      <li key={x.part}>{x.part} · {x.status} {x.basis} {x.at ? new Date(x.at).toISOString() : ''}</li>)}</ul></details>}
  </section>;
}

function Columns() {
  return <>
    <p>Use two twelve-month columns from one release. Enter positive capital expenditure, actual percentages and basic EPS per share. Leave missing lines blank.</p>
    <div className="mc-fields">
      <label>Research cutoff<input name="asOf" required type="date"/></label>
      <label>Release date<input name="published" required type="date"/></label>
      <label>Annual period end<input name="end" required type="date"/></label>
      <label>Prior year end<input name="priorEnd" type="date"/></label>
      <label>Accounts<select name="basis" required><option value="">Choose scope</option><option>consolidated</option><option>standalone</option></select></label>
      <label>Amounts<select name="unit" required><option value="">Choose unit</option><option>INR crore</option><option>USD million</option></select></label>
      <label>Business<select name="kind"><option value="">From company register</option><option>company</option><option>bank</option><option>lender</option></select></label>
      <label>Filing link<input name="source" type="url" required/></label>
      <label>Page or table<input name="location" required/></label>
    </div>
  </>;
}
function CementInput({about}) {
  const spec=cementScope(about);
  if (!spec) return null;
  return <details className="mc-area"><summary>Add cement disclosures</summary>
    <p>Use {spec.basis} INR crore. Attach <b>cement</b> to each March annual row.
      Use the same filing for both years, including its comparative figures. Cite statement and volume pages in location.</p>
    <pre>{JSON.stringify({scope:spec.scope,volumeMt:null,powerFuel:null,freight:null},null,2)}</pre>
    <p>Enter sales volume in million tonnes (lakh tonnes ÷ 10), power and fuel, and freight and forwarding.
      Use audited operating revenue for sales. Exclude separately reported credits. Leave missing amounts blank or null.</p>
  </details>;
}

function AluminiumInput({about}) {
  const scope=aluminiumScope(about);
  if (!scope) return null;
  return <details className="mc-area"><summary>Add aluminium disclosures</summary>
    <p>Attach this optional object as <b>aluminium</b> inside each March annual row. Use consolidated INR crore.
      Give the statement and segment pages in the annual location. Use revenue before eliminations and the corresponding segment result.</p>
    <pre>{JSON.stringify({...scope,revenue:null,result:null,powerFuel:null,outputKt:null,
      lme:{end:'YYYY-03-31',usdPerT:null,published:'YYYY-MM-DD',source:'HTTPS link',location:'Table or page'}},null,2)}</pre>
    <p>Enter group power and fuel, primary aluminium production in thousand tonnes and the matching fiscal year's
      LME cash average in USD per tonne. Give the benchmark its own source and date. Omit unavailable entries.</p>
  </details>;
}

function Panel({ company }) {
  const [mode, setMode] = useState('feed');
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const reset = () => { setAnswer(null); setError(''); };
  function show(e) {
    e.preventDefault();
    reset();
    try {
      const input = mode === 'json' ? JSON.parse(draft) :
        parseColumns(company.about, Object.fromEntries(new FormData(e.currentTarget)), draft);
      const years = new FormData(e.currentTarget).get('steelYears');
      if (years && input) input.steelYears = Number(years);
      setAnswer(analyseFiling(company.about, input, company.researchDay));
    } catch (err) { setError(err.message); }
  }
  function feed() {
    let report;
    try { report = analyseCompany(company); }
    catch (err) { return <p role="alert">{err.message}</p>; }
    return <Findings report={report}/>;
  }
  return <>
    <div className="mb-tools"><b>{company.about.symbol} · {company.about.isin} · {company.held ? 'Held' : 'Not held'}</b>
      {Object.entries({feed:'Company feed', columns:'Paste columns', json:'Paste filing JSON'}).map(([id,title]) =>
        <button type="button" key={id} aria-pressed={id===mode} onClick={()=>{ if(id!==mode){reset();setMode(id);setDraft('');} }}>{title}</button>)}
    </div>
    {mode === 'feed' ? feed() : <>
      <form key={mode} onSubmit={show} onChange={reset}>
        {mode === 'columns' ? <Columns/> : <p>Use one basis and unit. Include releases as separate annual rows, with the actual publication date for each comparative. A close must have the same currency and share basis as annual basic EPS.</p>}
        {mode==='json' && <CementInput about={company.about}/>}
        {mode==='json' && <AluminiumInput about={company.about}/>}
        {mode==='json' && isSteel(company.about) && <div className="mc-area">
          <label>Steel cycle history<select name="steelYears">
            <option value="">Use filing setting if supplied</option>
            {[7,8,9,10].map(n=><option key={n} value={n}>{n} years</option>)}
          </select></label>
          <p>Enter consecutive March years of consolidated sales and profit in INR crore. Include losses. Add deliveriesMt, reported ebitda and netDebt for operating measures. For price to book, enter ownerEquity, ordinaryShares as a count and a matching quote. Check for share splits.</p>
        </div>}
        <details><summary>Input format and field names</summary>
          {mode === 'json' && <pre>{JSON.stringify({symbol:company.about.symbol,isin:company.about.isin,asOf:'YYYY-MM-DD',basis:'consolidated or standalone',unit:'INR crore or USD million',kind:'company, bank or lender',annual:[{end:'YYYY-MM-DD',months:12,published:'YYYY-MM-DD',source:'HTTPS filing address',location:'page or table',sales:null,profit:null}],quote:{isin:company.about.isin,price:null,day:'YYYY-MM-DD',source:'HTTPS filing address',currency:'INR or USD',epsEnd:'YYYY-MM-DD'}},null,2)}</pre>}
          <p>{mode === 'json' ? 'Omit quote if unavailable. Replace blank numeric fields or omit them.' : 'Paste field name, current and prior value from three spreadsheet columns, separated by tabs. No heading or thousands separators.'}</p>
          <ul>{Object.entries(fields).filter(([k])=>!['ordinaryShares','ownerEquity','deliveriesMt'].includes(k) || (mode==='json' && isSteel(company.about))).map(([k,label])=><li key={k}><b>{k}</b> · {label}</li>)}</ul>
        </details>
        <label>{mode==='json' ? 'Filing JSON' : 'Account lines (field, current, prior)'}
          <textarea rows={6} required value={draft} onChange={e=>setDraft(e.target.value)} spellCheck="false"/></label>
        <div className="mb-tools"><button type="submit">Analyse filing</button>
          <span>Local analysis only. Export before changing share or input mode.</span></div>
      </form>
      {error && <p role="alert">{error}</p>}
      {answer && <Findings report={answer}/>}
    </>}
  </>;
}

export function Fundamentals({ company }) {
  const [opened, open] = useState(false);
  return <details className="ms-box mc-fundamentals" onToggle={event=>{if(event.currentTarget.open)open(true);}}>
    <summary>Fundamental analysis</summary>
    {opened && <Panel company={company}/>}
  </details>;
}
