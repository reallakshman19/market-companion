import React, { useState } from 'react';
import { bases, calculate, comparisons } from '../../../shared/rank/financial.js';
import { FIGURES } from '../../../shared/rank/facts.js';
import { useDoc } from '../client.js';

const number = value => Number.isFinite(value) ? Number(value.toFixed(5)) : '—';
export function Calculation({ form, set }) {
  const code = FIGURES[form.field]?.[0], fields = bases[code];
  if (!code) return null;
  const values = fields?.map((_, i) => form.inputs?.[i]?.trim() ? Number(form.inputs[i]) : null);
  const answer = calculate(code, values);
  return <>
    <label>Reporting period <input placeholder="FY 2026, consolidated" maxLength={40} value={form.period ?? ''} onChange={e => set({ period: e.target.value })} /></label>
    <label>Source currency <input placeholder="INR, USD or unknown" maxLength={3} value={form.currency ?? ''} onChange={e => set({ currency: e.target.value.toUpperCase() })} /></label>
    {fields && <details><summary>Calculate from source figures</summary>
      <p>Use matching units, currency and consolidated accounts throughout.</p>
      {fields.map((label, i) => <label key={label}>{label} <input inputMode="decimal" value={form.inputs?.[i] ?? ''}
        onChange={e => { const inputs = [...(form.inputs ?? [])]; inputs[i] = e.target.value; set({ inputs, useInputs: false }); }} /></label>)}
      <button type="button" onClick={() => answer !== null && set({ value: String(answer), useInputs: true })}>
        {answer === null ? 'Enter comparable figures' : 'Use result ' + number(answer)}</button>
    </details>}
  </>;
}

export function Research({ row, correct }) {
  const [limits, save] = useDoc('settings', 'research-review', { points: 0.5, relative: 5 });
  const [draft, edit] = useState(null);
  const values = draft ?? limits;
  return <details><summary>Financial evidence · {row.research.length} source rows</summary>
    <p>Review thresholds flag differences. Calculation inputs and revision links stay on this PC. A revision takes precedence for the same date after the usual source checks. Rankings keep the selected source and scoring settings. Check currency and scope where unknown.</p>
    <div className="mb-tools">{[['points', 'Tolerance in percentage points'], ['relative', 'Multiple tolerance %']].map(([k, label]) =>
      <label key={k}>{label} <input type="number" min="0" step="any" className="mb-short-input" value={values[k]} onChange={e => edit({ ...values, [k]: e.target.value })} /></label>)}
      <button type="button" onClick={() => { if (Object.values(values).every(v => v !== '' && Number(v) >= 0)) save({ points: +values.points, relative: +values.relative }); }}>Apply thresholds</button></div>
    {comparisons(row.research, limits).map(r => <section key={r.id} style={{ overflowWrap: 'anywhere' }}>
      <h4>{r.name} · {number(r.value)} {r.unit} · {r.status} · {r.strength}</h4>
      <p>{r.meaning} · effective figure {number(r.effective)}</p>
      <p>{r.period || 'Period unspecified'} · {r.currency || 'Currency unspecified'} · as of {r.day} · entered {r.made} · {r.method || 'Imported'} {r.revises && ' · revision of ' + r.revises} {r.captured && ' · logged ' + new Date(r.captured).toLocaleString()}
        {r.source && <> · <a href={r.source} target="_blank" rel="noreferrer">{new URL(r.source).hostname}</a></>} · {r.id}</p>
      {r.inputs && <p>{bases[r.field].map((name, i) => name + ' ' + r.inputs[i]).join(' · ')}</p>}
      {r.differences.map(d => <p key={d.id}>{d.label} vs {d.id} · absolute difference {number(d.delta)} · relative {number(d.pct)}%</p>)}
      <button type="button" onClick={() => correct(r)}>Add revised observation</button>
    </section>)}
  </details>;
}

export function Rationale({ row }) {
  const past = row.previous;
  return <details><summary>Why this score · {row.total} points</summary>
    <p>{row.reason} · {row.data}% coverage. {past ? 'Previous run ' + past.day + ' · ' + past.total + ' points · place ' + (past.place ?? 'unranked') : 'No earlier run for this company.'}</p>
    {Object.entries({ ...row.parts, web: row.web }).map(([name, points]) => {
      const before = name === 'web' ? past?.web : past?.parts?.[name];
      return <p key={name}><b>{name} · {points}</b>{before != null && ' · previously ' + before + ' · change ' + (points - before)}</p>;
    })}
    <p>Support · {row.good?.join(' · ') || 'No positive measure recorded'}</p>
    <p>Counterargument · {row.bad?.join(' · ') || 'No negative measure recorded'}</p>
    <p>Evidence gaps · {row.missing.join(' · ') || 'None'}</p>
    <p>Each measure is scaled between its low and high anchors and clipped to 0–100%. Missing measures use half credit and add no coverage. Round each component before summing.</p>
    {row.measures.map(m => <p key={m.name}>{m.name} · {number(m.value)} · anchors {m.bad} → {m.good} · weight {m.weight} · {m.share == null ? 'missing' : number(m.share * 100) + '%'}</p>)}
  </details>;
}
