import React,{useState} from 'react';
import {trace,historyPacket,check,compare,newsAudit} from '../../../shared/rank/lab.js';
import {Table,LocalFile} from './ReviewTable.jsx';
function save(packet){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(packet)],{type:'application/json'}));
  a.download='quarter-research.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
export function Lab({d}){
  const [periods,set]=useState('');
  return <details className="research-lab"><summary>Evidence and method checks</summary>
    <p>Files stay in this browser. Export Ranking and Facts as CSV. Estimates use the saved weights and missing items from the export. Confirm with the next sync. Zero headlines may still count towards coverage.</p>
    <LocalFile label="Ranking CSV" accept=".csv" parse={f=>f.text()}>{rank=>
      <LocalFile label="Facts CSV" accept=".csv" parse={async f=>trace(rank,await f.text(),d.today,d.rankWeights)}>{r=><>
        <Table name="rank replay" columns={['Issuer','Snapshot','Coverage %','Accepted','Estimate %','Review','Missing at snapshot']} rows={r.companies}/>
        <Table name="fact receipt" columns={['ID','Issuer','Field','Added','Disposition','Source']} rows={r.log}/>
      </>}</LocalFile>}</LocalFile>
    <h3>Quarterly research</h3>
    <p>JSON array of symbol, period (Sep 2026), sales and profit in INR crore, eps in INR and source URL. Margin uses profit / sales. Annual change compares the same quarter last year with a positive base. Publication dates are required separately for historical decisions.</p>
    <LocalFile label="Consolidated quarters" accept=".json" parse={async f=>historyPacket(JSON.parse(await f.text()),d.today)}>{p=><>
      <button onClick={()=>save(p)}>Export research questions</button>
      <p>{p.questions.length} questions · {p.metrics.length} measures · review company names before sharing</p>
      <LocalFile label="Assistant claims" accept=".json" parse={async f=>check(p,JSON.parse(await f.text()))}>{rows=>
        <Table name="claim audit" columns={['ID','Claim','Record','Review','Reason','Counterargument']} rows={rows}/>}</LocalFile>
      <Table name="quarter measures" columns={['ID','Value','Unit','Source']} rows={p.metrics.map(m=>[m.id,m.value,m.unit,m.source])}/>
    </>}</LocalFile>
    <h3>Equal-weight comparison</h3>
    <p>CSV with day (YYYYMMDD), NSE_EQ| keys and NSE_INDEX|Nifty 50 and NSE_INDEX|Nifty 500. Equal initial amounts with no rebalancing, costs or dividends. Advancing counts positive returns within this sample. Selected companies may introduce survivorship bias. No forecasting claim.</p>
    <label>Session counts <input value={periods} onChange={e=>set(e.target.value)}/></label>
    <LocalFile key={periods} label="Daily closes" accept=".csv" parse={async f=>compare(await f.text(),periods.split(',').map(Number))}>{rows=>
      <Table name="baseline results" columns={['Sessions','From','Through','Basket %','50 %','500 %','vs 50 pp','vs 500 pp','Advancing','Measured','Basis']} rows={rows}/>}</LocalFile>
    <h3>News validation</h3>
    <p>CSV columns Issuer, Title, URL, Direct (1 or 0), Direction (-1, 0 or 1). Tests proposed tags, independently of headline direction. Sampled headlines alone cannot establish market breadth.</p>
    <LocalFile label="Labeled news" accept=".csv" parse={async f=>newsAudit(await f.text())}>{r=><>
      <Table name="news measures" columns={['Measure','Score']} rows={r.summary}/>
      <Table name="news cases" columns={['Issuer','Title','URL','Label','Accepted','Direction','Signal','Reason']} rows={r.out}/>
    </>}</LocalFile>
  </details>;
}
