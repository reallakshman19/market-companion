import { Actions, Definitions } from './Actions.jsx';
import { saveRows, plainColumns } from '../exportRows.js';
import React, { useState } from 'react';
import { useMarketB } from '../context.js';
import { useData, useDoc, saveDoc } from '../client.js';
import { Loaded } from '../ui/Parts.jsx';
import { reviewBasis } from '../../../shared/rank/basis.js';

export function Grid({ headings, rows }) {
  if (!rows.length) return <p>No matching records in this period.</p>;
  return <div className="study-scroll"><table><thead><tr>{headings.map(h => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => <td key={j}>{cell ?? '—'}</td>)}</tr>)}</tbody>
  </table></div>;
}

const n = v => Number.isFinite(v) ? v.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : '—';
const money = v => Number.isFinite(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';

export function BasisCheck({ row, input, set }) {
  const [limits, save] = useDoc('settings', 'research-review', { relative: 5, points: 0.5 });
  const [draft, edit] = useState(null);
  const tolerance = draft ?? limits.relative;
  const check = reviewBasis(row, input, tolerance);
  return <details><summary>Reconcile quote and earnings basis</summary>
    <p>Copy the dated quote separately from the reporting period. Enter consolidated per-share figures in rupees. Use Save basis to keep the fields with this company.</p>
    <div className="mb-tools">
      {[['quoteDate', 'Quote date', 'date'], ['quote', 'Displayed quote'], ['epsAlt', 'Provider EPS'], ['bookAlt', 'Provider book value'], ['quoteLink', 'Quote source', 'url'], ['basisLink', 'Provider statement link', 'url']].map(([k, label, type]) =>
        <label key={k}>{label} <input value={input[k] ?? ''} type={type || 'number'} step={type ? undefined : 'any'} onChange={set(k)} /></label>)}
    </div>
    <p>{check.warning} · local close ₹{n(check.close)}. {check.results.some(r => r.mismatch) && 'Quote and report dates differ. Check both dates before comparing.'}</p>
    <div className="mb-tools"><label>Review beyond % <input type="number" min="0" step="any" value={tolerance ?? ''} onChange={e => edit(e.target.value)} /></label>
      <button type="button" onClick={() => { if (tolerance !== '' && +tolerance >= 0) save({ ...limits, relative: +tolerance }); }}>Save review tolerance</button></div>
    <Grid headings={['Ratio', 'Period label', 'Reported', 'Statement basis', 'Gap %', 'Provider basis', 'Gap %', 'Review']} rows={check.results.map(r =>
      [r.field === 'pe' ? 'P/E' : 'P/B', r.label, n(r.reported), n(r.own), n(r.gap), n(r.provider), n(r.providerGap), r.verdict])} />
    <p>Provider basis uses the second denominator with the same quote. Agreement checks the arithmetic only. No values are substituted in the ranking.</p>
    <h4>Three-year profit cross-check</h4>
    <div className="mb-tools">{[['startProfit', 'Starting annual profit'], ['endProfit', 'Annual profit three years later'], ['displayGrowth', 'Published growth %'], ['periodNote', 'Periods, units and adjustments']].map(([key, label]) =>
      <label key={key}>{label} <input type={key === 'periodNote' ? 'text' : 'number'} step="any" value={input[key] ?? ''} onChange={set(key)} /></label>)}</div>
    <p>Fiscal CAGR {n(check.profit)}% · difference {n(check.growthGap)} percentage points. Use equal annual windows and the same profit definition.</p>
    <Definitions input={input} set={set} />
  </details>;
}

export function CashAudit({ account }) {
  const state = useData('/research/statement?account=' + encodeURIComponent(account || ''), { on: 'trades' });
  return <Loaded state={state} what="account statement">{d => <>
    <Actions events={d.actions} />
    <p>Amounts in rupees. Transaction fees include charges deducted from dividends. Net dividends already include that deduction. Balance checks use unrounded amounts.</p>
    <Grid headings={['Account', 'Transaction fees', 'Separate fees', 'Net dividends', 'Rebuilt cash', 'Ledger gap', 'Coverage']} rows={d.rows.map(a =>
      [a.name, money(a.fees), money(a.charges), money(a.income), money(a.balance), money(a.delta),
        [!a.funded && 'No funding', a.unknown > 0 && a.unknown + ' unspecified charges', Math.abs(a.delta) >= 0.005 && 'Check balance'].filter(Boolean).join(' · ') || 'Reconciled'])} />
    {d.warnings.map(w => <p key={w.id} className="ms-warn">{w.text}</p>)}
    <Grid headings={['Account', 'Date', 'Entry', 'Name', 'Signed gross', 'Fee', 'Net', 'Balance']} rows={d.rows.flatMap(a => a.lines.map(l =>
      [a.name, l.date, l.kind, l.name, money(l.gross), money(l.fee), money(l.net), money(l.balance)]))} />
  </>}</Loaded>;
}

export function Movers({ list, day }) {
  const [days, set] = useState('');
  const valid = Number.isInteger(+days) && +days >= 2 && +days <= 60;
  const state = useData(valid ? '/research/movements?list=' + encodeURIComponent(list) + '&day=' + day + '&days=' + Number(days) : null, { on: 'list ranking trades' });
  return <details><summary>Movement history</summary>
    <label>Sessions to compare <input type="number" min="2" max="60" value={days} onChange={e => set(e.target.value)} /></label>
    <p>Choose 2–60 sessions. Ranks use each day’s signed price change on the present list. Positive steps mean a higher place. Missing pairs remain blank. This replay creates no decision records.</p>
    {valid && <Loaded state={state} what="movement history">{d =>
      <><button type="button" onClick={() => saveRows('price-replay', 'csv',
        plainColumns(['List', 'Symbol', 'Key', 'Close date', 'Move %', 'Place', 'Rank change']),
        d.rows.flatMap(r => r.moves.map(m => [list, r.symbol, r.key, m.date, m.move, m.place, m.change])))}>
        Export price replay</button>
      <Grid headings={['Symbol', ...d.dates]} rows={d.rows.map(r => [r.symbol, ...r.moves.map(m => !m.place ? '—' :
        '#' + m.place + (m.change == null ? '' : ' (' + (m.change > 0 ? '+' : '') + m.change + ')'))])} /></>}</Loaded>}
  </details>;
}

export function CompareRuns({ runs }) {
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const closes = [...new Map([...runs].sort((a, b) => a.sequence - b.sequence).map(r => [r.day, r])).values()].sort((a, b) => a.day.localeCompare(b.day));
  const earlier = runs.find(r => r.run === from), later = runs.find(r => r.run === to);
  const valid = earlier && later && earlier.sequence < later.sequence;
  const state = useData(valid ? '/research/changes?before=' + encodeURIComponent(from) + '&after=' + encodeURIComponent(to) : null);
  const pick = (name, value, set) => <label>{name} <select value={value} onChange={e => set(e.target.value)}><option value="">Choose version</option>
    {runs.map(r => <option key={r.run} value={r.run}>{r.sequence} · {r.day}</option>)}</select></label>;
  if (runs.length < 2) return <p>Two saved versions are needed to display changes.</p>;
  return <><p>{closes.length} distinct closes · latest captured version per close</p>
    <div className="mb-tools">{closes.slice(1).map((r, i) => <button type="button" key={r.run}
      onClick={() => { setFrom(closes[i].run); setTo(r.run); }}>{closes[i].day} → {r.day}</button>)}</div>
    <div className="mb-tools">{pick('Earlier ranking', from, setFrom)}{pick('Later ranking', to, setTo)}</div>
    {earlier && later && !valid && <p>Choose the earlier version first.</p>}
    {valid && <Loaded state={state} what="ranking changes">{d => <>
      <p>{d.before === d.after ? 'Same close, different captures' : d.before + ' → ' + d.after} · {d.changes.length} changes · {d.transitions} rank moves among ranked names · {d.added} new coverage · {d.removed} dropped · {d.eligibility} eligibility changes</p>
      <Grid headings={['Symbol', 'From', 'To', 'Points change', 'Reason']} rows={d.changes.map(r => [r.symbol, r.from, r.to, n(r.delta), r.reason])} />
    </>}</Loaded>}</>;
}

export function StoryCheck({ stories }) {
  const { now } = useMarketB();
  const [saved, , ready] = useDoc('settings', 'headline-reviews', {});
  const [note, say] = useState('');
  const [only, toggle] = useState(false);
  const mark = async (id, state) => {
    const ratings = { ...saved.ratings, [id]: { state, at: now } };
    if (!state) delete ratings[id];
    try { await saveDoc('settings', 'headline-reviews', { ratings }); say('Saved local review'); }
    catch (e) { say(e.message); }
  };
  const visible = stories.filter(s => !only || saved.ratings?.[s.id]?.state === 'Inaccessible');
  return <>
    <p>These are your local link checks. A headline stays in the source archive even if the page is unavailable.</p>
    <label><input type="checkbox" checked={only} onChange={e => toggle(e.target.checked)} /> Only inaccessible links</label>
    <p role="status">{note}</p>
    <Grid headings={['Date', 'Publisher', 'Headline', 'Manual check', 'Checked']} rows={visible.map(s => {
      const item = saved.ratings?.[s.id];
      return [s.day, s.site, <a key="url" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>,
        <select key="rating" disabled={!ready} aria-label={'Check ' + s.title} value={item?.state ?? ''} onChange={e => mark(s.id, e.target.value)}>
          <option value="">Unchecked</option><option>Opened</option><option>Inaccessible</option><option>Unrelated</option>
        </select>, item && new Date(item.at).toLocaleDateString()];
    })} />
  </>;
}
