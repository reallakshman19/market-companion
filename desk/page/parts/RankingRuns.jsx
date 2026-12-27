import React, { useState } from 'react';
import { Observation } from './Observation.jsx';
import { call } from '../client.js';
import { Box } from '../ui/Box.jsx';

const time = ms => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
const measure = row => row ? row.total + ' pts · ' + row.data + '% · ' + (row.place ? '#' + row.place : 'no place') : 'Absent';

export function Support({ row }) {
  const { support: s, wanted } = row;
  return <>
    {row.id.startsWith('FUND|') && <p>{row.plan} · {row.option} · NAV date {row.navDay || 'unknown'}</p>}
    {s && <p className={s.closeDay !== s.expected ? 'ms-warn' : 'ms-note'}>
      Close {s.closeDay || 'unavailable'} · expected {s.expected} · {s.source} · {s.fetched ? time(s.fetched) : 'receipt time unknown'}.
      {' '}{s.bars} daily bars. {s.bars < 248 && '52-week high unavailable.'} {s.support} · {s.headlines} company headlines. Sector · {s.sectorStories} stories, {s.sectorHeadlines} company mentions.
    </p>}
    {wanted && <p>Observed coverage {row.data}% · up to {wanted.projected}% with all requested facts.
      {!!wanted.machine?.length && ' Desk inputs still missing — ' + wanted.machine.join(', ')}
    </p>}
  </>;
}

export function RankingRuns({ data, onOpen, today }) {
  const [result, setResult] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const versions = data.versions ?? [], previous = versions.find(v => v.run !== data.run);
  const [start, setStart] = useState(''), from = start || previous?.run;
  const stale = data.rows.filter(row => row.support?.closeDay !== data.day);
  const silent = data.rows.filter(row => row.support?.support === 'No matching headlines');
  async function compare() {
    setBusy(true); setError('');
    try {
      const [old, current] = await Promise.all([from, data.run].map(run => call('GET', '/ranking/snapshot?run=' + encodeURIComponent(run))));
      const before = new Map([...old.rows, ...old.funds].map(row => [row.id, row]));
      const after = new Map([...current.rows, ...current.funds].map(row => [row.id, row]));
      const changes = [...new Set([...before.keys(), ...after.keys()])].flatMap(id => {
        const a = before.get(id), b = after.get(id);
        const fields = new Map(a?.measures.map(m => [m.name, m.value]) ?? []);
        const changed = b?.measures.filter(m => fields.get(m.name) !== m.value).map(m => m.name) ?? [];
        if (!changed.length && measure(a) === measure(b) && a?.support?.closeDay === b?.support?.closeDay) return [];
        return [{ id, symbol: (b ?? a).symbol, from: measure(a), to: measure(b), reasons: changed.join(', ') || 'Place, session or configuration changed', present: !!b }];
      });
      setResult({ old, current, changes });
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'private-ranking-' + data.run + '.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const show = result?.current.run === data.run && result?.old.run === from;
  return <Box title="Ranking history">
    <Observation today={today} />
    <p>{versions.length} saved versions · {time(data.at)} · Run {data.run}</p>
    <p className={stale.length ? 'ms-warn' : 'ms-note'}>{stale.length} of {data.rows.length} shares without the expected close · {silent.length} without matching headlines.</p>
    {!!silent.length && <details><summary>Preview coverage without unsupported company tone</summary>
      <p>Scoring settings are unchanged. No matching story differs from a neutral observation.</p>
      {silent.map(row => <p key={row.id}>{row.symbol} · {row.data}% → {row.preview}%</p>)}
    </details>}
    {data.rows.some(row => !row.ranked && row.recent) && <details>
      <summary>Incomplete research · figure added within 30 days</summary>
      <p>Skipped in the first lookup list. Select a company to review any gaps manually.</p>
      {data.rows.filter(row => !row.ranked && row.recent).map(row => <p key={row.id}>
        <button type="button" onClick={() => onOpen(row.id)}>{row.symbol}</button> {row.data}% · {row.wanted.first.join(', ') || 'Waiting for Desk inputs'}
      </p>)}
    </details>}
    {previous && <div className="mb-tools"><label>Compare with <select value={from} onChange={e => setStart(e.target.value)}>
      {versions.filter(v => v.run !== data.run).map(v => <option value={v.run} key={v.run}>#{v.sequence} · {time(v.at)} · {v.trigger}</option>)}
    </select></label><button type="button" disabled={busy} onClick={compare}>Compare runs</button></div>}
    {error && <p className="ms-warn">{error}</p>}
    {show && <><p>{result.changes.length} names changed · <button type="button" onClick={save}>Export private comparison</button></p>
      <div className="mb-short">{result.changes.map(change => <p key={change.id}>
        {change.present ? <button type="button" onClick={() => onOpen(change.id)}>{change.symbol}</button> : change.symbol}
        {' '}{change.from} → {change.to} · {change.reasons}
      </p>)}</div></>}
  </Box>;
}
