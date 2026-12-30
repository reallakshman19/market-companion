import { Reconciliation } from './Reconciliation.jsx';
import React, { useState } from 'react';
import { call, reload, reloadAll, send, useData } from '../client.js';
import { useMarketB } from '../context.js';
import { formatNumber, formatWhen } from '../format.js';
import { WEB_SITE } from '../../../shared/config/publicStore.js';
import { sayWhen } from '../../../shared/book/when.js';
import { Box } from '../ui/Box.jsx';
import { Facts, Loaded, Problem } from '../ui/Parts.jsx';
import { Search } from '../ui/Search.jsx';
import { WaysIn } from './WaysIn.jsx';

const ON = { on: 'vault trades', every: 60_000 }, ACTS = { buy: 'Buy', sell: 'Sell', sip: 'SIP', dividend: 'Dividend', hold: 'Held', deposit: 'Money in', withdraw: 'Money out', charge: 'Charge', bonus: 'Bonus', split: 'Split' };
const BY = { dot: 'Dots', chatgpt: 'ChatGPT', claude: 'Claude', phone: 'your phone', pc: 'this PC', mail: 'a mail', zerodha: 'Zerodha', file: 'a file', hand: 'you, in the sheet' };
const FIELDS = [['act', 'Action'], ['name', 'Name'], ['qty', 'Quantity'], ['price', 'Price, Rs'], ['day', 'Date'], ['account', 'Broker'], ['charges', 'Charges, Rs']];
const number = value => (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? String(value ?? '') : formatNumber(Number(value), Number.isInteger(Number(value)) ? 0 : 2));

function Row({ row, change, onChange, act, busy }) {
  const [open, setOpen] = useState(false), [typed, setTyped] = useState({}), seen = row, who = BY[String(row.by).toLowerCase()] ?? row.by;
  const check = patch => { const next = { ...change, ...patch }; return call('POST', '/inbox/check', { id: row.id, change: next }).then(result => onChange(next, result)); };
  return <li className="mb-inbox-row"><p><strong>{ACTS[seen.act] ?? seen.act} {seen.shows ?? seen.name}</strong> {number(seen.qty)}{seen.price !== '' && seen.price !== undefined && ` at Rs ${number(seen.price)}`}</p>
    <p className="ms-source">{[seen.day ? sayWhen(String(seen.day).slice(0, 10)) || seen.day : 'no date', seen.account, who && `from ${who}`, seen.proof].filter(Boolean).join(', ')}</p>
    {seen.state !== 'ok' && <p className={seen.state === 'here' ? 'ms-quiet' : 'ms-warn'}>{seen.state === 'here' ? `Already in your book${seen.costs ? ', without its costs' : ''}` : seen.state === 'ask' ? 'Which one is it?' : `This row ${seen.text}`}</p>}
    {seen.state === 'ask' && <div className="mb-tools">{seen.options?.map(item => <button key={item.key} type="button" disabled={busy} onClick={() => check({ key: item.key }).catch(() => {})}>{item.name}</button>)}<Search only="owned" label={`What ${row.name} is`} placeholder="Find it" onPick={item => check({ key: item.key }).catch(() => {})} /></div>}
    {open && <form className="mb-tools" onSubmit={event => { event.preventDefault(); check(typed).then(() => setOpen(false), () => {}); }}>{FIELDS.map(([id, label]) => <label key={id}>{label} {id === 'act' ? <select value={typed.act ?? row.act} onChange={event => setTyped({ ...typed, act: event.target.value })}>{Object.entries(ACTS).map(([name, text]) => <option key={name} value={name}>{text}</option>)}</select> : <input type={id === 'day' ? 'date' : 'text'} inputMode={['qty', 'price', 'charges'].includes(id) ? 'decimal' : undefined} value={typed[id] ?? change?.[id] ?? row[id] ?? ''} onChange={event => setTyped({ ...typed, [id]: event.target.value, ...(id === 'name' ? { key: undefined } : {}) })} />}</label>)}<button type="submit">Check</button></form>}
    <div className="mb-tools">{seen.costs && <button type="button" disabled={busy} onClick={() => act({ costs: [row.id], changes: { [row.id]: change ?? {} } })}>Add the costs, Rs {number(seen.costs)}</button>}{seen.state === 'here' ? <button type="button" disabled={busy} onClick={() => act({ leave: [row.id] })}>OK</button> : <button type="button" disabled={busy || seen.state !== 'ok'} onClick={() => act({ add: [row.id], changes: { [row.id]: change ?? {} } })}>Add</button>}<button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Change</button>{seen.state === 'here' ? <button type="button" disabled={busy} onClick={() => act({ add: [row.id], changes: { [row.id]: { ...change, again: true } } })}>Add it anyway</button> : <button type="button" disabled={busy} onClick={() => act({ leave: [row.id] })}>Leave out</button>}</div></li>;
}
function Rows({ data }) {
  const { notify } = useMarketB(), [changes, setChanges] = useState({}), [busy, setBusy] = useState(false), [problem, setProblem] = useState(null), rows = data.rows.map(row => changes[row.id]?.row ?? row), clear = rows.filter(row => row.state === 'ok');
  const act = body => { setBusy(true); setProblem(null); send('/inbox', body).then(result => { notify([result.added && `${result.added} added to your book`, result.costly && 'Costs added', result.left && `${result.left} left out`].filter(Boolean).join(', ') || 'Nothing changed'); reload('/inbox'); reload('/vault'); if (result.added || result.costly) reloadAll('/portfolio'); }, setProblem).finally(() => setBusy(false)); };
  if (!rows.length) return <p className="ms-note">Nothing is waiting. New trades from your phone, a file or an assistant come here first.</p>;
  return <><ul className="mb-inbox">{rows.map(row => <Row key={row.id} row={row} change={changes[row.id]?.change} busy={busy} act={act} onChange={(change, seen) => setChanges(old => ({ ...old, [row.id]: { change, row: seen } }))} />)}</ul>
    {clear.length > 1 && <div className="mb-tools"><button type="button" disabled={busy} onClick={() => act({ add: clear.map(row => row.id), changes: Object.fromEntries(clear.map(row => [row.id, changes[row.id]?.change ?? {}])) })}>Add all {clear.length} clear ones</button></div>}{problem && <Problem error={problem} />}</>;
}
const Copy = ({ text }) => { const [said, setSaid] = useState('Copy'); return <span className="mb-topic"><code>{text}</code><button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Copy it by hand'))}>{said}</button></span>; };
const Out = ({ to, children }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;

function Google({ vault }) {
  const { now } = useMarketB(), [form, setForm] = useState({ client: '', secret: '' }), [busy, setBusy] = useState(false), [note, setNote] = useState(null), [setup, setSetup] = useState(false), [sure, setSure] = useState(false);
  const run = (work, done) => { setBusy(true); setNote(null); return work.then(result => { reload('/vault'); reload('/inbox'); setNote(typeof done === 'function' ? done(result) : done ?? null); return result; }, error => { reload('/vault'); setNote(error); }).finally(() => setBusy(false)); };
  // The tab has to open with the click itself, or the browser blocks it.
  const signIn = () => { const tab = window.open('about:blank', '_blank'); run(send('/vault/signin').then(({ address }) => { if (tab) { tab.opener = null; tab.location.href = address; } else throw new Error('The browser blocked the new tab. Allow pop-ups for this page'); }).catch(error => { tab?.close(); throw error; }), 'Sign in with Google in the new tab. This page notices when it is done'); };
  const steps = !vault.client || setup, trouble = vault.altered + vault.gone;
  return <>
    <Reconciliation />
    {vault.client && vault.ready && <><Facts items={[['Last sync', vault.at ? formatWhen(vault.at, now) : 'Not yet'], ['Waiting to go out', formatNumber(vault.unsent, 0)], ['Rows in the book', formatNumber(vault.rows, 0)]]} />
      {vault.review?.length > 0 && <p className="ms-warn">Unposted or disputed Book IDs · {vault.review.join(", ")}. Review the receipts in the sheet.</p>}
      {vault.error && <p className="ms-warn">{vault.error}. Your book here is complete, and new rows go out later.</p>}
      {trouble > 0 && <p className="ms-warn">{trouble} {trouble === 1 ? 'row was' : 'rows were'} changed or deleted by hand in the tab Book. Your book here is as before. <button type="button" disabled={busy} onClick={() => run(send('/vault/back'), result => `${result.count} put back in the sheet`)}>Put them back</button></p>}
      <div className="mb-tools"><button type="button" disabled={busy} onClick={() => run(send('/vault/sync', { whole: true }), result => (result.note ? `Done: ${result.note}` : 'Done'))}>Sync now</button>{vault.sheet && <Out to={vault.sheet}>Open the sheet</Out>}<button type="button" onClick={() => setSetup(!setup)}>Google setup</button>{sure ? <button type="button" disabled={busy} onClick={() => { setSure(false); run(call('DELETE', '/vault'), 'This PC no longer uses the sheet. It stays in your Drive'); }}>Yes, stop using it</button> : <button type="button" onClick={() => setSure(true)}>Stop using it on this PC</button>}</div></>}
    {vault.client && vault.ready && <div className="ms-note"><p>For your phone: open this link there once, then press Sync. Send it only to yourself.</p><Copy text={`${WEB_SITE}#/market-s?tab=portfolio&key=${vault.client}`} /></div>}
    {vault.client && !vault.ready && <p>{vault.refused ? 'Google wants you to sign in again. Your book here is complete.' : 'The client is saved. Now sign in with your own Google account.'} </p>}
    {vault.client && !vault.ready && <div className="mb-tools"><button type="button" disabled={busy} onClick={signIn}>Sign in with Google</button><button type="button" onClick={() => setSetup(!setup)}>Google setup</button></div>}
    {steps && <>{!vault.client && <p>With a private Google Sheet in your own Drive, your phone and this PC share one portfolio, and an assistant can read it. You set this up once.</p>}
      <ol className="mb-steps"><li><Out to={vault.links.start}>Open Google&apos;s page for personal apps</Out> and sign in with the Google account that should hold the sheet. Create a client of the type <strong>Web application</strong>.</li>
        <li>Under <strong>Authorized JavaScript origins</strong> add <Copy text={new URL(WEB_SITE).origin} /></li><li>Under <strong>Authorized redirect URIs</strong> add <Copy text={vault.back} /></li>
        <li>In the same project, press <strong>Enable</strong> for the <Out to={vault.links.sheets}>Google Sheets API</Out> and the <Out to={vault.links.drive}>Google Drive API</Out>.</li><li>Copy the client ID and the client secret into the two boxes here.</li></ol>
      <form className="mb-tools" onSubmit={event => { event.preventDefault(); run(send('/vault/client', form), 'Saved. Now sign in').then(result => { if (result) { setForm({ client: '', secret: '' }); setSetup(false); } }); }}><label>Client ID <input required value={form.client} autoComplete="off" spellCheck="false" onChange={event => setForm({ ...form, client: event.target.value })} /></label><label>Client secret <input required type="password" autoComplete="off" value={form.secret} onChange={event => setForm({ ...form, secret: event.target.value })} /></label><button type="submit" disabled={busy}>Save</button></form>
      <p className="ms-source">The secret stays in the private folder of this PC. The app can only open files that it made itself, nothing else in your Drive.</p></>}
    {note && (note instanceof Error ? <Problem error={note} /> : <p className="ms-note" role="status">{note}</p>)}
  </>;
}
export function Inbox() {
  const inbox = useData('/inbox', ON), vault = useData('/vault', ON);
  return <><Box title="Inbox"><Loaded state={inbox} what="the inbox">{data => <Rows data={data} />}</Loaded></Box><WaysIn /><Box title="Phone and Google Sheet"><Loaded state={vault} what="the state of the sheet">{data => <Google vault={data} />}</Loaded></Box></>;
}
