import React, { useState } from 'react';
import { plainColumns, saveRows } from '../exportRows.js';

export function Table({ columns, rows, name }) {
  return <>
    <button type="button" disabled={!rows.length} onClick={() => saveRows(name, 'csv', plainColumns(columns), rows)}>Export {name}</button>
    <div className="study-scroll"><table><thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 100).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v ?? '—'}</td>)}</tr>)}</tbody>
    </table></div>
    {rows.length > 100 && <p>Showing 100 rows. Export includes all {rows.length}.</p>}
  </>;
}

export function LocalFile({ label, accept, parse, children }) {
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
