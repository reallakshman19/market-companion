import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MarketFileButton } from '../../shared/files/MarketFileButton.jsx';
import { MARKET_S_PATH } from '../registry.js';
import { sharedFiles } from '../data/sharedFiles.js';
import { book } from '../ui/book.js';
import { formatDay } from '../ui/format.js';
import './settings.css';

const count = (number, one, many = one + 's') => `${number} ${number === 1 ? one : many}`;
/** What became of a file, in one or two sentences. */
function told({ what, about, rows }, fresh, now) {
  const first = what === 'note' ? `Contract note of ${formatDay(about.day, now)}, ${about.broker}: ` : '', known = rows.length - fresh;
  const more = [known > 0 && fresh > 0 && `${known} ${known === 1 ? 'was' : 'were'} here before.`, about.options > 0 && `${count(about.options, 'futures or options trade')} left out.`, about.unread > 0 && `${count(about.unread, 'line')} could not be read.`, about.whole === false && 'The trades don’t add up to the printed total, so compare them with the note.', !about.costs && fresh > 0 && 'Its charges are not known.'].filter(Boolean);
  return `${first}${fresh ? `${count(fresh, 'trade')} ${fresh === 1 ? 'waits' : 'wait'} in the inbox.` : `all ${count(rows.length, 'trade')} ${rows.length === 1 ? 'was' : 'were'} here before.`}${more.length ? ' ' + more.join(' ') : ''}`.replace(/^all 1 trade was/, 'its one trade was').replace(/^./, letter => letter.toUpperCase());
}

/** A file from the share button, or one chosen here. It is read on this device, and its trades wait in the inbox. */
export default function Shared() {
  const shared = useLocation().search.includes('from=share'), [files, setFiles] = useState(null), next = useRef(0);
  const put = (id, patch) => setFiles(old => (old ?? []).map(file => (file.id === id ? { ...file, ...patch } : file)));
  const read = async (file, password) => {
    put(file.id, { state: 'busy' });
    try { const { readShared } = await import('../../shared/files/toInbox.js'), found = await readShared({ ...file, password }); await book.ready; put(file.id, { state: 'done', bytes: null, text: told(found, book.receive(found.rows), Date.now()) }); } catch (error) { put(file.id, { state: error.needsPassword ? 'locked' : 'failed', text: error.message }); }
  };
  const take = list => { const fresh = list.map(file => ({ ...file, id: next.current += 1, state: 'busy' })); setFiles(fresh); fresh.forEach(file => read(file)); };
  useEffect(() => { let here = true; void sharedFiles().then(list => { if (here && (list.length || shared)) take(list); }); return () => { here = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = list => Promise.all(list.map(async file => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))).then(take);
  return <main className="settings">
    <p><Link to={MARKET_S_PATH + '?tab=portfolio&sub=inbox'}>To the inbox</Link></p>
    <h1>A file from your broker</h1>
    {files?.length === 0 && <p role="alert">No file arrived. Choose it here instead.</p>}
    {files?.map(file => <section key={file.id} aria-label={file.name || 'Shared text'}><h2>{file.name || 'Shared text'}</h2>
      {file.state === 'busy' ? <p role="status">Reading</p> : <p role={file.state === 'done' ? 'status' : 'alert'}>{file.text}</p>}
      {file.state === 'locked' && <form className="market-records-actions" onSubmit={event => { event.preventDefault(); void read(file, new FormData(event.target).get('password')); }}><label>Password of the file <input type="password" name="password" autoComplete="off" autoFocus required /></label><button type="submit" className="btn">Open it</button></form>}
      {file.state === 'locked' && <p>It is used here once, and not kept.</p>}
    </section>)}
    <section className="market-records"><p>Contract notes as PDF, and tables of trades as CSV or Excel. The file is read on this device and goes nowhere.</p>
      <div className="market-records-actions"><MarketFileButton label="Choose a file" className="btn" accept=".pdf,.csv,.txt,.xlsx,application/pdf,text/csv" multiple onFiles={choose}>Choose a file</MarketFileButton></div></section>
  </main>;
}
