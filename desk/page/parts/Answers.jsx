import React, { useState } from 'react';
import { reload, send, useData } from '../client.js';
import { useMarketB } from '../context.js';
import { EVENING, LOOKUP, setupFor, TOP3, withoutSheet } from '../../../shared/vault/kit.js';
import { formatDay, formatNumber, formatSigned, NONE } from '../format.js';
import { Box } from '../ui/Box.jsx';
import { Loaded, Problem, Quiet } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';

const PATH = '/answers';
/** A text to paste elsewhere. Where the browser refuses to copy, it is shown instead. */
function CopyText({ label, text }) {
  const [state, setState] = useState(null), copy = async () => { const words = typeof text === 'function' ? await text() : text; try { await navigator.clipboard.writeText(words); setState({ done: true }); } catch { setState({ words }); } };
  return <><button type="button" onClick={() => copy().catch(error => setState({ words: error.message }))}>{label}</button>{state?.done && <span role="status">Copied</span>}{state?.words && <textarea readOnly rows={8} aria-label={label} value={state.words} />}</>;
}
function Kit() {
  const vault = useData('/vault', { on: 'vault' });
  return <Box title="Texts for your assistant"><ul className="mb-waits">
    <li>Once, into the instructions of a project in Claude or ChatGPT: <CopyText label="Copy the instructions" text={setupFor(vault.data?.sheet)} /></li>
    <li>The question for the top 3: <CopyText label="Copy the question" text={TOP3} /></li>
    <li>For a daily task that fills in missing company figures, three companies a day: <CopyText label="Copy the look-up task" text={LOOKUP} /></li>
    <li>For a scheduled task that reads your mails: <CopyText label="Copy the evening task" text={EVENING} /></li>
    <li>Without the sheet, for any assistant: <CopyText label="Copy question and data" text={async () => { const data = await send('/ranking/run', {}), by = new Map(data.rows.map(row => [row.id, row])); return `${TOP3.split('?')[0]}?\n\n${withoutSheet({ day: data.day, run: data.run, weights: data.weights, buy: data.rows.filter(row => row.ranked).slice(0, 12), held: [...by.values()].filter(row => row.held), facts: data.facts })}`; }} /></li></ul>
    <p className="ms-source">None of these texts names an amount. The last one names the companies you hold. An assistant that opens your sheet sees all of it.</p></Box>;
}
function Paste() {
  const [text, setText] = useState(''), [by, setBy] = useState('Claude'), [problem, setProblem] = useState(null), [done, setDone] = useState(null);
  return <Box title="Check an answer without the sheet"><form className="mb-form" onSubmit={event => { event.preventDefault(); send(PATH, { text, by }).then(result => { setDone(result); setText(''); setProblem(null); reload(PATH); }, error => { setProblem(error); setDone(null); }); }}>
    <label>From <select value={by} onChange={event => setBy(event.target.value)}><option>Claude</option><option>ChatGPT</option><option>Another assistant</option></select></label><label className="mb-wide">Its answer <textarea required rows={5} value={text} onChange={event => setText(event.target.value)} placeholder="buy | INFY | 74 | 56 | 18 | … | … | …" /></label>
    {problem && <Problem error={problem} />}{done && <p role="status">{done.bad ? `${done.bad} of ${done.count} have a problem. See above.` : 'Every figure has a record.'}</p>}<div className="mb-tools"><button type="submit">Check it</button></div></form></Box>;
}
const Verdict = ({ row }) => (row.state === 'good' ? <span className="mb-good">All figures have a record</span> : <span className="mb-bad">{row.problems.join('. ')}</span>);
function Group({ group }) {
  const { now } = useMarketB();
  return <Box title={`${formatDay(group.asked, now)}, ${group.by || 'assistant'}`}><p>{group.question}</p>{group.rows.map(row => <p key={row.id}>{row.symbol} · {row.run || 'Legacy answer'} · {row.problems.join(' · ') || 'Checked against cited records'}</p>)}<p className={group.bad ? 'ms-warn' : 'ms-note'}>{group.bad ? `${group.bad} of ${group.rows.length} names have a problem. Don't rely on those.` : `All ${formatNumber(group.figures, 0)} figures have a record.`}</p>
    <Table label={`Answer of ${group.asked}`} file={`answer-${group.asked}`} rows={group.rows.map(row => ({ ...row, key: row.id }))} toneOf={row => (row.state === 'bad' ? 'notice' : undefined)} columns={[{ id: 'side', label: 'What', kind: 'text', get: row => row.side }, { id: 'symbol', label: 'Name', kind: 'text', get: row => row.symbol }, { id: 'points', label: 'Points', kind: 'number', digits: 0, get: row => (row.points === '' ? null : Number(row.points)) }, { id: 'stored', label: 'Stored', kind: 'number', digits: 0, get: row => (row.stored === '' ? null : Number(row.stored)) }, { id: 'web', label: 'Web', kind: 'number', digits: 0, get: row => (row.web === '' ? null : Number(row.web)) }, { id: 'for', label: 'For', kind: 'text', get: row => row.for }, { id: 'against', label: 'Against', kind: 'text', get: row => row.against }, { id: 'state', label: 'Check', kind: 'text', get: row => (row.state === 'good' ? 'good' : row.problems.join('. ')), render: row => <Verdict row={row} /> }]} />
    <div className="mb-tools"><button type="button" onClick={() => Promise.all(group.rows.map(row => send('/answers/check', { id: row.id }))).then(() => reload(PATH))}>Check against today&apos;s data</button></div></Box>;
}
function Followed({ data }) {
  const { now } = useMarketB(), spans = data.spans ?? [];
  return <Box title="Suggestions against NIFTY 50">
    <p>Next trading close after capture · price return only · first saved formula run each month. {data.empty?.length ?? 0} monthly runs with no buy.</p>
    {!!data.rows?.length && <details><summary>Decision dates and benchmark prices</summary>
      <p>Dates use YYYYMMDD. Asset and index prices must both exist for the same sessions. Positive excess favors the recorded direction.</p>
      <div className="mb-short">{data.rows.map(row => <section key={row.id + row.run}>
        <strong>{row.symbol} · {row.side} · {row.by}</strong>
        <p>Captured {new Date(row.captured).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · {row.run}</p>
        {row.periods.map(p => <p key={p.months}>{p.months}m · {row.start} → {p.end} · {p.status}
          {p.missing.length > 0 && ' · missing ' + p.missing.join(', ')}
          {p.move && ' · asset ' + p.closes[0].join(' → ') + ' · NIFTY ' + p.closes[1].join(' → ') + ' · ' + p.excess.toFixed(2) + ' pp'}
        </p>)}
      </section>)}</div>
    </details>}
    {data.empty?.map(item => <p key={item.run}>{item.day} · no eligible buys at {item.floor}</p>)}
    {data.score?.map(group => <details key={group.by}><summary>{group.by} · outcome counts</summary>
      {group.spans.map((part, i) => <p key={spans[i]}>{spans[i]} · {part.count} measured · {part.pending} pending · {part.missing} missing</p>)}
    </details>)}{data.score?.length ? <><Table label="By assistant" file="answers-score" rows={data.score.map(row => ({ ...row, key: row.by }))} columns={[{ id: 'by', label: 'From', kind: 'text', get: row => row.by }, { id: 'count', label: 'Suggestions', kind: 'number', digits: 0, get: row => row.count }, ...spans.map((name, at) => ({ id: 'span' + at, label: `After ${name}`, kind: 'text', get: row => (row.spans[at].count ? `${row.spans[at].hits} of ${row.spans[at].count} ahead, ${formatSigned(row.spans[at].ahead, 1)} points on average` : NONE) }))]} />
    {data.rows?.length > 0 && <Table label="Each suggestion" file="answers-followed" rows={data.rows.map(row => ({ ...row, key: row.id }))} columns={[{ id: 'asked', label: 'Date', kind: 'text', get: row => row.asked, render: row => formatDay(row.asked, now) }, { id: 'by', label: 'From', kind: 'text', get: row => row.by }, { id: 'side', label: 'What', kind: 'text', get: row => row.side }, { id: 'symbol', label: 'Name', kind: 'text', get: row => row.symbol }, ...spans.map((name, at) => ({ id: 'span' + at, label: `${name}: share, NIFTY 50`, kind: 'text', get: row => (row.moves[at] ? `${formatSigned(row.moves[at].own, 1)}%, ${formatSigned(row.moves[at].index, 1)}%` : row.periods[at].missing.join(', ') || 'Pending to ' + row.periods[at].end) }))]} />}
    <p className="ms-source">Prices come from this PC&apos;s own history. A sale is ahead when the share did worse than the index. Answers with a problem don&apos;t count. A few suggestions prove nothing: look again after twenty or more.</p></> : <Quiet>The first comparison comes a month after the first suggestion.</Quiet>}</Box>;
}
export function Answers() {
  const state = useData(PATH, { on: 'answers' });
  return <div className="ms-stack"><Loaded state={state} what="the answers">{data => <>{data.groups.length ? data.groups.slice(0, 10).map(group => <Group key={group.id} group={group} />) : <Box title="Answers"><Quiet>No answer yet. Ask an assistant that can open your sheet, or check one below.</Quiet></Box>}<Followed data={data} /></>}</Loaded><Kit /><Paste /></div>;
}
