import React, { useEffect, useMemo, useRef, useState } from 'react';
import { reload, reloadAll, send } from '../client.js';
import { useMarketB } from '../context.js';
import { formatNumber } from '../format.js';
import { EMPTY_ROW, readOwnList } from '../../../shared/book/ownList.js';
import { readXlsx, toCsv } from '../../../shared/files/xlsx.js';
import { istDate } from '../../../web/refresh/nseClock.js';
import { Box } from '../ui/Box.jsx';
import { Problem } from '../ui/Parts.jsx';

const COLUMNS = [['what', 'What', 'Infosys'], ['much', 'How much', '120'], ['kind', 'Kind', 'share'], ['paid', 'Paid in all', ''], ['bought', 'Bought', '2019'], ['broker', 'Broker', 'Zerodha'], ['worth', 'Worth now', '']];
const KINDS = ['share', 'ETF', 'fund', 'gold, 22K', 'silver', 'cash, USD', 'coin', 'deposit, 7%, until Mar 2027', 'recurring deposit, 7%, 5,000 a month', 'PPF, 7.1%', 'EPF, 8.25%', 'NPS', 'post office, 7.7%, until 2028', 'bond, 8%, until 2030', 'money lent, 10%', 'savings', 'property', 'vehicle', 'unlisted share', 'insurance', 'US share', 'home loan, 8.4%, 25,000 a month'];
const TONES = { ok: undefined, ask: 'ms-warn', bad: 'ms-warn', here: 'ms-quiet' };
const filled = row => COLUMNS.some(([id]) => String(row[id] ?? '').trim());
const blank = count => Array.from({ length: count }, () => ({ ...EMPTY_ROW }));
const rowText = row => JSON.stringify(COLUMNS.map(([id]) => row[id] ?? '').concat(row.key ?? '', row.each ?? '', row.isin ?? ''));
let kept = null;

/** A sheet for what someone owns already. Two columns are enough. Rows stay here until they are added, also when you leave the page. */
export function AddOwn() {
  const { now, notify, go } = useMarketB(), today = istDate(now), [rows, setRows] = useState(() => kept?.rows ?? blank(6)), [asOf, setAsOf] = useState(kept?.asOf ?? today), [seen, setSeen] = useState(null), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false), turn = useRef(0);
  useEffect(() => { kept = { rows, asOf }; }, [rows, asOf]);
  const wanted = useMemo(() => rows.map((row, at) => ({ ...row, at })).filter(filled), [rows]), text = JSON.stringify([wanted, asOf]);
  // Every pause in typing asks once. An answer to an older question is dropped.
  useEffect(() => {
    if (!wanted.length || !asOf) return undefined;
    const own = turn.current += 1, timer = setTimeout(() => { setBusy(true); send('/portfolio/own', { rows: wanted, asOf }).then(result => { if (own === turn.current) { setSeen({ ...result, text, by: new Map(result.rows.map((row, index) => [wanted[index].at, { ...row, was: rowText(wanted[index]) }])) }); setProblem(null); } }, error => { if (own === turn.current) { setProblem(error); setSeen(null); } }).finally(() => { if (own === turn.current) setBusy(false); }); }, 500);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (at, patch) => setRows(old => { const next = old.map((row, index) => (index === at ? { ...row, ...(patch.what !== undefined || patch.kind !== undefined ? { key: undefined } : {}), ...patch } : row)); return at >= next.length - 1 ? [...next, ...blank(1)] : next; });
  const put = (list, at = null) => { if (list.trades) { setProblem(new Error('That file lists trades, not what you hold. Use Import for it')); return; } if (!list.rows.length) { setProblem(new Error('No rows with a name were found in it')); return; } setProblem(null); setRows(old => { const before = at === null ? old.filter(filled) : old.slice(0, at), after = at === null ? [] : old.slice(at + list.rows.length).filter(filled); return [...before, ...list.rows.map(row => ({ ...EMPTY_ROW, ...row })), ...after, ...blank(2)]; }); };
  /** Several cells copied from Excel fill several rows. One cell stays an ordinary paste. */
  const paste = (event, at, field) => { const data = event.clipboardData.getData('text/plain'); if (!/[\t\n]/.test(data.trim())) return; event.preventDefault(); const list = readOwnList(data); if (field !== 'what' && at !== undefined && !list.trades) { const start = COLUMNS.findIndex(([id]) => id === field), cells = data.replace(/\r?\n$/, '').split(/\r?\n/).map(line => line.split('\t')); setRows(old => { const next = [...old]; cells.forEach((line, down) => { const row = { ...(next[at + down] ?? EMPTY_ROW) }; line.forEach((cell, right) => { const id = COLUMNS[start + right]?.[0]; if (id) row[id] = cell.trim(); }); next[at + down] = row; }); return [...next, ...blank(1)]; }); return; } put(list, at); };
  const open = event => { const file = event.target.files[0]; event.target.value = ''; if (!file) return; setBusy(true); (/\.xlsx?$/i.test(file.name) ? file.arrayBuffer().then(readXlsx).then(toCsv) : file.text()).then(content => put(readOwnList(content)), setProblem).finally(() => setBusy(false)); };
  const add = () => { setBusy(true); setProblem(null); send('/portfolio/own', { rows: wanted, asOf, keep: true }).then(result => { const gone = new Set(wanted.filter((_, index) => result.taken[index] || seen?.by.get(wanted[index].at)?.state === 'here').map(row => row.at)), left = rows.filter((row, at) => !gone.has(at) && filled(row)); notify(`Added ${result.rows} ${result.rows === 1 ? 'row' : 'rows'}. You can take them back under Trades > Imports`); setRows(left.length ? [...left, ...blank(2)] : blank(6)); reload('/portfolio'); reload('/portfolio/imports'); reloadAll('/docs/'); if (!left.length) go({ tab: 'portfolio', sub: 'holdings' }); }, setProblem).finally(() => setBusy(false)); };
  const fresh = seen?.text === text, ready = fresh ? seen.ready : 0;
  return <Box title="Add what I own"><p>Only the first two columns are needed. Paste from Excel, or open a file: Excel or CSV, also the holdings file of your broker.</p>
    <div className="mb-tools"><label>Open a file <input type="file" aria-label="File with what you own" accept=".xlsx,.xls,.csv,.txt,.tsv,text/csv" onChange={open} /></label><label>Held as of <input type="date" max={today} value={asOf} onChange={event => setAsOf(event.target.value)} /></label>{busy && <span className="ms-quiet" role="status">Looking</span>}</div>
    {problem && <Problem error={problem} />}
    <div className="ms-scroll"><table className="mb-table mb-sheet" data-sheet><thead><tr>{COLUMNS.map(([id, label]) => <th key={id} scope="col">{label}</th>)}<th scope="col">State</th><th scope="col" aria-label="Remove" /></tr></thead>
      <tbody>{rows.map((row, at) => { const found = filled(row) ? seen?.by.get(at) : null, state = found?.was === rowText({ ...row, at }) ? found : null; return <tr key={at}>{COLUMNS.map(([id, label, hint]) => <td key={id}><input type="text" className={'mb-sheet-' + id} aria-label={`${label}, row ${at + 1}`} placeholder={at === 0 && !filled(row) ? hint : ''} list={id === 'kind' ? 'mb-kinds-list' : undefined} value={row[id] ?? ''} onChange={event => change(at, { [id]: event.target.value })} onPaste={event => paste(event, at, id)} /></td>)}
        <td className="mb-sheet-state">{state && <><span className={TONES[state.state]}>{state.state === 'ask' ? state.text[0].toUpperCase() + state.text.slice(1) : state.state === 'bad' ? `This row ${state.text}` : state.text}</span>{state.state === 'ok' && state.name && state.name.toLowerCase() !== String(row.what).toLowerCase() && <small> {state.name}</small>}
          {state.state === 'ask' && <span className="mb-tools">{state.options?.length > 0 && <select aria-label={`What row ${at + 1} is`} value="" onChange={event => change(at, { key: event.target.value })}><option value="">Choose</option>{state.options.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}</select>}{state.byName && <button type="button" onClick={() => change(at, { key: 'OWN|' })}>Keep it by name</button>}</span>}</>}</td>
        <td>{filled(row) && <button type="button" aria-label={`Remove row ${at + 1}`} onClick={() => setRows(old => { const next = old.filter((_, index) => index !== at); return next.length ? next : blank(1); })}>×</button>}</td></tr>; })}</tbody></table></div>
    <datalist id="mb-kinds-list">{KINDS.map(name => <option key={name} value={name} />)}</datalist>
    <div className="mb-tools"><button type="button" disabled={busy || !ready} onClick={add}>{ready ? `Add ${formatNumber(ready, 0)} to my book` : 'Add to my book'}</button>{wanted.length > 0 && fresh && <span className="ms-quiet">{ready} of {wanted.length} {wanted.length === 1 ? 'row is' : 'rows are'} ready.</span>}</div>
    <details><summary>What to write in each column</summary><ul className="mb-steps"><li><strong>How much</strong> is units, grams for gold, or rupees for deposits and loans. &quot;5 lakh&quot; and &quot;24 g&quot; work too.</li><li><strong>Kind</strong> can carry the rate, the end and the monthly amount: &quot;deposit, 7.1%, until Mar 2027&quot; or &quot;home loan 8.4%, 25,000 a month&quot;.</li><li><strong>Bought</strong> can be just a year or a month. Without it there is no yearly return, and tax can&apos;t tell long-term from short-term.</li><li><strong>Paid in all</strong> can stay empty. Then the value shows, and the gain doesn&apos;t. An amount such as &quot;USD 5,000&quot; is turned into rupees at that day&apos;s rate.</li><li><strong>Worth now</strong> is for what has no market price, such as a flat or a share in the US.</li><li>The list says what you held at the end of the chosen day. Trades up to that day are part of it, so nothing counts twice.</li></ul></details>
  </Box>;
}
