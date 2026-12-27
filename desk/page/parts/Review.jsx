import { SettlementSummary, Quarters } from './Checkpoints.jsx';
import React, { useState } from 'react';
import { saveDoc, useDoc } from '../client.js';
import { plainColumns, saveRows } from '../exportRows.js';
import { adjustedMultiple, rollingEarnings } from '../../../shared/book/evidence.js';

const fmt = x => Number.isFinite(x) ? Number(x.toFixed(5)) : '—';
export function Bridge({ input, set }) {
  const trailing = rollingEarnings(input.annualEPS, input.priorHalf, input.latestHalf, input.epsFactor);
  return <details><summary>Trace per-share adjustments</summary>
    <p>Use the statement basis, divide by the shares per original share, then add the documented change per new share. Use 1 for unchanged shares and 0 for no adjustment. A small gap alone cannot verify a reason.</p>
    <Quarters input={input} set={set} />
    <h4>Trailing EPS from two half years</h4>
    <p>Annual less prior first half plus current first half, divided by the EPS share factor below. Use the same accounting basis throughout. Rounded EPS and changes in weighted shares can affect the result.</p>
    <div className="mb-tools">{[['annualEPS', 'Annual EPS'], ['priorHalf', 'Prior H1 EPS'], ['latestHalf', 'Latest H1 EPS']].map(([key, label]) =>
      <label key={key}>{label} <input type="number" step="any" value={input[key] ?? ''} onChange={set(key)} /></label>)}</div>
    <p>Trailing estimate ₹{fmt(trailing)} · implied P/E {fmt(trailing > 0 && +input.quote > 0 ? input.quote / trailing : null)}</p>
    {['eps', 'book'].map(k => {
      const name = k === 'eps' ? 'EPS' : 'Book value';
      const result = adjustedMultiple(input.quote, input[k], { factor: input[k + 'Factor'],
        adjustment: input[k + 'Change'], reference: input[k + 'Alt'] });
      return <fieldset key={k}><legend>{name}</legend>
        <div className="mb-tools">{[['Factor', 'Share factor'], ['Change', 'Change per share'], ['Note', 'Reason and filing page']].map(([suffix, label]) =>
          <label key={suffix}>{label} <input aria-label={name + ' ' + label} type={suffix === 'Note' ? 'text' : 'number'} step="any"
            value={input[k + suffix] ?? ''} onChange={set(k + suffix)} /></label>)}</div>
        <p>Adjusted ₹{fmt(result?.adjusted)} · gap to provider ₹{fmt(result?.gap)} · multiple {fmt(result?.ratio)} · {input[k + 'Note']?.trim() ? 'Check cited basis' : 'Reason missing'}</p>
      </fieldset>;
    })}
  </details>;
}

export function Notice({ event }) {
  const key = 'notice-' + event.id;
  const [saved] = useDoc('settings', key, {});
  const [draft, edit] = useState(null), [note, say] = useState('');
  const data = draft ?? saved;
  const valid = +data.old > 0 && +data.units > 0;
  const factor = valid ? +data.units / +data.old : null;
  return <details><summary>Check issuer notice · {event.name}</summary>
    <div className="mb-tools">{[['record', 'Record date', 'date'], ['old', 'Existing shares'], ['units', event.kind === 'bonus' ? 'Extra shares' : 'Resulting shares'], ['url', 'Notice URL', 'url']].map(([k, label, type]) =>
      <label key={k}>{label} <input type={type || 'number'} step="any" value={data[k] ?? ''} onChange={e => { edit({ ...data, [k]: e.target.value }); say('Unsaved'); }} /></label>)}
      <button type="button" onClick={async () => {
        try { await saveDoc('settings', key, data); say('Saved locally'); } catch (e) { say(e.message); }
      }}>Save notice</button> {note}</div>
    <p>{!valid ? 'Enter both quantities' : Math.abs(factor - event.ratio) < 1e-8 ? 'Ratio agrees' : 'Check ratio'} · {data.record ? data.record === event.date ? 'Dates coincide' : 'Record and entry dates differ' : 'Record date missing'} · {data.url ? 'Verify source' : 'Source missing'}</p>
  </details>;
}

export function StatementCheck({ rows }) {
  if (!rows?.length) return null;
  const columns = ['File row', 'Account', 'Symbol', 'Side', 'Signed amount', 'Expected', 'Gap', 'Result'];
  const cells = rows.map(r => [r.line, r.account, r.symbol, r.kind, r.reported, r.expected, r.gap, r.status]);
  const issues = cells.filter(r => r[6] !== 0);
  return <details open><summary>Settlement check · {rows.length - issues.length} of {rows.length} agree</summary>
    <SettlementSummary rows={rows} />
    <p>Before grouping or excluding duplicates. Use signed rupees with negative debits. Each line is rounded to the nearest paisa.</p>
    <button type="button" onClick={() => saveRows('settlement', 'csv', plainColumns(columns), cells)}>Export settlement check</button>
    {issues.slice(0, 20).map(r => <p key={r[0]} className="ms-warn">Row {r[0]} · {r[2]} · {r[7]} · gap ₹{fmt(r[6])}</p>)}
    {issues.length > 20 && <p>Export for all {issues.length} exceptions.</p>}
  </details>;
}
