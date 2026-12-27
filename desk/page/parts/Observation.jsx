import React, { useState } from 'react';
import { call } from '../client.js';

export function Observation({ today }) {
  const [date, setDate] = useState(today);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function inspect() {
    setBusy(true); setError(''); setReport(null);
    try { setReport(await call('GET', '/ranking/observations?start=' + encodeURIComponent(date))); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'private-observations-' + date + '-' + report.today + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <details><summary>Daily evidence and recovery counts</summary>
    <p>Choose the first day of the trial. Dates use India time. Days with no local activity stay visible.</p>
    <div className="mb-tools"><label>First day <input type="date" value={date} max={today}
      onChange={event => { setDate(event.target.value); setReport(null); }} /></label>
      <button type="button" disabled={busy} onClick={inspect}>Review period</button></div>
    {error && <p className="ms-warn">{error}</p>}
    {report?.start === date && <>
      <p>{report.observed} of {report.records.length} days with a run or job attempt. {report.aligned} of {report.sessions} completed sessions with a same-day ranking date.</p>
      <p>Research uses the entered addition date. Figures count distinct numeric measures accepted per issuer that day. This does not verify the researcher or the arrival time. {report.undated} records have missing or invalid dates.</p>
      <div className="mb-short">{report.records.map(row => <p key={row.day}>
        <strong>{row.day}</strong> · {row.completed ? 'Closed' : row.session ? 'In progress' : 'Non-trading day'} · {row.runs ? row.runs + ' runs, ranking for ' + row.close : 'No saved run'} · {row.attempts} jobs, {row.failures} failed · {row.companies} issuers, {row.usable} figures from {row.facts} fact rows · {row.answers} answers
      </p>)}</div>
      <p>Compare after recovery · {report.inventory.book_log} Book rows · {report.inventory.trades} trades · {report.inventory.facts} facts · {report.inventory.candles_day} daily bars · {report.lists} lists · {report.snapshots} saved runs</p>
      <button type="button" onClick={save}>Export private observations and outcomes</button>
      <p>Contains decision symbols and dates. Keep it private.</p>
    </>}
  </details>;
}
