import { Checkpoints } from './Checkpoints.jsx';
import { Grid, StoryCheck, BasisCheck, CashAudit, CompareRuns, Movers } from './Continuity.jsx';
import React, { useState } from 'react';
import { useData, useDocs, useDoc, saveDoc } from '../client.js';
import { Loaded } from '../ui/Parts.jsx';
import { AddToList } from './AddToList.jsx';
import { calculate } from '../../../shared/rank/financial.js';
import './insights.css';

const num = x => Number.isFinite(x) ? x.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : '—';
const labels = { sales3y: 'Sales CAGR', profit3y: 'Profit CAGR', roe: 'ROE', roa: 'ROA', roce: 'ROCE', cashToProfit: 'Cash / profit', liabilityRatio: 'Liabilities / assets', pe: 'P/E', pb: 'P/B' };
const enc = encodeURIComponent;

function Panel({ title, children }) {
  const [open, set] = useState(false);
  return <details className="study" onToggle={e => { if (e.target === e.currentTarget) set(e.currentTarget.open); }}>
    <summary>{title}</summary>{open && children}</details>;
}

function Value({ row }) {
  const key = 'basis-' + row.id.replace(/[^\w-]/g, '-');
  const [saved, , ready] = useDoc('settings', key, {});
  const [draft, edit] = useState(null), [notice, say] = useState('');
  const v = draft ?? saved;
  const values = [['pe', 'eps', 'Trailing EPS'], ['pb', 'book', 'Book value per share']];
  const set = name => e => { edit({ ...v, [name]: e.target.value }); say('Unsaved changes'); };
  return <section><h4>{row.symbol} · {row.day || 'Missing close'} · ₹{num(row.close)}</h4>
    <p>Use consolidated rupee figures per share on the same split basis. Use the same earnings or book figure at both closing dates only if it was public by then. Saving leaves ranking inputs unchanged.</p>
    <div className="mb-tools">
      {values.map(([, field, name]) => <label key={field}>{name} <input type="number" step="any" value={v[field] ?? ''} onChange={set(field)} /></label>)}
      <label>Statement date <input type="date" value={v.date ?? ''} onChange={set('date')} /></label>
      <label>Statement URL <input type="url" value={v.url ?? ''} onChange={set('url')} /></label>
      <button type="button" onClick={() => saveDoc('settings', key, Object.fromEntries(Object.entries(v).filter(([k]) => !['id', 'savedAt'].includes(k)))).then(() => { say('Saved on this PC'); edit(null); }, e => say(e.message))}>Save basis</button>
    </div>
    <p role="status">{notice || (ready && saved.date ? 'Saved on this PC' : '')} {(!v.date || !/^https?:\/\//i.test(v.url)) && 'Check missing date or citation.'} {v.date > row.day && 'Statement date follows the close.'}</p>
    <Grid headings={['Multiple', 'Latest', 'Reported', 'Report date', 'Close then', 'At that close', 'Gap then', 'Comparison']} rows={values.map(([field, name]) => {
      const ref = row.metrics[field], result = row.close > 0 ? calculate(field, [row.close, Number(v[name])]) : null;
      const comparable = ref?.quote > 0 && v.date && v.date <= ref.day;
      const sameDay = comparable ? calculate(field, [ref.quote, Number(v[name])]) : null;
      return [labels[field], num(result), num(ref?.value), ref?.day, num(ref?.quote), num(sameDay), num(sameDay != null ? sameDay - ref.value : null),
        result == null ? 'Need positive inputs' : !ref ? 'No reference' : !comparable ? 'Check dates' : 'Verify earnings and book basis'];
    })} />
    <BasisCheck row={row} input={v} set={set} />
  </section>;
}

function Peers() {
  const state = useData('/research/peers', { on: 'ranking' });
  const [symbol, choose] = useState(''), [group, select] = useState(''), [field, change] = useState('profit3y');
  return <Loaded state={state} what="peer figures">{all => {
    if (!all.length) return <p>Count the ranking after adding sourced figures.</p>;
    const rows = all.filter(r => !group || r.group === group).sort((a, b) => a.symbol.localeCompare(b.symbol));
    const row = rows.find(r => r.symbol === symbol) ?? rows[0];
    return <>
      <div className="mb-tools"><label>Peer group <select value={group} onChange={e => select(e.target.value)}><option value="">All groups</option>
        {[...new Set(all.map(r => r.group).filter(Boolean))].sort().map(g => <option key={g}>{g}</option>)}</select></label>
        <label>Compare measure <select value={field} onChange={e => change(e.target.value)}>{Object.entries(labels).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
        <AddToList keys={rows.map(r => r.id)} label="Follow visible companies" />
      </div>
      <p>{rows.length} companies · medians exclude the selected issuer in each row. Only selected sourced figures with matching sector, lender class, period, date and unit enter the comparison.</p>
      <Grid headings={['Company', 'Group', 'Value', 'Peer median', 'Peers', 'Gap', 'Period', 'As of']} rows={rows.map(r => {
        const m = r.metrics[field];
        return [<button key="pick" type="button" onClick={() => choose(r.symbol)}>{r.symbol}</button>, r.group, m && num(m.value) + ' ' + m.unit, num(m?.median), m?.n, num(m?.delta), m?.period,
          m && <a key="src" href={m.link} target="_blank" rel="noreferrer">{m.day}</a>];
      })} />
      {row && <Value key={row.id} row={row} />}
    </>;
  }}</Loaded>;
}
export function PeerView() {
  return <Panel title="Peer comparison and valuation"><Peers /></Panel>;
}

function Watch() {
  const lists = useDocs('list');
  const [id, setId] = useState(''), [day, setDay] = useState(''), [threshold, setThreshold] = useState('');
  const list = lists.find(l => l.id === id) ?? lists[0];
  const state = useData(list && '/research/watch?list=' + enc(list.id) + '&day=' + day + '&threshold=' + enc(threshold), { on: 'list trades ranking' });
  if (!list) return <p>Create a list from Invest → Ranking → Peer comparison or add a share to a list.</p>;
  return <Loaded state={state} what="watchlist">{d => <>
    <div className="mb-tools"><label>Saved watchlist <select value={list.id} onChange={e => setId(e.target.value)}>{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <label>Watch date <select value={day} onChange={e => setDay(e.target.value)}><option value="">Latest completed</option>{d.sessions.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Flag absolute move % <input type="number" min="0" step="any" value={threshold} onChange={e => setThreshold(e.target.value)} /></label></div>
    <p>{d.before} → {d.day} · {d.rows.length} tracked · {d.rows.filter(r => r.flagged).length} flagged · {d.rows.filter(r => r.move == null).length} gaps. Rank follows signed daily change. Flags use absolute change. Blank or zero turns flags off.</p>
    <Movers list={list.id} day={day} />
    <Grid headings={['Symbol', 'Move rank', 'Close date', 'Close', 'Previous', 'Move %', 'Status']} rows={d.rows.map(r => [r.symbol, r.place, r.asOf, num(r.close), num(r.prior), num(r.move), r.flagged ? 'Review move' : r.status])} />
  </>}</Loaded>;
}
function Diary() {
  const [start, set] = useState(''), [symbol, choose] = useState('');
  const state = useData('/research/journal?start=' + start + '&symbol=' + enc(symbol), { on: 'ranking news' });
  return <><div className="mb-tools"><label>Observation start <input type="date" value={start} onChange={e => set(e.target.value)} /></label>
    <label>Headline symbol <input value={symbol} onChange={e => choose(e.target.value.toUpperCase().trim())} /></label></div>
    <Loaded state={state} what="research journal">{d => <>
      <p>{d.start} → {d.end} · {d.sessions} distinct closing {d.sessions === 1 ? 'date' : 'dates'}. Local records only. A fact date does not prove that the scheduled sheet observation ran.</p>
      {start && d.start !== start && <p className="ms-warn">This start is unavailable. Showing the latest 14 days.</p>}
      <Grid headings={['Day', 'Market', 'Local activity', 'Jobs', 'Failures', 'Ranking runs', 'Close', 'Facts', 'Usable', 'Issuers']} rows={d.days.map(r =>
        [r.day, r.future ? '—' : r.session ? 'Session' : 'Closed', r.future ? 'Upcoming' : r.runs || r.attempts ? 'Recorded' : 'No run', r.attempts, r.failures, r.runs, r.close, r.facts, r.usable, r.companies])} />
      <Checkpoints days={d.days} runs={d.runs} />
      <h4>Ranking history by capture date</h4>
      <Grid headings={['Version', 'Captured', 'Close', 'Eligible', 'Universe', 'Top group']} rows={d.runs.map(r => [r.sequence, r.known, r.day, r.ranked, r.total, r.top])} />
      <h4>Closing session checks</h4>
      <p>{d.days.filter(r => r.runs || r.attempts).length} of 14 days with local activity · {d.days.filter(r => r.future).length} upcoming · {d.moves} incumbent moves across {d.comparisons.filter(c => !c.warning).length} verified pairs. Unobserved sessions are skipped.</p>
      {d.comparisons.length > 0 && <Grid headings={['Earlier', 'Later', 'Moves', 'New', 'Dropped', 'Eligibility', 'Check']}
        rows={d.comparisons.map(c => [c.before, c.after, c.transitions, c.added, c.removed, c.eligibility, c.warning || 'Compared'])} />}
      <CompareRuns runs={d.runs} />
      {symbol && <StoryCheck stories={d.stories} />}
    </>}</Loaded></>;
}
export function DailyReview() {
  return <><Panel title="Watchlist changes"><Watch /></Panel><Panel title="14-day research journal"><Diary /></Panel></>;
}
function Risk({ account }) {
  const [days, set] = useState(''), query = Number(days);
  const state = useData(Number.isInteger(query) && query > 0 && query <= 36500 ? '/research/risk?days=' + days + '&account=' + enc(account || '') : null, { on: 'trades ranking' });
  return <><label>Calendar days back <input type="number" min="1" max="36500" value={days} onChange={e => set(e.target.value)} /></label>
    {!state.data && !state.error && !state.busy ? <p>Enter 1 to 36,500 days to inspect closing-price risk.</p> :
      <Loaded state={state} what="portfolio risk">{d => <>
        <p>{d.since} → {d.day} · worst peak-to-trough move from available closes. Stress applies that drop once to today’s quantity at the last completed close. Blanks mean insufficient or stale data. Excludes dividends and costs.</p>
        <Grid headings={['Share', 'Bars', 'First', 'Last', 'Worst %', 'From peak %', 'Stress ₹']} rows={d.shares.map(r => [r.name, r.count, r.start, r.end, num(r.worst), num(r.fromPeak), num(r.stress)])} />
        <p>Account XIRR uses transfers and closing shares plus cash on {d.day}, ACT/365.25. Separate fees exclude charges already included in trade amounts. Annualized short periods can exaggerate moves.</p>
        <Grid headings={['Account', 'Transfers', 'Net funding ₹', 'Cash ₹', 'Separate fees ₹', 'Dividends ₹', 'End value ₹', 'XIRR %', 'Coverage']} rows={d.funding.map(r => [r.account, r.flows, num(r.net), num(r.cash), num(r.fees), num(r.income), num(r.terminal), num(r.rate), r.why || 'Funded'])} />
      </>}</Loaded>}</>;
}
export function RiskView({ account }) {
  return <><Panel title="Drawdown and funding"><Risk account={account} /></Panel><Panel title="Cash and fee reconciliation"><CashAudit account={account} /></Panel></>;
}
