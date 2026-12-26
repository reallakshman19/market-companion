import React, { useState } from 'react';
import { MarketFileButton } from '../../shared/files/MarketFileButton.jsx';
import { saveMarketFile } from '../../shared/files/marketFileSave.js';
import { book } from '../ui/book.js';
import { istDate } from '../refresh/nseClock.js';
import { collectMarketLists, describeMarketLists, marketListsFile, parseMarketLists, restoreMarketLists } from '../../shared/lists/marketLists.js';
import './settings.css';

/** The one place for files. The other pages have none. */
export default function MarketRecordsPanel() {
  const [today] = useState(() => istDate(Date.now()));
  const [pending, setPending] = useState(null);
  const [message, setMessage] = useState(null);

  const attempt = async action => {
    try { await action(); } catch (error) { setMessage({ error: true, text: error.message || 'That did not work.' }); }
  };
  const save = () => attempt(async () => {
    const { lists, damaged } = collectMarketLists();
    if (!Object.keys(lists).length) { setMessage({ text: 'There are no market lists in this browser yet.' }); return; }
    if (!await saveMarketFile(`market-lists-${today}.json`, 'application/json', marketListsFile(lists))) return;
    setMessage({ error: damaged.length > 0, text: `File ready: ${describeMarketLists(lists)}.${damaged.length ? ` Left out because it could not be read: ${damaged.join(', ')}.` : ''}` });
  });
  const open = ([file]) => attempt(async () => {
    setPending(null);
    setMessage(null);
    setPending(parseMarketLists(await file.text()));
  });
  const saveBook = () => attempt(async () => {
    await book.ready; const rows = book.rows();
    if (!rows.length) { setMessage({ text: 'There is no portfolio in this browser yet.' }); return; }
    if (await saveMarketFile(`portfolio-${today}.json`, 'application/json', JSON.stringify({ schema: 'market-book-v1', rows }))) setMessage({ text: `File ready: ${rows.length} rows.` });
  });
  const openBook = ([file]) => attempt(async () => {
    let said = null; try { said = JSON.parse(await file.text()); } catch { /* Not one of these files. */ }
    if (said?.schema !== 'market-book-v1' || !Array.isArray(said.rows)) throw new Error('This is not a portfolio file of Market Companion. Open older files in Market_Desk: Portfolio, Import.');
    await book.ready; const count = book.merge(said.rows); setMessage({ text: count ? `${count} rows added. What was here already stayed.` : 'All of its rows are here already.' });
  });
  const restore = () => attempt(async () => {
    restoreMarketLists(pending.lists);
    window.location.reload();
  });

  return <section className="market-records" aria-labelledby="market-records-title">
    <h2 id="market-records-title">Market records</h2>
    <p>Your lists live only in this browser, and so does your portfolio unless you use a Google Sheet. Keep a file of each somewhere safe.</p>
    <h3>Lists</h3>
    <p>Stocks, funds, notes, chosen indices, pairs and coins, and the cash plan.</p>
    <div className="market-records-actions">
      <button type="button" className="btn" onClick={save}>Save lists file</button>
      <MarketFileButton label="Open lists file" className="btn" accept=".json,application/json" onFiles={open}>Open lists file</MarketFileButton>
    </div>
    {pending && <div className="market-records-preview" role="group" aria-label="Lists in this file">
      <p>In this file: {describeMarketLists(pending.lists)}. These replace the same lists in this browser. Other lists stay. The page then reloads.</p>
      <div className="market-records-actions">
        <button type="button" className="btn btn--primary" onClick={restore}>Replace my lists</button>
        <button type="button" className="btn" onClick={() => setPending(null)}>Cancel</button>
      </div>
    </div>}
    {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    <h3>Portfolio</h3>
    <p>Opening a file adds the rows that are missing here. It removes nothing.</p>
    <div className="market-records-actions">
      <button type="button" className="btn" onClick={saveBook}>Save portfolio file</button>
      <MarketFileButton label="Open portfolio file" className="btn" accept=".json,application/json" onFiles={openBook}>Open portfolio file</MarketFileButton>
    </div>
  </section>;
}
