import React, { useState } from 'react';
import { openPackage } from '../../../shared/book/packageReview.js';
import { fieldWindows, growthCases } from '../../../shared/book/windows.js';
import { plainColumns, saveRows } from '../exportRows.js';

function Table({ columns, rows, name }) {
  return <>
    <button type="button" disabled={!rows.length} onClick={() => saveRows(name, 'csv', plainColumns(columns), rows)}>Export {name}</button>
    <div className="study-scroll"><table><thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 100).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v ?? '—'}</td>)}</tr>)}</tbody>
    </table></div>
    {rows.length > 100 && <p>Showing 100 rows. Export includes all {rows.length}.</p>}
  </>;
}

function LocalFile({ label, accept, parse, children }) {
  const [state, set] = useState({});
  return <>
    <label>{label} <input type="file" accept={accept} disabled={state.busy} onChange={async e => {
      const file = e.target.files[0];
      if (!file) return;
      set({ busy: true });
      try { set({ result: await parse(file) }); } catch (error) { set({ error: error.message }); }
    }} /></label>
    {state.busy && <p>Checking locally…</p>}
    {state.error && <p role="alert" className="ms-warn">{state.error}</p>}
    {state.result && children(state.result)}
  </>;
}

const money = n => n == null ? null : (n / 100).toFixed(2);
export function EvidenceReview() {
  const [filter, choose] = useState('All');
  return <details><summary>Review settlement and dividend ZIP</summary>
    <p>Read-only on this device. Use trades.csv, fees.csv, settlements.csv, dividends.csv and the voucher and bank credit excerpts. No holdings or receipts are posted.</p>
    <LocalFile label="Evidence ZIP" accept=".zip" parse={async f => openPackage(new Uint8Array(await f.arrayBuffer()))}>{d => {
      const count = kind => d.records.filter(r => r.kind === kind && r.status === 'Exact').length;
      const exceptions = d.records.filter(r => r.status !== 'Exact').length;
      const pool = d.records.filter(r => r.kind === 'Pool').reduce((s, r) => s + r.count, 0);
      const columns = ['Classification', 'Type', 'Reference', 'Lines', 'Expected ₹', 'Reported ₹', 'Gap ₹', 'Result', 'File warnings'];
      const rows = d.records.filter(r => filter === 'All' || r.kind === filter || r.status === filter)
        .map(r => [d.classification, r.kind, r.key, r.count, money(r.expected), money(r.reported), money(r.gap), r.status, d.issues.length]);
      return <section>
        <h4>{d.classification} · {d.verified} manifest entries verified</h4>
        <p>{d.trades} trades · {d.fees} fee lines · {pool} pooled trades</p>
        <p>Exact matches · {count('Trade')} individual · {count('Pool')} pools · {count('Dividend')} dividends · {exceptions} to review</p>
        <p>Amounts use INR. Pool charges are counted once. Exact arithmetic does not prove authenticity.</p>
        {d.issues.length > 0 && <p className="ms-warn">{d.issues.length} file warnings · {d.issues.slice(0, 5).join(' · ')}</p>}
        <label>Review rows <select aria-label="Review rows" value={filter} onChange={e => choose(e.target.value)}>
          {['All', 'Trade', 'Pool', 'Dividend', 'Review'].map(k => <option key={k}>{k}</option>)}</select></label>
        <Table name="package review" columns={columns} rows={rows} />
      </section>;
    }}</LocalFile>
  </details>;
}

export function GrowthReview() {
  return <details><summary>Test three-year growth definitions</summary>
    <p>Use FY23 and FY26 pairs with columns company, published, net23, net26 and optional EPS, PBT and OP pairs. A match within half a percentage point is a numerical clue only. Blank or nonpositive pairs stay unclassified.</p>
    <LocalFile label="Growth evidence CSV" accept=".csv" parse={async f => growthCases(await f.text())}>{rows =>
      <Table name="growth checks" columns={['Company', 'Published %', 'Net %', 'EPS %', 'Pretax %', 'Operating %', 'Within 0.5 pp']} rows={rows} />
    }</LocalFile>
  </details>;
}

export function FieldReview({ days }) {
  return <details><summary>Check field observation CSV</summary>
    <p>Use the Observation tab export. Counts exclude future dates and stale closes outside the selected window. Missing today can mean the observation is still due. Aggregates cannot prove individual rank moves.</p>
    <LocalFile key={days[0]?.day} label="Observation CSV" accept=".csv" parse={async f => fieldWindows(await f.text(), days)}>{rows =>
      <Table name="field checks" columns={['Day', 'Through', 'Observed', 'Closes', 'Duplicate dates', 'Review dates', 'Absent dates', 'Future']} rows={rows} />
    }</LocalFile>
  </details>;
}
