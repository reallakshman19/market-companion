import { FieldReview } from './Evidence.jsx';
import React from 'react';
import { brokerTotals, quarterBridge, checkpoint } from '../../../shared/book/review.js';
import { saveRows, plainColumns } from '../exportRows.js';

const fmt = n => Number.isFinite(n) ? n.toFixed(2) : '—';
export function SettlementSummary({ rows }) {
  const totals = brokerTotals(rows);
  const columns = ['Account', 'Side', 'Lines', 'Incomplete', 'Differences', 'Signed gap', 'Absolute gap'];
  const cells = totals.map(g => [g.account, g.side, g.count, g.missing, g.differences, g.signed, g.absolute]);
  const sum = k => totals.reduce((s, g) => s + g[k], 0);
  return <section>
    <p>{sum('missing')} incomplete · {sum('differences')} differences · net gap ₹{fmt(sum('signed'))} · absolute gap ₹{fmt(sum('absolute'))}</p>
    <p>Only comparable lines contribute to gaps. Equal and opposite errors still count in the absolute gap.</p>
    <button type="button" onClick={() => saveRows('settlement-summary', 'csv', plainColumns(columns), cells)}>Export account totals</button>
  </section>;
}

export function Quarters({ input, set }) {
  const b = quarterBridge(input);
  return <details><summary>Compare four quarters with a filing</summary>
    <p>Enter EPS oldest first using one currency and share basis. Replace a single quarter to measure the effect. Save basis keeps the comparison on this PC.</p>
    <div className="mb-tools">{[1, 2, 3, 4].map(i => <label key={i}>Quarter {i} EPS
      <input type="number" step="any" value={input['q' + i] ?? ''} onChange={set('q' + i)} /></label>)}
      <label>Quarter to compare <select value={input.quarterSlot ?? ''} onChange={set('quarterSlot')}>
        <option value="">Choose</option>{[1, 2, 3, 4].map(i => <option key={i}>{i}</option>)}</select></label>
      <label>Filed quarterly EPS <input type="number" step="any" value={input.filedEPS ?? ''} onChange={set('filedEPS')} /></label>
      <label>Quarter evidence and page <input value={input.quarterEvidence ?? ''} onChange={set('quarterEvidence')} /></label>
    </div>
    <p>Provider total ₹{fmt(b?.total)} · P/E {fmt(b?.reportedPE)} · filing gap ₹{fmt(b?.gap)} · revised total ₹{fmt(b?.adjusted)} · revised P/E {fmt(b?.scenarioPE)}</p>
    <p>This sensitivity check leaves the published ratio and ranking unchanged.</p>
  </details>;
}

export function Checkpoints({ days, runs }) {
  const points = [7, 14].map(n => checkpoint(days, runs, n));
  return <details open><summary>Day 7 and day 14 checkpoints</summary>
    <FieldReview days={days} />
    <p>Local activity only. Each window counts unique closes dated within that window. Confirm field observations separately in the private sheet.</p>
    {points.map(p => <p key={p.length}>Day {p.length} · {p.end} · {p.upcoming ? 'In progress' : 'Review due'} · {p.recorded} active days · {p.closes} in-window closes · {p.upcoming} future days
      {p.gaps.length > 0 && ' · no local activity on ' + p.gaps.join(', ')}</p>)}
    <button type="button" onClick={() => saveRows('observation-windows', 'csv',
      plainColumns(['Day', 'Through', 'Local days', 'In-window closes', 'Future', 'No local activity']),
      points.map(p => [p.length, p.end, p.recorded, p.closes, p.upcoming, p.gaps.join(', ')]))}>Export checkpoint totals</button>
  </details>;
}
