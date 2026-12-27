import React from 'react';
import { blind,calibration } from '../../../shared/rank/research.js';
import { Table,LocalFile } from './ReviewTable.jsx';

export function Calibration({stories}){
  const rows=blind(stories);
  return <details><summary>Calibrate headline signals · {rows.length} events</summary>
    <p>Export the filtered events before scoring. Fill A and optionally a separate reviewer’s B with −1 adverse, 0 uncertain or mixed, 1 favourable. Use ASCII minus. Leave unused rows blank. Keep the same filters. Reviewers and their independence are self-reported.</p>
    <Table name="blind events" columns={['Day','URL','Title','A','B']} rows={rows}/>
    <LocalFile key={JSON.stringify(rows.map(r=>r.slice(0,3)))} label="Scored events CSV" accept=".csv" parse={async f=>calibration(stories,await f.text())}>{r=><>
      <p>Signal vs A · {r.a} · Signal vs B · {r.b} · A vs B · {r.agreement}</p>
      <Table name="class recall" columns={['Reader A','Count','Correct within class']} rows={r.recall}/>
      <Table name="signal audit"  columns={['Day','URL','Title','A','B','Signal','Reason','Result']} rows={r.rows}/>
    </>}</LocalFile>
  </details>;
}
