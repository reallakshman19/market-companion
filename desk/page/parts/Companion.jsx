import React, { useState } from 'react';
import { useData } from '../client.js';
import { useMarketB } from '../context.js';
import { Box } from '../ui/Box.jsx';
import { Facts, Loaded } from '../ui/Parts.jsx';
import './companion.css';

const n = x => Number.isFinite(x) ? x.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—';
const money = x => Number.isFinite(x) ? '₹' + n(x) : '—';
const percent = x => Number.isFinite(x) ? n(x) + '%' : '—';
const keyOf = row => row.id ?? row.symbol ?? row.name;
function Breakdown({ title, rows, children }) {
  return <details><summary>{title} · {rows.length}</summary>
    <div className="mb-short">{rows.length ? rows.map((r, i) => <div className="comp-line" key={keyOf(r) + ':' + i}>{children(r)}</div>) : <p>No observations in this view.</p>}</div>
  </details>;
}
function Band({ name, value, total }) {
  const weight = total > 0 ? value * 100 / total : null;
  return <><strong>{name}</strong><span>{money(value)} · {percent(weight)}</span>
    {weight !== null && <meter min="0" max="100" value={Math.max(0, Math.min(weight, 100))} aria-label={name} />}</>;
}

export function Daily() {
  const { go } = useMarketB();
  const [date, select] = useState('');
  const state = useData('/companion/day?date=' + date, { on: 'ranking trades' });
  return <Box title="Daily briefing" className="companion"><Loaded state={state} what="daily briefing">{d => <>
    <div className="mb-tools">
      <label>Session <select value={date} onChange={event => select(event.target.value)}>
        <option value="">Latest completed · {d.latest}</option>
        {d.days.map(day => <option key={day}>{day}</option>)}
      </select></label>
      <button type="button" onClick={() => go({ tab: 'invest', sub: 'ranking' })}>Inspect ranking</button>
      <button type="button" onClick={() => go({ tab: 'portfolio', sub: 'holdings' })}>Open portfolio</button>
    </div>
    <p>{d.last} → {d.day} · {d.universe} tracked shares · {d.captured ? 'Ranking captured ' + new Date(d.captured).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'No ranking saved. Coverage uses local shares with either close, plus current holdings.'}</p>
    <Facts items={[['NIFTY 50', percent(d.index)], ['Advanced', d.totals.up], ['Declined', d.totals.down], ['Flat', d.totals.flat], ['Missing prices', d.totals.missing],
      ['Share impact', d.impact.length ? money(d.impact.reduce((a, b) => a + b.change, 0)) : '—']]} />
    <p className="ms-source">Close to close on current quantities · {d.impact.length} of {d.held} held shares priced. Trades and cash flows are excluded. Sector changes are equal-weight averages.</p>
    <div className="comp-columns"><div>
      <Breakdown title="Sector movements" rows={d.sectors}>{s => <><b>{s.name} · {s.count}</b><span>{percent(s.mean)}</span></>}</Breakdown>
      <Breakdown title="Holding contributors" rows={d.impact}>{h => <><b>{h.symbol} · {n(h.qty)} units</b><span>{n(h.was)} → {n(h.close)} · {money(h.change)}</span></>}</Breakdown>
      <Breakdown title={'Ranking changes' + (d.previous === d.day ? ' since prior run' : d.previous ? ' from ' + d.previous : ' · no earlier session')} rows={d.changes}>
        {r => <><b>{r.symbol} · {r.reason}</b><span>{r.from ?? '—'} → {r.to ?? '—'} · {n(r.delta)} pts</span></>}</Breakdown>
    </div><div>
      <Breakdown title="Holdings to review" rows={d.attention}>{r => <><b>{r.symbol}</b><span>{r.reason}</span></>}</Breakdown>
      <Breakdown title="Company updates in this run" rows={d.developments}>
        {r => <><b>{r.symbol} {r.at && new Date(r.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</b>{/^https?:\/\//i.test(r.url) ? <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a> : <span>{r.title}</span>}</>}</Breakdown>
      <details><summary>Missing price pairs · {d.gaps.length}</summary><p className="mb-short">{d.gaps.join(', ') || 'None among tracked shares.'}</p></details>
    </div></div>
  </>}</Loaded></Box>;
}

export function Workbench({ account, totals }) {
  const state = useData('/companion/positions?account=' + encodeURIComponent(account || ''), { on: 'trades ranking' });
  return <Box title="Portfolio workbench" className="companion"><Loaded state={state} what="positions">{p => <>
    <Facts items={[['Cash in funded accounts', money(p.cash)], ['Realized', money(totals.realized)], ['Open gain', money(totals.gain)],
      ['Open return', percent(p.openReturn)], ['Dividends', money(totals.dividends)], ['Accrued interest gain', money(p.interest)],
      ['XIRR', totals.xirr == null ? '—' : percent(100 * totals.xirr)]]} />
    <p className="ms-source">Open return uses priced positions with known cost. Interest gain is included in open gain. Cash requires recorded funding. XIRR uses dated cash flows. See Returns for benchmark performance.</p>
    {p.gaps.map(g => <p key={g.id} className="ms-warn">{g.text}</p>)}
    <div className="comp-columns"><div>
      <Breakdown title="Sector exposure" rows={p.sectors}>{r => <Band {...r} total={totals.value} />}</Breakdown>
      <Breakdown title="Concentration and unit cost" rows={p.holdings}>{r => <><Band {...r} total={totals.value} /><small>{n(r.qty)} units · average {money(r.average)}</small></>}</Breakdown>
      <Breakdown title="Cash by account" rows={p.accounts}>{r => <><b>{r.name}</b><span>{money(r.cash)}</span></>}</Breakdown>
    </div><div>
      <Breakdown title="FIFO sales" rows={p.sales}>{r => <><b>{r.name} · {r.account} · {r.day}</b><span>Net {money(r.net)} · cost {money(r.cost)} · gain {money(r.gain)}</span>
        {r.parts.map((lot, i) => <small key={i}>Bought {lot.bought || 'date unknown'} · {n(lot.qty)} units · {money(lot.cost)}</small>)}</>}</Breakdown>
      <Breakdown title="Open lots" rows={p.lots}>{r => <><b>{r.name} · {r.account}</b><span>{r.day || '—'} · {n(r.qty)} units · {money(r.cost)} {!r.exact && ' · incomplete basis'}</span></>}</Breakdown>
      <Breakdown title="Transaction timeline" rows={p.timeline}>{r => <><b>{r.day} · {r.kind} · {r.account}</b><span>{r.name} · {n(r.qty)} × {money(r.price)}</span></>}</Breakdown>
    </div></div>
  </>}</Loaded></Box>;
}
