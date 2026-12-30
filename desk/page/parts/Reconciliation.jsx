import { Table } from './ReviewTable.jsx';
import React, { useState } from 'react';
import { reload, send, useData } from '../client.js';

function wording(row) {
  return row ? [row.account, row.action, row.name, row.code, row.day,
    row.quantity !== '' && row.quantity != null ? 'Qty ' + row.quantity : '',
    row.price !== '' && row.price != null ? 'Price ' + row.price : '',
    row.charges !== '' && row.charges != null ? 'Fees ' + row.charges : ''].filter(Boolean).join(' · ') : 'No record';
}

function History({ items }) {
  const [query, set] = useState('');
  const roots = new Set(items.flatMap(i => i.local?.replaces ? [i.local.replaces] : []));
  const history = items.filter(i => i.local && roots.has(i.local.replaces || i.id))
    .map(({ local: r, status, active }) => [r.replaces || r.id, r.name, r.made, r.id, r.action, r.quantity, r.price,
      r.account, status, active ? 'Active' : 'Earlier'])
    .sort((a, b) => a[0].localeCompare(b[0]) || a[2].localeCompare(b[2]) || a[3].localeCompare(b[3]));
  if (!history.length) return null;
  return <details><summary>Correction history · {roots.size} chains · {history.length} receipts</summary>
    <p>Active marks the latest local instruction, including removals. Review the sync state separately.</p>
    <label>Find correction <input value={query} onChange={e => set(e.target.value)} /></label>
    <Table columns={['Original','Symbol','Time','Receipt','Action','Quantity','Price','Account','Sync','Version']}
      rows={history.filter(row => row.join(' ').toLowerCase().includes(query.trim().toLowerCase()))} name="correction history" />
  </details>;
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
    <History items={data.items} />
    {data.readbacks?.length > 0 && <details><summary>Pending receipts found on sheet · {data.readbacks.length}</summary>
      <p>These IDs already matched the sheet on a later read. Each line shows the latest confirmation on this PC. No extra copy was sent.</p>
      <Table name="receipt confirmations" columns={['Receipt','Symbol','Read started','Retry']} rows={data.readbacks.map(([id, symbol, at, retry]) => [id, symbol, new Date(at).toISOString(), retry])} />
    </details>}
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
