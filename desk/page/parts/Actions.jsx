import { GrowthReview } from './Evidence.jsx';
import { receiptStatus } from '../../../shared/book/review.js';
import { Notice, Bridge } from './Review.jsx';
import { deduction } from '../../../shared/book/evidence.js';
import React, { useState } from 'react';
import { saveDoc, useDoc } from '../client.js';
import { growthBridge } from '../../../shared/rank/basis.js';

const fmt = v => Number.isFinite(v) ? v.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : '—';
export function Definitions({ input, set }) {
  const { second, gap } = growthBridge(input);
  return <><GrowthReview /><Bridge input={input} set={set} /><details><summary>Compare filing definitions</summary>
    <p>Use two positive annual profit pairs three years apart. Match currency, fiscal endpoints and scope including minority interests. Use one scale throughout each pair.</p>
    {['first', 'second'].map((prefix, i) => <div key={prefix} className="mb-tools">{(i ? 'Alternative' : 'Original')}
      {['Currency', 'Period', 'Scope'].map(k => <label key={k}>{k} <input aria-label={prefix + ' ' + k} value={input[prefix + k] ?? ''} onChange={set(prefix + k)} /></label>)}</div>)}
    <div className="mb-tools">{[['altStart', 'Alternative start'], ['altEnd', 'Alternative end'], ['altSource', 'Filing URL']].map(([k, label]) =>
      <label key={k}>{label} <input type={k === 'altSource' ? 'url' : 'number'} step="any" value={input[k] ?? ''} onChange={set(k)} /></label>)}</div>
    <p>Alternative CAGR {fmt(second)}% · {gap == null ? 'Check periods, currency, scope and positive endpoints' : 'Difference ' + fmt(gap) + ' percentage points'}</p>
  </details></>;
}

function Dividend({ event }) {
  const key = 'ex-' + event.id;
  const [saved] = useDoc('settings', key, {});
  const [draft, edit] = useState(null), [message, say] = useState('');
  const data = draft ?? saved;
  const audit = deduction(event, data);
  const prior = event.history.filter(h => h.date < data.ex).at(-1);
  const valid = data.ex && data.ex <= event.date && Number(data.rate) > 0 && prior && !prior.warning;
  const projected = valid ? prior.qty * Number(data.rate) : null;
  const net = event.charges == null ? null : event.gross - event.charges;
  const field = (k, label, type) => <label>{label} <input type={type} step={type === 'number' ? 'any' : undefined}
    value={data[k] ?? ''} onChange={e => { edit({ ...data, [k]: e.target.value }); say('Unsaved'); }} /></label>;
  return <fieldset><legend>{event.account} · {event.name} · {event.date}</legend>
    <div className="mb-tools">{field('ex', 'Ex-date', 'date')}{field('rate', 'Dividend per share', 'number')}
      {field('source', 'Announcement URL', 'url')}{field('credit', 'Bank credit', 'number')}
      {field('withheld', 'Tax withheld', 'number')}{field('otherFees', 'Other deductions', 'number')}{field('reference', 'Voucher reference', 'text')}
      {field('creditDate', 'Bank credit date', 'date')}{field('bankReference', 'Redacted bank reference', 'text')}
      <button type="button" onClick={async () => {
        try { await saveDoc('settings', key, data); say('Saved locally'); } catch (e) { say(e.message); }
      }}>Save check</button> {message}</div>
    <p>{receiptStatus(event, data)} · use short labels without personal or account numbers.</p>
    <p>{audit ? 'Credit gap ₹' + fmt(audit.creditGap) + ' · deduction gap ₹' + fmt(audit.feeGap) : 'Enter bank credit, withholding and other deductions separately'} · {data.reference?.trim() ? 'Verify voucher' : 'Voucher missing'}</p>
    <p>{valid ? fmt(prior.qty) + ' eligible · expected ₹' + fmt(projected) + ' · gross gap ₹' + fmt(event.gross - projected) :
      'Check ex-date, rate and earlier holdings'} · recorded ₹{fmt(event.gross)} · deducted ₹{fmt(event.charges)} · net ₹{fmt(net)}
      {net != null && data.credit != null && data.credit !== '' && ' · bank gap ₹' + fmt(Number(data.credit) - net)}</p>
  </fieldset>;
}

export function Actions({ events }) {
  const [open, show] = useState(false);
  return <details onToggle={e => show(e.currentTarget.open)}><summary>Corporate actions · {events.length}</summary>
    <p>Estimated eligibility uses units before the ex-date. Verify settlement, rounding and withheld amounts with the broker. Each check stays on this PC.</p>
    {open && events.map(e => e.kind === 'dividend' ? <Dividend key={e.id} event={e} /> :
      <div key={e.id}><p>{e.date} · {e.account} · {e.name} · {e.kind} {fmt(e.ratio)} {e.kind === 'bonus' ? 'extra per share' : 'for one'} ·
        units {fmt(e.before.qty)} → {fmt(e.after.qty)} · cost ₹{fmt(e.before.cost)} → ₹{fmt(e.after.cost)}
        {e.after.warning && ' · check trade history'}</p><Notice event={e} /></div>)}
  </details>;
}
