import React, { useState } from 'react';
import { Autonomous } from './Autonomous.jsx';

import { useMarketB } from '../context.js';
import { reload, send, useData } from '../client.js';
import { Box } from '../ui/Box.jsx';
import { formatNumber } from '../format.js';
import { Problem } from '../ui/Parts.jsx';

const Link = ({ to, children }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;
const status = e => e.error || (e.ready ? 'Current' : e.run ? 'Stale · awaiting refresh' : 'Awaiting first check');
const stamp = ms => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';
const amount = n => Number.isFinite(n) ? formatNumber(n, 3) : '—';

function save(packet) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = packet.symbol + '-' + packet.run.slice(0, 12) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Sources({ packet: e }) {
  if (!e) return null;
  return <Box title="NSE evidence">
    <strong>{e.symbol} · {e.isin}</strong>
    <p className={e.ready ? 'ms-source' : 'ms-note'}>{status(e)} · Checked {stamp(e.checked)}{e.expected && ' · Expected close ' + e.expected}</p>
    {e.run && <>
      <div className="mb-tools"><Link to={e.index}>Filing history</Link>
        {e.quote && <Link to={e.quote.source}>₹{formatNumber(e.quote.close, 2)} close on {e.quote.day} · EQ file</Link>}
        <button type="button" onClick={() => save(e)}>Save evidence JSON</button></div>
      <p>Consolidated results in ₹ crore. Net profit includes non-controlling interests. Basic EPS in ₹.</p>
      <div style={{ overflowX: 'auto' }}><table className="mb-table"><thead><tr>
        {['Quarter ended', 'Sales', 'Net profit', 'Basic EPS', 'Released IST', 'Source'].map(s => <th key={s}>{s}</th>)}
      </tr></thead><tbody>{e.reports.map(r => <tr key={r.seq}>
        <td>{r.end}</td><td>{amount(r.quarter.revenue)}</td><td>{amount(r.quarter.net_profit)}</td><td>{amount(r.quarter['EPS - Basic'])}</td>
        <td>{r.published.slice(0, 19).replace('T', ' ')}{r.revision && ' · revised'}</td>
        <td><Link to={r.page}>Report</Link> · <Link to={r.xml}>XML</Link></td>
      </tr>)}</tbody></table></div>
      {e.excluded.map(item => <p className="ms-note" key={item.seq}>Excluded from raw totals <Link to={item.page}>{item.end}</Link> · {item.reason}</p>)}
      {e.reports.filter(r => r.annualAudit && r.annualAudit !== r.indexAudit).map(r => <p key={r.seq} className="ms-note">For {r.end} the index says {r.indexAudit}. The annual column in the filing says {r.annualAudit}.</p>)}
      <details><summary>Check a figure against the filing</summary>
        <p>Use OneD for the quarter, FourD for the year to date including March annual results, and OneI for the balance sheet. June uses OneD for both periods. Divide INR by 10,000,000 for crore. EPS is already in rupees. In the price file use {e.symbol}, EQ and CLOSE_PRICE.</p>
        <dl>{Object.entries(e.concepts).map(([key, name]) => <div key={key}><dt>{key}</dt><dd style={{ overflowWrap: 'anywhere' }}>{name}</dd></div>)}</dl>
        <p style={{ overflowWrap: 'anywhere' }}>Snapshot {e.run} · Saved JSON includes the SHA-256 digest for each file.</p>
      </details>
    </>}
  </Box>;
}

export function Pilot() {
  const { go } = useMarketB();
  const [busy, setBusy] = useState(false), [error, setError] = useState(null);
  async function refresh() {
    setBusy(true);
    setError(null);
    try { await send('/jobs/evidence/run'); }
    catch (problem) { setError(problem); }
    finally { reload('/evidence'); setBusy(false); }
  }
  const state = useData('/evidence', { on: 'evidence', every: 60000 });
  const { rows, job } = state.data ?? {};
  if (state.error) return <Problem error={state.error} />;
  if (!rows?.length) return null;
  return <>
    <Autonomous />
    <Box title="NSE financial evidence">
    <p>{rows.filter(e => e.ready).length} of {rows.length} current · {rows.reduce((n, e) => n + (e.excluded?.length ?? 0), 0)} raw filing exceptions. Local AI separately validates historical exceptions and shows any adjustments.</p>
    <div style={{ overflowX: 'auto' }}><table className="mb-table"><thead><tr>
      {['Company', 'Quarter', 'Sales ₹ cr', 'Net profit ₹ cr', 'Close ₹', 'Session', 'Checks'].map(s => <th key={s}>{s}</th>)}
    </tr></thead><tbody>{rows.map(e => <tr key={e.isin}>
      <td><button type="button" onClick={() => go({ tab: 'invest', sub: 'stock', item: 'NSE_EQ|' + e.isin })}>{e.symbol}</button></td>
      <td>{e.latest || '—'}</td><td>{amount(e.reports?.[0].quarter.revenue)}</td><td>{amount(e.reports?.[0].quarter.net_profit)}</td>
      <td>{amount(e.quote?.close)}</td><td>{e.quote?.day || '—'}</td>
      <td>{status(e)}{e.excluded?.length ? ' · gap ' + e.excluded.map(x => x.end).join(', ') : ''}</td>
    </tr>)}</tbody></table></div>
    <button type="button" disabled={busy || job.running || !job.ready} onClick={refresh}>{busy || job.running ? 'Checking NSE…' : 'Refresh evidence'}</button>
    {error && <Problem error={error} />}
    <p className="ms-source">{job.running ? 'Checking NSE…' : job.ready ? 'Next check ' + stamp(job.next) : 'Waiting for the instrument list'} · Data › Jobs shows previous results. These checks do not affect ranking.</p>
    </Box>
  </>;
}
