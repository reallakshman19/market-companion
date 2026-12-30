import React, { useEffect, useState } from 'react';
import { useFundStore } from '../../shared/funds/fundStore.js';
import { sayWhen } from '../../shared/book/when.js';
import { readInboxRow, twinOf } from '../../shared/vault/inbox.js';
import { cashOf, CURRENCY_NAMES, findNamed, goldOf, needsOf, readEntry, shareOf, valueBook } from '../data/bookValue.js';
import { isClient } from '../data/googleKey.js';
import { shortFundName } from '../data/funds.js';
import { istDate } from '../refresh/nseClock.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { book, googleKey, useBook } from '../ui/book.js';
import { useMarketS } from '../ui/context.js';
import { formatClock, formatDay, formatNumber } from '../ui/format.js';
import { FundSearch } from '../ui/FundSearch.jsx';
import { Change, Choice, SourceLine } from '../ui/parts.jsx';
import { useWide } from '../ui/useWide.js';
import { Calculators } from './Calculators.jsx';

const rs = value => formatNumber(value, 0), many = value => formatNumber(value, value % 1 ? (value < 100 ? 3 : 2) : 0), dayText = day => String(day).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
const ACTS = { buy: 'Bought', sip: 'SIP', sell: 'Sold', hold: 'Held', dividend: 'Dividend', split: 'Split', bonus: 'Bonus', deposit: 'Money in', withdraw: 'Money out', charge: 'Charge' }, FORM_ACTS = ['buy', 'sell', 'hold', 'dividend'];
const FROM = { dot: 'Dots', chatgpt: 'ChatGPT', claude: 'Claude', phone: 'this phone', pc: 'your PC', hand: 'you, in the sheet', mail: 'a mail', file: 'a file' };

function PickFund({ value, onPick }) {
  const { savedCodes } = useFundStore().state, read = useMarketItems(savedCodes.map(code => 'fund:' + code)), [searching, setSearching] = useState(!savedCodes.length && !value.symbol);
  const name = code => { const fund = read('fund:' + code).value; return fund ? shortFundName(fund.name) : `Fund ${code}`; };
  if (searching) return <div className="ms-stack"><FundSearch onPick={(code, text) => { onPick(code, text); setSearching(false); }} />
    {savedCodes.length > 0 && <button type="button" onClick={() => setSearching(false)}>Choose from my funds</button>}</div>;
  return <div className="ms-line"><label>Fund <select required value={value.symbol} onChange={event => onPick(event.target.value, name(event.target.value))}>
    <option value="">Choose</option>{value.symbol && !savedCodes.includes(value.symbol) && <option value={value.symbol}>{value.name}</option>}
    {savedCodes.map(code => <option key={code} value={code}>{name(code)}</option>)}</select></label>
  <button type="button" onClick={() => setSearching(true)}>Search all funds</button></div>;
}

const KINDS = [['stock', 'Stock'], ['fund', 'Fund'], ['gold', 'Gold'], ['cash', 'Cash'], ['other', 'Other']];
/** One entry. `what` is fixed when it belongs to a holding that is there already. */
function Entry({ title, what = null, start = {}, onDone, onKeep, correcting = false }) {
  const { now } = useMarketS(), state = useBook(), today = istDate(now);
  const [form, setForm] = useState({ kind: 'stock', act: 'buy', symbol: '', name: '', karat: '22', currency: 'OMR', day: today, qty: '', price: '', charges: '', account: '', ...start }), [problem, setProblem] = useState('');
  const set = change => { setForm({ ...form, ...change }); setProblem(''); }, text = key => ({ value: form[key], onChange: event => set({ [key]: event.target.value }) }), number = { type: 'number', inputMode: 'decimal', min: '0', step: 'any' }, held = form.act === 'hold';
  const chosen = () => what ?? { stock: () => (form.symbol.trim() ? shareOf(form.symbol.trim().toUpperCase().replace(/^NSE:/, ''), state) : null), fund: () => (form.symbol ? { key: 'FUND|' + form.symbol, name: form.name, asset: 'fund' } : null), gold: () => goldOf(form.karat), cash: () => cashOf(form.currency), other: () => (form.name.trim() ? { key: 'OWN|' + form.name.trim().replace(/[|<>"\\]/g, ' ').slice(0, 60), name: form.name.trim().slice(0, 60), asset: 'other' } : null) }[form.kind]();
  const submit = event => { event.preventDefault(); const { trade, error } = readEntry({ ...form, qty: form.act === 'dividend' ? 1 : form.qty, what: chosen() }, today); if (error) { setProblem(error); return; } onKeep(trade); onDone(); };
  const units = what?.key.split('|')[0] ?? { stock: 'NSE_EQ', fund: 'FUND', gold: 'GOLD', cash: 'CASH' }[form.kind], pays = form.act === 'dividend';
  return <form className="ms-box ms-stack" onSubmit={submit}><h2>{title}</h2>
    {!what && <Choice label="Kind" value={form.kind} onChange={kind => set({ kind, symbol: '', name: '' })} options={KINDS} />}
    {!what && form.kind === 'fund' && <PickFund value={form} onPick={(symbol, name) => set({ symbol, name })} />}
    <div className="ms-form">
      {!what && form.kind === 'stock' && <label>NSE symbol <input required autoCapitalize="characters" placeholder="INFY" {...text('symbol')} /></label>}
      {!what && form.kind === 'other' && <label>What it is <input required placeholder="Flat in Pune" {...text('name')} /></label>}
      {!what && form.kind === 'gold' && <label>Purity <select {...text('karat')}><option value="24">24K</option><option value="22">22K</option><option value="18">18K</option><option value="silver">Silver</option></select></label>}
      {!what && form.kind === 'cash' && <label>Currency <select {...text('currency')}>{Object.entries(CURRENCY_NAMES).map(([code, name]) => <option key={code} value={code}>{code}, {name}</option>)}</select></label>}
      <label>What happened <select {...text('act')}>{FORM_ACTS.map(act => <option key={act} value={act}>{act === 'hold' ? 'Held already' : ACTS[act]}</option>)}</select></label>
      <label>{held ? 'Held as of' : 'Date'} <input type="date" required max={today} {...text('day')} /></label>
      {!pays && <label>{units === 'FUND' ? 'Units' : ['GOLD', 'SILVER'].includes(units) ? 'Grams' : units === 'CASH' ? 'Amount' : 'How many'} <input {...number} required {...text('qty')} /></label>}
      <label>{pays ? 'Received, Rs' : held ? 'Paid each, Rs' : 'Price each, Rs'} <input {...number} required={!held} placeholder={held ? 'if known' : undefined} {...text('price')} /></label>
      {!held && <label>Charges, Rs <input {...number} placeholder="if known" {...text('charges')} /></label>}
      <label>Broker <input placeholder="if you like" maxLength={40} {...text('account')} /></label>
    </div>{problem && <p role="alert" className="ms-warn">{problem}</p>}
    <div className="ms-line"><button type="submit">{correcting ? 'Apply correction' : 'Add'}</button><button type="button" onClick={onDone}>Cancel</button></div></form>;
}
function TypePrice({ row, today, onDone }) {
  const [price, setPrice] = useState('');
  return <form className="ms-line" onSubmit={event => { event.preventDefault(); if (Number(price) > 0) { book.worth(row.key, Number(price), Number(today.replaceAll('-', ''))); onDone(); } }}><label>Worth of one, Rs <input className="ms-amount" type="number" inputMode="decimal" min="0" step="any" required value={price} onChange={event => setPrice(event.target.value)} /></label>
    <button type="submit">Use this price</button><button type="button" onClick={onDone}>Cancel</button></form>;
}
const amount = row => `${many(row.qty)}${{ FUND: ' units', GOLD: ' g', SILVER: ' g' }[row.kind] ?? ''}`;
const pricedBy = (row, now) => (row.broken ? 'sold more than held' : row.value === null ? 'no price yet' : { gold: 'gold price now', silver: 'silver price now', interest: 'with interest', rate: `rate ${formatDay(row.when, now)}`, NAV: `NAV ${formatDay(row.when, now)}`, typed: `typed ${formatDay(row.when, now)}`, desk: `PC ${String(row.when).length > 10 && String(row.when).startsWith(istDate(now)) ? String(row.when).slice(11, 16) : formatDay(String(row.when).slice(0, 10), now)}` }[row.by] ?? '');

/** What opens under a holding: its entries, and what can be done with it. */
function Detail({ row, trades, onClose }) {
  const { now, go } = useMarketS(), [mode, setMode] = useState(null), mine = trades.filter(trade => trade.key === row.key), symbol = /_EQ$|^SYMBOL$/.test(row.kind) ? row.name : null;
  if (row.key === 'ACCOUNT') return <p className="ms-note">What is left of the money you put into your accounts, after buys and sales.</p>;
  return <div className="ms-stack"><ul className="ms-trades">{mine.map(trade => <li key={trade.uid}><span>{ACTS[trade.kind] ?? trade.kind} {trade.kind === 'dividend' ? rs(trade.price) : many(trade.qty)}{trade.kind !== 'dividend' && trade.price > 0 && !trade.terms && ` at ${formatNumber(trade.price, 2)}`}
      <small>{[trade.kind === 'hold' ? `as of ${formatDay(dayText(trade.day), now)}` : formatDay(dayText(trade.day), now), trade.bought && `bought ${sayWhen(trade.bought)}`, trade.account !== 'Main' && trade.account].filter(Boolean).join(', ')}</small></span>
      {FORM_ACTS.includes(trade.kind) && !trade.terms && <button type="button" className="ms-plain" onClick={() => setMode({ edit: trade })}>Correct</button>}
      <button type="button" className="ms-plain" onClick={() => { if (window.confirm(`Remove this entry of ${row.name} from ${formatDay(dayText(trade.day), now)}?`)) book.remove(trade.uid); }}>Remove</button></li>)}</ul>
    {mode?.edit ? <Entry title={'Correct ' + row.name} correcting what={mode.edit}
      start={{ act: mode.edit.kind, qty: mode.edit.qty, price: mode.edit.price ?? '', charges: mode.edit.charges ?? '',
        day: dayText(mode.edit.day), account: mode.edit.account, bought: mode.edit.bought }}
      onKeep={trade => book.change(mode.edit.uid, { ...trade, note: mode.edit.note })} onDone={() => setMode(null)} />
      : mode === 'trade' ? <Entry title={`New entry for ${row.name}`} what={{ key: row.key, name: mine.at(-1)?.name || row.name, asset: mine[0]?.asset ?? 'other' }} onKeep={book.add} onDone={() => setMode(null)} />
      : mode === 'price' ? <TypePrice row={row} today={istDate(now)} onDone={() => setMode(null)} />
        : <div className="ms-line">{row.kind !== 'DUE' && <button type="button" onClick={() => setMode('trade')}>Add an entry</button>}{(row.group === 'other' || symbol) && <button type="button" onClick={() => setMode('price')}>Type a price</button>}
          {symbol && <button type="button" onClick={() => go({ tab: 'stocks', sub: 'research', key: symbol })}>Open price card</button>}{row.kind === 'FUND' && <button type="button" onClick={() => go({ tab: 'funds', sub: 'find', key: row.key.slice(5) })}>Open fund</button>}<button type="button" onClick={onClose}>Close</button></div>}
  </div>;
}

/** Sync, and what it last did. The first press opens Google's window. */
function RankingSummary({ state }) {
  return <>
    {!!state.state.review?.length && <p className="ms-warn">Book review needed · {new Set(state.state.review.map(row => row.id)).size} disputed or invalid IDs. Compare the original receipts before posting.</p>}
    {!!state.ranking.length && <details className="ms-box"><summary>Last ranking from Desk · {state.ranking.length} names</summary>
      <p>Ranking sync · {state.rankingAt ? new Date(state.rankingAt).toLocaleString() : 'time unknown'}. Dates below are the closes used.</p>
      {state.ranking.map((row, index) => <details key={index}>
        <summary>{row.name} · {row.total} pts · {row.data}% coverage</summary>
        <p>{row.state} · {row.day || 'No dated close'}</p>
        <p>{row.for}</p><p>{row.against}</p><p style={{ overflowWrap: 'anywhere' }}>{row.why}</p>
      </details>)}
    </details>}
  </>;
}
function SyncBar({ state }) {
  const { now } = useMarketS(), [note, setNote] = useState(null), [sure, setSure] = useState(false), { linked, unsent, busy } = state, at = state.state.at;
  useEffect(() => { void googleKey.prepare(); }, [linked]);
  const press = () => { setNote(null); book.run({ press: true }).then(result => setNote(result ? { text: result.came ? `${result.came} new from your sheet` : 'Up to date' } : null), error => setNote({ bad: true, text: error.message })); };
  useEffect(() => {
    const retry = () => { if (linked && !book.get().busy) book.run().catch(error => setNote({ bad: true, text: error.message })); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [linked]);
  if (!linked) return <p className="ms-note">{unsent} local receipts. Your entries stay on this device. To share them with your PC, open the link that Market_Desk shows under Portfolio, Inbox.</p>;
  return <><div className="ms-line"><button type="button" disabled={busy} onClick={press}>{busy ? 'Syncing' : 'Sync'}</button><span className="ms-quiet">{at ? `Last sync ${istDate(at) === istDate(now) ? formatClock(at) : formatDay(istDate(at), now)}` : 'Not synced yet'}{unsent > 0 && `, ${unsent} waiting to go out`}</span></div>
    {state.state.receipt && <p>Last exchange · {state.state.receipt.came} received · {state.state.receipt.went} sent</p>}
    {!!state.state.review?.length && <p className="ms-warn">Disputed entries · {new Set(state.state.review.map(row => row.id)).size}. Review them on Desk under Portfolio, Inbox.</p>}
    {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'ms-warn' : 'ms-note'}>{note.text}{note.bad && '. Your entries are safe here.'}</p>}
    <details><summary>Google Sheet</summary><div className="ms-line">{state.state.sheet && <a href={`https://docs.google.com/spreadsheets/d/${state.state.sheet}/edit`} target="_blank" rel="noreferrer">Open the sheet</a>}{sure ? <button type="button" onClick={() => { book.unlink(); setSure(false); }}>Yes, stop using it</button> : <button type="button" onClick={() => setSure(true)}>Stop using it on this phone</button>}</div></details></>;
}

function Holdings({ itemKey }) {
  const { now, go } = useMarketS(), wide = useWide(), state = useBook(), { trades, abouts, sheet, waiting } = state, [open, setOpen] = useState(null), [group, setGroup] = useState(null), [adding, setAdding] = useState(false), today = istDate(now);
  // The link from the PC carries the public number of the owner's Google setup. It is taken once, and leaves the address.
  useEffect(() => { if (!isClient(itemKey)) return; if (!googleKey.client()) book.link(itemKey); go({ tab: 'portfolio' }, { replace: true }); }, [itemKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = needsOf(trades), read = useMarketItems(ids), all = valueBook({ trades, abouts, sheet, read: id => (ids.includes(id) ? read(id).value : null), today }), { total } = all, rows = group ? all.rows.filter(row => row.group === group) : all.rows;
  const chosen = rows.find(row => row.key === open), detail = chosen && <Detail key={chosen.key} row={chosen} trades={trades} onClose={() => setOpen(null)} />, name = row => (row.kind === 'FUND' ? shortFundName(row.name) : row.name), pick = row => setOpen(row.key === open ? null : row.key);
  return <div className="ms-stack">
    <SyncBar state={state} /><RankingSummary state={state} />{state.trouble && <p role="alert" className="ms-warn">{state.trouble}</p>}
    {all.rows.length + all.loans.length > 0 && <section className="ms-box ms-total"><div><h2>{total.owe > 0 ? 'Net worth, Rs' : 'Worth now, Rs'}</h2><p><strong className="ms-big">{rs(total.net)}</strong></p></div>
      <p>{total.owe > 0 && <>Own {rs(total.own)}<br />Owe {rs(total.owe)}<br /></>}{total.priced} of {total.all} holdings priced{total.gain !== null && <><br />Gain <Change value={total.gain} /></>}</p></section>}
    {all.groups.length > 1 && <section className="ms-box"><ul className="ms-rows ms-groups">{all.groups.map(item => <li key={item.id}><button type="button" aria-pressed={group === item.id} onClick={() => { setOpen(null); setGroup(group === item.id ? null : item.id); }}><span>{item.name}</span><strong className="ms-num">{rs(item.value)}</strong><small className="ms-num">{total.own > 0 ? `${formatNumber(item.value / total.own * 100, 0)}%` : ''}</small></button></li>)}</ul></section>}
    {waiting.length > 0 && <button type="button" onClick={() => go({ tab: 'portfolio', sub: 'inbox' })}>{waiting.length === 1 ? '1 row waits' : `${waiting.length} rows wait`} in the inbox</button>}
    {adding ? <Entry title="New entry" onKeep={book.add} onDone={() => setAdding(false)} /> : <div className="ms-line"><button type="button" onClick={() => setAdding(true)}>Add an entry</button></div>}
    {!all.rows.length && !all.loans.length && !adding && <p className="ms-quiet">Nothing here yet. Add a stock, fund, gold or cash to see its value today.</p>}
    {rows.length > 0 && <section className="ms-box">
      {wide ? <table className="ms-table ms-pickable"><thead><tr><th>Holding</th><th className="ms-num">Quantity</th><th className="ms-num">Paid, Rs</th><th className="ms-num">Now, Rs</th><th className="ms-num">Gain</th><th className="ms-num">Priced by</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key} aria-selected={row.key === open}><td><button type="button" onClick={() => pick(row)}>{name(row)}</button></td><td className="ms-num">{amount(row)}</td><td className="ms-num">{formatNumber(row.paid, 0)}</td>
          <td className="ms-num"><strong>{rs(row.value)}</strong></td><td className="ms-num"><Change value={row.gain} /></td><td className="ms-num">{pricedBy(row, now)}</td></tr>)}</tbody></table>
        : <ul className="ms-rows ms-fundrows">{rows.map(row => <li key={row.key}><button type="button" aria-expanded={row.key === open} onClick={() => pick(row)}>
          <span>{name(row)}</span><strong className="ms-num">{rs(row.value)}</strong><small>{[amount(row), pricedBy(row, now)].filter(Boolean).join(', ')}</small><span className="ms-num"><Change value={row.gain} /></span></button>{row.key === open && detail}</li>)}</ul>}</section>}
    {all.loans.length > 0 && !group && <section className="ms-box"><h2>What I owe</h2><ul className="ms-trades">{all.loans.map(item => <li key={item.key}><span>{item.name}</span><strong className="ms-num">{rs(item.owed)}</strong></li>)}</ul></section>}
    {wide && chosen && <section className="ms-box"><h2>{name(chosen)}</h2>{detail}</section>}
    {all.problems.map(item => <p key={item.id + item.text} className="ms-note ms-warn">{item.text}</p>)}
    <SourceLine states={ids.map(id => read(id))}>{all.latest ? `Share prices are from your PC, ${all.latest.startsWith(today) ? all.latest.slice(11) : formatDay(all.latest.slice(0, 10), now)}.` : 'Share prices come from your PC. You can also type one.'} World gold price, no duty or GST.</SourceLine>
  </div>;
}

function InboxRow({ row }) {
  const { now } = useMarketS(), state = useBook(), [changing, setChanging] = useState(false), today = istDate(now), said = readInboxRow(row), what = said.money ? cashOf('INR') : findNamed(said, state), who = FROM[String(row.by).toLowerCase()] ?? row.by;
  const { trade, error } = what && !said.bad ? readEntry({ act: said.act, what, qty: said.qty, price: said.price, charges: said.charges, day: said.day, account: row.account }, today) : {}, twin = trade && twinOf(state.trades, trade);
  if (changing) return <li><Entry title={`Change ${row.name || 'the row'}`} what={what} start={{ act: FORM_ACTS.includes(said.act) ? said.act : 'buy', kind: /fund|mf/i.test(row.kind) ? 'fund' : 'stock', name: String(row.name ?? ''), qty: String(said.qty ?? ''), price: String(said.price ?? ''), charges: String(said.charges ?? ''), account: String(row.account ?? ''), ...(/^\d{4}-\d\d-\d\d$/.test(said.day) ? { day: said.day } : { day: '' }) }} onKeep={entry => book.take(row.id, row.proof, entry)} onDone={() => setChanging(false)} /></li>;
  return <li className="ms-stack"><span><strong>{ACTS[said.act] ?? row.act} {row.name}</strong> {typeof said.qty === 'number' && !said.money ? many(said.qty) : ''}{said.price > 0 && ` at ${formatNumber(said.price, 2)}`}<small>{[said.day ? (/^\d{4}-\d\d-\d\d$/.test(said.day) ? formatDay(said.day, now) : said.day) : 'no date', row.account, who && `from ${who}`, row.proof].filter(Boolean).join(', ')}</small></span>
    {(said.bad || !what || error || twin) && <p className={twin ? 'ms-quiet' : 'ms-warn'}>{twin ? 'Already in your book' : said.bad ? `This row ${said.bad}` : !what ? 'Press Change to say which one it is, or do it on your PC' : error}</p>}
    <div className="ms-line">{twin ? <button type="button" onClick={() => book.leave(row)}>OK</button> : <button type="button" disabled={!trade} onClick={() => book.take(row.id, row.proof, trade)}>Add</button>}<button type="button" onClick={() => setChanging(true)}>Change</button>{!twin && <button type="button" onClick={() => book.leave(row)}>Leave out</button>}</div></li>;
}
function Inbox() {
  const state = useBook();
  return <div className="ms-stack"><SyncBar state={state} /><RankingSummary state={state} />{state.waiting.length ? <section className="ms-box"><ul className="ms-trades ms-inbox">{state.waiting.map(row => <InboxRow key={row.id} row={row} />)}</ul></section> : <p className="ms-quiet">Nothing is waiting. New trades from an assistant or a mail come here first.</p>}</div>;
}
export default function Portfolio({ sub, itemKey }) { return sub === 'calculators' ? <Calculators itemKey={itemKey} /> : sub === 'inbox' ? <Inbox /> : <Holdings itemKey={itemKey} />; }
