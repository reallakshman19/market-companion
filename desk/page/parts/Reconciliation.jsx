import React, { useState } from 'react';
import { reload, send, useData } from '../client.js';

function wording(row) {
  return row ? [row.account, row.action, row.name, row.code, row.day,
    row.quantity !== '' && row.quantity != null ? 'Qty ' + row.quantity : '',
    row.price !== '' && row.price != null ? 'Price ' + row.price : '',
    row.charges !== '' && row.charges != null ? 'Fees ' + row.charges : ''].filter(Boolean).join(' · ') : 'No record';
}

export function Reconciliation() {
  const { data, error } = useData('/vault/receipts', { on: 'vault trades' });
  const [filter, setFilter] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  async function repair(item) {
    setBusy(true);
    try {
      const result = await send('/vault/back', { receipt: item.id });
      setNote(result.count ? 'Local receipt sent. Sync again to verify.' : 'No rows changed. Refresh the sheet and check again.');
    } catch (err) { setNote(err.message); }
    finally { setBusy(false); reload('/vault/receipts'); reload('/vault'); }
  }
  async function restore(item) {
    setBusy(true);
    try {
      const result = await send('/vault/restore-local', { receipt: item.id });
      setNote(result.restored + ' restored on this PC.');
    } catch (err) { setNote(err.message); }
    finally { setBusy(false); reload('/vault/receipts'); }
  }
  if (!data) return <p>{error?.message ?? 'Reading receipts…'}</p>;
  return <details><summary>Reconcile transactions · corrections {data.corrected} · {data.disputed + data.crossings.filter(e => !e.reviewed).length} for review</summary>
    {data.crossings.map(e => <div key={e.id} className={e.reviewed ? 'ms-note' : 'ms-warn'}>
      <b>Concurrent corrections · {e.reviewed ? 'Reviewed' : 'Compare both versions'}</b>
      <p>This PC · {wording(e.local)} · {e.local?.id}</p>
      <p>Incoming · {wording(e.incoming)} · {e.incoming?.id}</p>
      <p>Active receipt · {e.active ?? 'Unavailable'}. Review leaves both receipts in history. Use Trades to correct the active entry.</p>
      {!e.reviewed && <button type="button" onClick={async () => {
        try { await send('/vault/review-edit', { id: e.id }); reload('/vault/receipts'); } catch (err) { setNote(err.message); }
      }}>Mark comparison reviewed</button>}
    </div>)}
    {!!data.missing?.length && <section className="ms-warn">
      <h4>Restore preview · {data.missing.length} missing locally</h4>
      <p>No removal queued for these gaps. Check for an existing copy under another ID before restoring.</p>
      {data.missing.map(r => <p key={r.id}>{[r.account, r.date, r.kind, r.name, r.qty, r.price, r.id].filter(Boolean).join(' · ')}{' '}
        <button type="button" disabled={busy} onClick={() => restore(r)}>Restore on this PC</button></p>)}
    </section>}
    <p>{data.pending} local receipts pending · last Book stage {data.exchange?.phase ?? 'Unknown'} · retries {data.exchange?.retries ?? 0}</p>
    {data.error && <p className="ms-warn">{data.error}. Sync again to check existing IDs before sending.</p>}
    {data.last && <p>Last Book exchange · {data.last.came} received · {data.last.went} sent · {data.last.recovered ?? 0} pending already on Google · {new Date(data.last.at).toLocaleString()}</p>}
    {data.archivedAliases > 0 && <p>Stale symbol updates archived locally · {data.archivedAliases}</p>}
    <label>Find a receipt <input type="search" value={filter} onChange={e => setFilter(e.target.value)} placeholder="ID, account, symbol or status" /></label>
    <p role="status">{note}</p>
    <div className="mb-short">{data.items.filter(row => JSON.stringify(row).toLowerCase().includes(filter.toLowerCase())).map(item =>
      <div key={item.id} style={{ overflowWrap: 'anywhere' }}>
        <b>{item.status} · {item.id}</b>
        <p>Local · {wording(item.local)} {item.local?.replaces && ' · replaces ' + item.local.replaces}</p>
        {item.variants.map((row, i) => <p className="ms-warn" key={i}>Sheet · {wording(row)}</p>)}
        {item.repair && <details><summary>Resolve this receipt</summary>
          <p>Restore the local version on the sheet, or leave both untouched and verify the original first.</p>
          <button type="button" disabled={busy} onClick={() => repair(item)}>Restore this local receipt to Google</button>
        </details>}
      </div>)}</div>
  </details>;
}
