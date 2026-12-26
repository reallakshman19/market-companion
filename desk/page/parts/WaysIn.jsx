import React, { useState } from 'react';
import { call, reload, send, useData } from '../client.js';
import { useMarketB } from '../context.js';
import { formatNumber, formatWhen } from '../format.js';
import { Box } from '../ui/Box.jsx';
import { Loaded, Problem } from '../ui/Parts.jsx';
import { offerOwn } from './ownRows.js';

const ON = { on: 'vault', every: 60_000 }, many = (count, one, more = one + 's') => `${formatNumber(count, 0)} ${count === 1 ? one : more}`;
const Out = ({ to, children }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;
/** One job at a time, with its outcome in words. */
function useJob(path) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState(null);
  const run = (work, done) => { setBusy(true); setNote(null); return work.then(result => { setNote(typeof done === 'function' ? done(result) : done ?? null); return result; }, error => { setNote(error); return null; }).finally(() => { setBusy(false); reload(path); reload('/inbox'); }); };
  // The tab has to open with the click itself, or the browser blocks it.
  const signIn = (route, where) => { const tab = window.open('about:blank', '_blank'); return run(send(route).then(({ address }) => { if (!tab) throw new Error('The browser blocked the new tab. Allow pop-ups for this page'); tab.opener = null; tab.location.href = address; }).catch(error => { tab?.close(); throw error; }), `Sign in with ${where} in the new tab. This page notices when it is done`); };
  return { busy, run, signIn, said: note && (note instanceof Error ? <Problem error={note} /> : <p className="ms-note" role="status">{note}</p>) };
}

function Compared({ found }) {
  const { go } = useMarketB(), other = found.rows.filter(row => !row.same), missing = other.filter(row => !row.here && row.there);
  if (!found.rows.length) return <p className="ms-note">Zerodha lists no holdings.</p>;
  return <><p>{other.length ? `${many(found.rows.length - other.length, 'holding fits', 'holdings fit')}, ${many(other.length, 'differs', 'differ')}.` : found.rows.length === 1 ? 'The one holding fits your book.' : `All ${many(found.rows.length, 'holding')} fit your book.`}{!found.account && ' Your book has no account called Zerodha, so all accounts together were compared.'}</p>
    {other.length > 0 && <div className="ms-scroll"><table className="mb-table"><thead><tr><th scope="col">Holding</th><th scope="col" className="mb-num">At Zerodha</th><th scope="col" className="mb-num">In your book</th></tr></thead><tbody>{other.map(row => <tr key={row.name + row.isin}><td>{row.name}</td><td className="mb-num">{formatNumber(row.there, row.fund ? 3 : 0)}</td><td className="mb-num">{formatNumber(row.here, row.fund ? 3 : 0)}</td></tr>)}</tbody></table></div>}
    {missing.length > 0 && <div className="mb-tools"><button type="button" onClick={() => { offerOwn({ asOf: found.day, unsure: [], total: { read: null, printed: null }, rows: missing.map(row => ({ what: row.name, isin: row.isin, much: String(row.there), kind: row.fund ? 'fund' : '', paid: row.paid > 0 ? String(row.paid) : '', broker: 'Zerodha' })) }); go({ tab: 'portfolio', sub: 'own' }); }}>{missing.length === 1 ? 'Put the missing one into' : `Put the ${missing.length} missing ones into`} Add what I own</button></div>}</>;
}
function Zerodha({ data }) {
  const { now } = useMarketB(), { busy, run, signIn, said } = useJob('/zerodha'), [form, setForm] = useState({ key: '', secret: '' }), [setup, setSetup] = useState(false), [sure, setSure] = useState(false), [found, setFound] = useState(null);
  return <><h3>Zerodha</h3><p>{!data.key ? 'Gets the trades of the day and compares your holdings. Zerodha gives this access free for your own account. This program has no way to place an order.' : data.ready ? `Signed in until ${formatWhen(data.until, now)}.${data.at ? ` Last fetched ${formatWhen(data.at, now)}.` : ''}` : 'Zerodha wants a new sign-in every day. Sign in on a day on which you traded: it lists only the trades of that day.'}</p>
    {data.key && <div className="mb-tools">{data.ready ? <><button type="button" disabled={busy} onClick={() => run(send('/zerodha/trades'), result => `${result.fresh ? `${many(result.fresh, 'new trade')} in the inbox` : result.found ? 'All trades of today are here already' : 'Zerodha lists no trades today'}${result.left ? `. ${many(result.left, 'futures or options trade')} left out` : ''}`)}>Get today&apos;s trades</button><button type="button" disabled={busy} onClick={() => run(send('/zerodha/holdings')).then(result => { if (result) setFound(result); })}>Compare my holdings</button></> : <button type="button" disabled={busy} onClick={() => signIn('/zerodha/signin', 'Zerodha')}>Sign in to Zerodha</button>}
      <button type="button" aria-expanded={setup} onClick={() => setSetup(!setup)}>Zerodha setup</button>{sure ? <button type="button" disabled={busy} onClick={() => { setSure(false); setFound(null); run(call('DELETE', '/zerodha'), 'The key is gone from this PC'); }}>Yes, remove the key</button> : <button type="button" onClick={() => setSure(true)}>Remove the key</button>}</div>}
    {said}{found && <Compared found={found} />}
    {(!data.key || setup) && <details open={setup || undefined}><summary>Set it up once</summary><ol className="mb-steps"><li><Out to={data.links.start}>Open Zerodha&apos;s page for developers</Out> and create a free account there with your email address.</li><li>Create an app of the type <strong>Personal</strong>. Enter your own Zerodha client ID.</li><li>As <strong>redirect URL</strong> enter <code>{data.back}</code></li><li>Copy the API key and the API secret into the two boxes here.</li></ol>
      <form className="mb-tools" onSubmit={event => { event.preventDefault(); run(send('/zerodha/key', form), 'Saved. Now sign in').then(result => { if (result) { setForm({ key: '', secret: '' }); setSetup(false); } }); }}><label>API key <input required value={form.key} autoComplete="off" spellCheck="false" onChange={event => setForm({ ...form, key: event.target.value })} /></label><label>API secret <input required type="password" autoComplete="off" value={form.secret} onChange={event => setForm({ ...form, secret: event.target.value })} /></label><button type="submit" disabled={busy}>Save the key</button></form><p className="ms-source">Both stay in the private folder of this PC. <Out to={data.links.about}>What Zerodha says about it</Out></p></details>}</>;
}
function Mail({ data }) {
  const { now } = useMarketB(), { busy, run, signIn, said } = useJob('/mail'), [word, setWord] = useState(''), [sure, setSure] = useState(false), last = data.last;
  const told = result => `${result.trades ? `${many(result.trades, 'new trade')} in the inbox` : 'No new trades'}${result.locked ? `. ${many(result.locked, 'mail')} with a locked file` : ''}`;
  return <><h3 className="mb-next">Contract notes from Gmail</h3><p>{data.ready ? `This PC looks once an hour from six in the evening.${data.at ? ` Last look ${formatWhen(data.at, now)}.` : ''}` : data.refused ? 'Google wants you to sign in again.' : 'Every evening this PC can look for contract notes in your Gmail and put their trades into the inbox. It may only read, and it opens only mails that carry a PDF and mention a contract note.'}</p>
    {!data.client && !data.ready && <p className="ms-note">Set up Google first, in the box below. This uses the same client.</p>}
    {data.client && !data.ready && <><ol className="mb-steps"><li>In the same Google project, press <strong>Enable</strong> for the <Out to={data.links.gmail}>Gmail API</Out>.</li><li>Sign in and allow reading. Google warns that it has not checked this app: it is your own.</li></ol><div className="mb-tools"><button type="button" disabled={busy} onClick={() => signIn('/mail/signin', 'Google')}>Switch on Gmail</button></div></>}
    {data.ready && <>{data.error && <p className="ms-warn">{data.error}.</p>}{last?.locked > 0 && <p className="ms-warn">{many(last.locked, 'mail has', 'mails have')} a contract note with a password{data.words ? ' that isn’t among the ones kept here' : ''}. It is usually your PAN in capitals.</p>}{last?.unread > 0 && <p className="ms-warn">On {many(last.unread, 'note')} the trades don&apos;t add up to the printed total. Compare them before you add them.</p>}
      <form className="mb-tools" onSubmit={event => { event.preventDefault(); run(send('/mail/password', { password: word }), result => (result.last?.locked ? 'Kept, but some files stay locked' : 'Kept')).then(result => { if (result) setWord(''); }); }}><button type="button" disabled={busy} onClick={() => run(send('/mail/look', {}), told)}>Look now</button><label>{data.words ? 'Another password' : 'Password of the notes'} <input type="password" autoComplete="off" required value={word} onChange={event => setWord(event.target.value)} /></label><button type="submit" disabled={busy}>Keep it</button>{sure ? <button type="button" disabled={busy} onClick={() => { setSure(false); run(call('DELETE', '/mail'), 'Gmail is switched off, and the passwords are gone'); }}>Yes, switch it off</button> : <button type="button" onClick={() => setSure(true)}>Switch off Gmail</button>}</form><p className="ms-source">{data.words ? `${many(data.words, 'password')} kept, only` : 'Passwords are kept only'} in the private folder of this PC.</p></>}{said}</>;
}
/** Trades that this PC fetches by itself. They all end in the inbox. */
export function WaysIn() {
  const zerodha = useData('/zerodha', ON), mail = useData('/mail', ON);
  return <Box title="Trades that come by themselves"><Loaded state={zerodha} what="Zerodha">{data => <Zerodha data={data} />}</Loaded><Loaded state={mail} what="Gmail">{data => <Mail data={data} />}</Loaded></Box>;
}
