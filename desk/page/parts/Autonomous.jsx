import React, { useState } from 'react';
import { useData, send, reload } from '../client.js';
import { ThesisResults } from './ThesisResults.jsx';
import { Box } from '../ui/Box.jsx';
import { Problem } from '../ui/Parts.jsx';
import { formatNumber } from '../format.js';

const stamp = ms => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';
const n = (v, suffix = '') => (Number.isFinite(v) ? formatNumber(v, 2) + suffix : '—');
const Link = ({ href, children }) => <a target="_blank" rel="noreferrer" href={href}>{children}</a>;
function download(run) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'IT8-' + run.session + '-' + run.id.slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function Trace({ row }) {
  const { reports, data: d, quote, annual, cashPeriod } = row;
  const first = reports[0], old = reports.find(r => r.end === (Number(first.end.slice(0, 4)) - 1) + first.end.slice(4));
  const notice = row.reconciliation?.notice;
  const half = reports.find(r => r.end === cashPeriod);
  const formula = r => '(' + [r.quarter.revenue, r.extra.expenses, r.extra.finance].map(v => n(v)).reduce((s, v, i) => s + (i === 1 ? ' − ' : ' + ') + v) + ') / ' + n(r.quarter.revenue);
  return <details>
    <summary>{row.symbol} · {row.isin} · {row.latest} · {row.blocks.length ? 'Withheld' : 'Inspect figures'}</summary>
    {row.blocks.length > 0 && <p className="ms-note">{row.blocks.join(' · ')}</p>}
    <p>Consolidated · ₹ crore except share prices and face value. Growth compares the latest quarter with the same quarter a year earlier.</p>
    {old && <p>Revenue {n(old.quarter.revenue)} → {n(first.quarter.revenue)} ({n(d.sales, '%')}). Earnings attributable to owners {n(old.quarter.parent_profit)} → {n(first.quarter.parent_profit)} ({n(d.profit, '%')}).</p>}
    <p>Operating margin proxy = (sales − expenses + finance costs) / sales. {formula(first)} = {n(d.op, '%')}. {old && 'Prior year ' + formula(old) + '. Change ' + n(d.change, ' pp') + '.'}</p>
    <p>Operating cash / group profit through {cashPeriod} = {n(half.flows.operating)} / {n(half.ytd.net_profit)} = {n(d.cash, '%')}. Year ended {annual} = {n(d.yrCash, '%')}. Receivables growth {n(d.ar, '%')}.</p>
    {d.pe != null && <p>Estimated trailing P/E = ₹{n(quote.close)} × {notice?.shares ? notice.shares : '(' + n(first.extra.capital) + ' / ' + n(first.extra.face) + ')'} / {n(d.ttm)} = {n(d.pe, '×')}. {notice?.shares ? 'Shares use the subsequent allotment.' : 'Shares use period-end capital divided by face value.'} Four quarters of owner earnings sum to {n(row.reconciliation?.summed ?? d.ttm)}. Annual plus current year to date less the prior year to date gives {n(d.bridge)}. Peers {row.peers.join(', ')}. Median {n(d.medianPE, '×')}.</p>}
    {notice?.shares && <p><Link href={notice.url + '#page=1'}>{notice.kind} · {notice.published.slice(0,10)} · share count on page 1</Link></p>}
    <p><Link href={quote.source}>EQ close ₹{n(quote.close)} · {quote.day}</Link> · <Link href={row.action.url}>Corporate actions</Link> · <Link href={row.index}>Filing list</Link></p>
    {reports.map(r => <div key={r.seq}><Link href={r.page}>{r.end}{r.revision && ' revised'}</Link> · <Link href={r.xml}>XML</Link> · Published {r.published.slice(0,19).replace('T',' ')} IST · Owner earnings {n(r.quarter.parent_profit)}</div>)}
    <p className="ms-source">Filing contexts OneD for quarters, FourD for cumulative figures, OneI for balances. Full values and file hashes are in the saved run.</p>
  </details>;
}
function Tradeoff({ row, peer }) {
  const captions = { pe: 'Estimated P/E', cash: 'Operating cash / profit', op: 'Operating margin', profit: 'Parent earnings growth', sales: 'Revenue growth' };
  const key = Object.keys(captions).find(k => (k === 'pe' ? row.data[k] - peer.data[k] : peer.data[k] - row.data[k]) > 0.1);
  if (!key) return null;
  const unit = key === 'pe' ? '×' : '%';
  return <p><b>Where {peer.symbol} leads</b> · {captions[key]} {n(peer.data[key], unit)} versus {n(row.data[key], unit)} for {row.symbol}.</p>;
}
function Disclosures({ row, idea }) {
  const a = row.research;
  if (!a) return null;
  const show = s => <p key={s.seq}>
    <strong>{s.kind}</strong> · {s.text}{' '}
    <span className="ms-source">{s.published.slice(0,10)} · {s.pages.length ? s.pages.map(([p]) =>
      <Link key={p} href={s.url + '#page=' + p}>p. {p} </Link>) : <Link href={s.url}>NSE</Link>}</span>
  </p>;
  return <>
    {a.mismatched && <p className="ms-note">Context only · NSE announcement and equity identifiers differ.</p>}
    {a.sources.slice(0,1).map(show)}
    <p><b>What challenges the case</b> · {a.caseText}</p>
    {a.accounting && <p><Link href={row.reports[0].page}>Filing · Note 6</Link> · {a.accounting}</p>}
    {a.distorted?.includes('profit') && <p className="ms-source">Profit growth excluded as a ranking argument for both sides of a comparison.</p>}
    {a.sources.slice(1).map(show)}
    <p><b>What would change the view</b> · {a.test}</p>
    {idea && <p className="ms-source">Raw model rank {idea.modelRank} · {idea.cautious ? 'Counterargument' : 'Supporting case'} · {idea.focus}</p>}
    <details>
      <summary>{a.count} NSE headlines · {a.flags.length} other flags</summary>
      <p>{a.method} · <Link href={a.url}>Announcement index</Link>. Headline matches are prompts for review. A match alone does not confirm an event.</p>
      {a.flags.map(s => <p key={s.seq}>{s.published.slice(0,10)} · {s.type} · {s.url ? <Link href={s.url}>{s.category}</Link> : s.category} {a.pending.includes(s.seq) && ' · pending review'}</p>)}
    </details>
  </>;
}
function CompareRuns({ run }) {
  const pos = (names,s) => names.includes(s) ? '#' + (names.indexOf(s) + 1) : '—';
  return <details>
    <summary>Compare all eight with Phases 4 and 5</summary>
    <p>Earlier ranks use 30 Dec 2026 closes. Phase 4 was a one-off review of filings and selected disclosures. Its third idea was conditional. Phase 5 used financial comparisons. The model never sees earlier ranks. Phase 6 lists research ideas before conditional watches and preserves model order within each group.</p>
    <div style={{ overflowX: 'auto' }}><table>
      <thead><tr><th>Company</th><th>Phase 4</th><th>Phase 5</th><th>Phase 6 · {run.session}</th></tr></thead>
      <tbody>{run.rows.map(r => {
        const i = run.decisions.findIndex(d => d.symbol === r.symbol);
        return <tr key={r.symbol}><td>{r.symbol}</td>
          <td>{pos(['INFY','TCS','HCLTECH'],r.symbol)}</td><td>{pos(['HCLTECH','INFY','TCS'],r.symbol)}</td>
          <td>{i >= 0 ? '#' + (i+1) + ' · ' + run.decisions[i].decision : r.blocks.length ? 'Withheld' : 'Outside shortlist'}</td></tr>;
      })}</tbody>
    </table></div>
  </details>;
}
function PrimarySources({ row }) {
  const p = row.primary;
  return <details>
    <summary>{p.sources.length} source passages · {p.count} headlines screened</summary>
    {p.mismatch && <p className="ms-note">Issuer context only · security identifiers differ</p>}
    {p.sources.map(s => <div key={s.id} style={{ padding: '10px 0', borderBottom: '1px solid #819da644' }}>
      <Link href={s.url + (s.page ? '#page=' + s.page : '')}>{s.id} · {s.kind} {s.page ? '· p. ' + s.page : ''}</Link> · {s.published.slice(0,10)}
      {s.headline && <p className="ms-source">{s.headline}</p>}
      <p>{s.text}</p>
    </div>)}
    <p><Link href={p.url}>NSE index</Link> · {p.checks.length} PDF checks · {p.errors.length} unavailable</p>
    {p.warnings.map(w => <p key={w.seq}>{w.category} · {w.title}</p>)}
  </details>;
}
function PrimaryCase({ row, item }) {
  const q = row.primary.accounting;
  return <>
    {item.analysis && <p><strong>Model assessment</strong> · {item.analysis}</p>}
    {item.filtered > 0 && <p className="ms-note">A model statement lacked support in the selected passages and was removed.</p>}
    {item.clipped && <p className="ms-source">The model reached its output limit. Only complete sentences are shown.</p>}
    {item.conditions.length > 0 && <p className="ms-note">{item.conditions.join(' · ')}</p>}
    {row.blocks.length > 0 && <p className="ms-note">{row.blocks.join(' · ')}</p>}
    {q.issues.length > 0 && <p><b>Accounting check</b> · {q.issues.join('. ')}. {Number.isFinite(q.priorExceptional) && q.priorExceptional !== 0 ? 'Prior exceptional item ₹' + n(q.priorExceptional) + ' crore.' : ''}</p>}
    {!row.blocks.length && <p className="ms-source">Preferred to {item.wins.join(', ') || 'none'} · Behind {item.losses.join(', ') || 'none'} · Order-sensitive {item.split.join(', ') || 'none'}</p>}
    <PrimarySources row={row} />
    <Trace row={row} />
  </>;
}
function PrimaryResult({ run }) {
  const find = s => run.rows.find(r => r.symbol === s);
  const total = key => run.rows.reduce((v,r) => v + key(r.primary),0);
  const old = s => ({ INFY: '1 · research', HCLTECH: '2 · watch', WIPRO: 'Passed', TCS: 'Passed' }[s] || 'Withheld');
  const other = item => !run.decisions.some(d => d.symbol === item.symbol);
  return <>
    <p>{run.session} close · {run.rows.length} reviewed · {run.eligible} eligible · {run.decisions.length} research ideas</p>
    <p className="ms-source">{total(p=>p.count)} headlines · {total(p=>p.checks.length)} PDF checks · {run.ballot.length / 2} pairs tested twice · Cutoff {stamp(run.cutoff)}</p>
    <p className="ms-source">Model assessments are unverified interpretations. Open each source to check the claim. The app withholds companies with incomplete financial or identity checks.</p>
    {!run.decisions.length && <p className="ms-note">No case cleared the comparison and evidence checks. See all eight assessments below.</p>}
    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,310px),1fr))', gap:16 }}>
      {run.decisions.map((item,i) => {
        const row = find(item.symbol);
        return <article key={item.symbol} style={{ padding:18,border:'1px solid #809da660',borderRadius:12,lineHeight:1.65 }}>
          <span className="ms-source">{item.decision.toUpperCase()} · {i+1}</span>
          <h3 style={{ fontSize:20,margin:'6px 0' }}>{item.symbol} · ₹{n(row.quote.close)}</h3>
          <p>Estimated P/E {n(row.data.pe, '×')} · Cash / profit {n(row.data.cash, '%')}</p>
          <PrimaryCase row={row} item={item} />
          <p><b>Peer evidence</b> · {item.comparison}</p>
          <Tradeoff row={row} peer={find(item.peer)} />
          <p><b>Risk</b> · {item.risk}</p>
          <p><b>Next filing</b> · {item.review}</p>
        </article>;
      })}
    </div>
    <h3 style={{ marginTop:22 }}>All eight · compare with Phase 6</h3>
    <p className="ms-source">Phase 6 used prepared notes on 30 Dec 2026. Earlier labels are shown only for comparison. The model receives no prior ranks.</p>
    <div style={{ overflowX:'auto' }}><table><thead><tr>
      <th>Company</th><th>Phase 6</th><th>Phase 7 · {run.session}</th><th>Wins</th><th>Order-sensitive</th>
    </tr></thead><tbody>{run.reviews.map(x => <tr key={x.symbol}>
      <td>{x.symbol}</td><td>{old(x.symbol)}</td><td>{x.decision}</td><td>{x.wins.join(', ') || '—'}</td><td>{x.split.join(', ') || '—'}</td>
    </tr>)}</tbody></table></div>
    <h3>Outside the shortlist</h3>
    {run.reviews.filter(other).map(item => <details key={item.symbol} style={{ margin:'9px 0',lineHeight:1.55 }}>
      <summary>{item.symbol} · {item.decision} · Read assessment</summary>
      <PrimaryCase row={find(item.symbol)} item={item} />
    </details>)}
    <details><summary>How Phi compared the companies</summary>
      <p>The app extracts current-quarter passages and a separate exchange event. Management guidance is uncertain. The local model writes an assessment for every company and separately weighs eligible peers twice, reversing the order. A win requires the same preference both times. Unstable pairs give neither company a win.</p>
      <p>At least one win, no more losses than wins and a usable assessment are required. Weak collections, falling earnings, incomplete documents or mixed comparisons keep a name on watch. Research precedes watches. Within each group the app sorts by wins, fewer losses and then symbol, and shows up to three names.</p>
      <p>Peer figures and risk checks are calculated by the app. The model's exact reasons for a pairwise choice cannot be inferred from those figures. The saved run includes both prompts and preference margins.</p>
    </details>
    <p className="ms-source">{run.model} · {stamp(run.finished)} · {run.policy} · {run.id.slice(0,12)} · 12-month research only</p>
    <button type="button" onClick={() => download(run)}>Save run and evidence</button>
  </>;
}
function VerifiedCase({ record }) {
  if (!record) return <p className="ms-note">Withheld from the verified comparison.</p>;
  return <section>
    <h4>AI interpretation · {record.refs.join(' · ')}</h4>
    {record.opinions.map(o=><p key={o.question}><b>{o.question}</b> {o.interpretation}</p>)}
    <p><strong>Valuation</strong> · {record.memo.economics}</p>
    <p><strong>Counterargument</strong> · {record.memo.counter} {record.memo.risk && 'Review '+record.memo.risk+' below.'}</p>
    <p><strong>Business test</strong> · {record.memo.proof} {record.memo.main && 'See '+record.memo.main+' below.'}</p>
    {record.memo.drivers.map(x=><p key={x}>{x}</p>)}
    <p><strong>What to check next</strong> · {record.caveat} {record.test}</p>
    <details><summary>{record.claims.length} financial claims checked against dated evidence</summary>
      <p>Peer medians here use other verified companies reporting the same periods. The shortlist above uses the original size groups.</p>
      {record.claims.map(c=><p key={c.metric}>{c.label} · <b>{c.value}{c.unit}</b> · {c.period}
        {c.peer!=null && <> · {c.relation==='equal'?'equal to':c.relation} {c.peer}{c.unit} median of {c.peers.join(', ')}</>}</p>)}
      <p>Figures are calculated from the filings and close linked below. Management statements and AI interpretations remain subject to review.</p>
    </details>
  </section>;
}
function ComparisonCase({api,symbol}) {
  const r=api.pool.find(x=>x.symbol===symbol);
  if (!r) return <p className="ms-note">Insufficient verified evidence for comparison.</p>;
  return <section>
    <p><strong>Financial rank {api.financial.indexOf(symbol)+1} · Reviewed rank {api.ranking.indexOf(symbol)+1}</strong></p>
    {api.best===symbol && <p>Both reviews favored this company. Main driver · {api.driver||'no agreement'}. Main risk · {api.risk||'no agreement'}.</p>}
    {api.avoid===symbol && <p>Both reviews ranked this company last in the comparison group.</p>}
    {api.financial.indexOf(symbol)>=4 && <p>Outside the four-company model comparison.</p>}
    <p>Checks for the next filing · {r.caveat} {r.test}</p>
    <details><summary>Verified figures and reporting dates</summary>
      {r.claims.map(c=><p key={c.metric}>{c.label} · {c.value}{c.unit} · {c.period}
        {c.peer!=null && <> · {c.relation==='equal'?'equal to':c.relation} {c.peer}{c.unit} median of {c.peers.join(', ')}</>}</p>)}
    </details>
  </section>;
}
function ApiComparison({api}){
  return <section>
    <p><b>Experimental comparison</b> · The model reviews the four highest financial scores twice in reverse order. Both reviews must agree to move a company to the top or bottom. The financial and disclosure rules still determine research eligibility.</p>
    <p>Financial order · {api.financial.join(' → ')||'None'}</p>
    <p>After review · {api.ranking.join(' → ')||'None'}</p>
    {!api.votes.length ? <p>Four verified issuers are needed for comparison.</p> : <>
      <p><strong>Preferred · {api.best||'No agreement'}</strong> · Weakest · {api.avoid||'No agreement'}</p>
      {api.best && <p>Driver · {api.driver||'No agreement'} · Challenge · {api.risk||'No agreement'}</p>}
      {api.memo && <section>
        <h4>{api.memo.first} compared with {api.memo.second}</h4>
        <p>{api.best ? 'Both orders favored this lead.' : 'The preferred name was unstable. This lead follows the financial order after any agreed exclusion.'}</p>
        {api.memo.contrasts.map(c=><p key={c.label}><b>{c.label}</b> · {c.left} vs {c.right} · {c.period}</p>)}
        <p><b>Valuation check</b> · {api.memo.valuation}</p>
        <p><b>Test at the next filing</b> · {api.memo.check} {api.memo.caveat}</p>
        <p>Review {api.memo.first} passages {[api.memo.main,api.memo.conflict].filter(Boolean).join(' and ')} below. Figures and follow-up tests use the verified rules. The model selects the preferences and themes.</p>
      </section>}
      <details><summary>Examine both model responses</summary>
        {api.votes.map((v,i)=><p key={i}>Review {i+1} · {v.best} ahead, {v.avoid} last. Driver for {v.best} · {v.driver}. Challenge · {v.risk}.</p>)}
        <p>Each assessment used a different identifier for each company. A model judgment is a hypothesis. Open the filing passages and figures below to check it.</p>
      </details>
    </>}
  </section>;
}
function CriteriaResult({ run }) {
  const review = item => {
    const row = run.rows.find(r => r.symbol === item.symbol);
    const changed = item.stress.filter(t => t.changed);
    return <>
      <p>{item.reason}</p>
      {row.reconciliation?.notes.length > 0 && <details open={row.reconciliation.useBridge}>
        <summary>How the filings were reconciled</summary>
        {row.reconciliation.notes.map(t => <p key={t}>{t}</p>)}
        <p className="ms-source">The original filing stays unchanged. A conflict between quarterly and annual figures limits an idea to a watch. See the filing links below.</p>
      </details>}
      {item.conditions.length > 0 && <p className="ms-note">{item.conditions.join(' · ')}</p>}
      {item.checks.length > 0 && <>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))' }}>
          {item.checks.map(c => <div key={c.key} style={{ padding: 12, background: '#668a9612', borderRadius: 8 }}>
            <div className="ms-source">{c.pass ? 'MET' : 'MISSED'} · {c.label}</div>
            <strong style={{ fontSize: 19 }}>{n(c.actual,c.unit)}</strong> · rule {c.operator} {n(c.threshold,c.unit)}
            <div className="ms-source">{c.basis}</div>
          </div>)}
        </div>
        <p>Financial screen · {item.tier} against {item.peers.join(', ')}. {changed.length} of {item.stress.length} changes alter the screen.</p>
        {changed.map(t => <p className="ms-note" key={t.label}>{t.label} → {t.tier}</p>)}
        <details><summary>All sensitivity tests</summary>
          <p>Each scenario changes one input or removes one peer. The model and disclosure checks are held apart from these tests.</p>
          {item.stress.map(t => <p key={t.label}>{t.label} → {t.tier}</p>)}
        </details>
      </>}
      {run.verified && <VerifiedCase record={run.verified.reviews.find(r=>r.symbol===item.symbol)} />}
      {run.api && <ComparisonCase api={run.api} symbol={item.symbol} />}
      {!run.verified && !run.api && <><p><b>AI business case</b> · {item.analysis || 'No usable assessment'}</p>
      <p><b>AI challenge or follow-up</b> · {item.challenge || 'No usable challenge'}</p></>}
      {(item.filtered > 0 || item.clipped) && <p className="ms-source">The app removed unsupported claims or incomplete sentences. A follow-up question alone gives no evidence of trouble.</p>}
      {row.primary.accounting.issues.map(t => <p key={t}><b>Accounting check</b> · {t}</p>)}
      {row.risks.map(r => <p key={r.key}><b>Risk</b> · {r.text} <b>Next check</b> · {r.review}</p>)}
      <PrimarySources row={row} />
      <Trace row={row} />
    </>;
  };
  const other = run.reviews.filter(r => !run.decisions.some(d => d.symbol === r.symbol));
  return <>
    <p><strong>{run.session} close</strong> · {run.rows.length} reviewed · {run.eligible} eligible · {run.decisions.length} shortlisted</p>
    <p className="ms-source">12-month research · Evidence through {stamp(run.cutoff)} · {run.rows.reduce((a,r) => a+r.primary.count,0)} headlines screened</p>
    {run.api ? <ApiComparison api={run.api} /> : run.verified ? <><p>Verified analyst · Financial and disclosure rules determine the shortlist. Phi weighs the evidence for demand and earnings risk twice with the choices reversed. Only consistent answers affect the experimental ranking.</p>
      <details><summary>Compare rankings on the same eligible companies</summary>
        <p>Financial screen · {run.verified.financial.join(' → ') || 'None'}</p>
        <p>With AI · {run.verified.assisted.join(' → ') || 'None'}</p>
        <p>These research rankings include companies outside the shortlist. Financial ranks weight profit growth before exceptional items, cash conversion, operating margin and lower P/E equally. The experimental version adds a fifth factor for the two model judgments. An inconsistent answer has neutral weight.</p>
      </details></> : <p>Two separate prompts ask the same local model for a case and a challenge. These are unverified interpretations of the linked passages. Financial and evidence checks determine the shortlist.</p>}
    {!run.decisions.length && <p className="ms-note">No company cleared the checks.</p>}
    {run.decisions.map((item,i) => <article key={item.symbol} style={{ padding: 16, border: '1px solid #809da660', borderRadius: 12, marginBottom: 14, lineHeight: 1.55 }}>
      <span className="ms-source">{i+1} · {item.decision.toUpperCase()}</span>
      <h3 style={{ fontSize: 22, margin: '6px 0' }}>{item.symbol} · ₹{n(run.rows.find(r => r.symbol === item.symbol).quote.close)}</h3>
      {review(item)}
    </article>)}
    <h3>Other companies</h3>
    {other.map(r => <details key={r.symbol} style={{ padding: '7px 0' }}>
      <summary><b>{r.symbol}</b> · {r.decision === 'pass' ? 'Outside shortlist' : r.decision} · {r.checks.length ? r.checks.filter(c=>c.pass).length + ' of 4 checks met' : r.reason.split(' · ')[0]}</summary>
      {review(r)}
    </details>)}
    <details><summary>How the decision works</summary>
      <p>After the initial eligibility checks, each company needs two other eligible peers of similar size with matching reporting periods. The company is excluded from its own peer medians. All four tests must hold for research. One failure with positive adjusted pre-tax growth allows a conditional watch.</p>
      <p>Weak collections, declining or flat owner profit or incomplete PDF coverage can reduce research to a watch. Disputed identities, missing evidence or unusable assessments can block a name. A watch needs the failed test or warning resolved at the next review.</p>
      <p>Research comes first, then watches. Ties favour fewer changes under stress, then the larger percentage gap to the peer P/E relative to the current multiple, then alphabetical order. Only the first three appear. These thresholds are judgement calls. They do not predict returns.</p>
    </details>
    <p className="ms-source">{run.model} · {stamp(run.finished)} · {run.policy} · {run.id.slice(0,12)}</p>
    <button type="button" onClick={() => download(run)}>Save run and evidence</button>
  </>;
}
function Result({ run }) {
  if (run.theses) return <><ThesisResults run={run} /><button type="button" onClick={() => download(run)}>Save theses and evidence</button></>;
  if (['it8-criteria-v1','it8-reconciled-v1','it8-verified-v1','it8-api-v1'].includes(run.policy)) return <CriteriaResult run={run} />;
  if (run.reviews) return <PrimaryResult run={run} />;
  const contextual = Boolean(run.rows[0]?.research);
  const find = s => run.rows.find(r => r.symbol === s);
  return <>
    <p>{run.session} close · 12 months · {run.rows.length} reviewed · {run.eligible} eligible · {run.decisions.length} research ideas</p>
    {contextual && <>
      <p className="ms-source">{run.rows.reduce((v,r) => v+r.research.count,0)} headlines screened · {run.rows.reduce((v,r) => v+r.research.sources.filter(s=>s.sha256).length,0)} PDF references · Evidence through {stamp(run.cutoff)}</p>
      <CompareRuns run={run} />
    </>}
    {!run.decisions.length && <p className="ms-note">{run.reply.answer === 'PASS' ? 'The model passed on all eligible names.' : 'No qualifying ideas in this run.'}</p>}
    {run.reply.answer.endsWith('; PASS') && <p>The model passed on the remaining slots.</p>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,285px),1fr))', gap: 14 }}>
      {run.decisions.map((idea, i) => {
        const row = find(idea.symbol);
        return <article key={idea.symbol} style={{ padding: 14, border: '1px solid #809da650', borderRadius: 10 }}>
          <h3>{i + 1} · {row.symbol} &nbsp; ₹{n(row.quote.close)}</h3>
          <p className="ms-source">P/E ≈ {n(row.data.pe, '×')} · Margin {n(row.data.op, '%')} · Cash / profit {n(row.data.cash, '%')}</p>
          {contextual && <p className={idea.conditions.length ? 'ms-note' : 'ms-source'}><b>{idea.decision.toUpperCase()}</b> {idea.conditions.join(' · ')}</p>}
          <p><b>Why over {idea.peer}?</b> {idea.comparison} {idea.rationale}</p>
          <Tradeoff row={row} peer={find(idea.peer)} />
          <Disclosures row={row} idea={idea} />
          {contextual && <details><summary>Countercase · {idea.peer}</summary><Disclosures row={find(idea.peer)} /></details>}
          <p><b>Risk</b> · {idea.risk}</p><p><b>Next check</b> · {idea.review}</p>
          {row.risks.length > 1 && <details><summary>Other warning signs</summary>{row.risks.filter(r => r.key !== idea.warning).map(r => <p key={r.key}>{r.text}</p>)}</details>}
          <Trace row={row} /><Trace row={find(idea.peer)} />
        </article>;
      })}
    </div>
    <details><summary>All eight companies, other risks and exclusions</summary>
      {run.rows.map(row => <section key={row.symbol}>
        {contextual && <details><summary>{row.symbol} · Commentary, corporate events and risks</summary><Disclosures row={row} /></details>}
        <Trace row={row} />
        {!row.blocks.length && <p>{run.decisions.some(d => d.symbol === row.symbol) ? 'Shortlisted' : 'Eligible, outside this shortlist'} · {row.risks.map(r => r.text).join(' ')}</p>}
      </section>)}
    </details>
    <details><summary>How this shortlist was produced</summary>
      <p>Largest providers and smaller firms are compared in separate groups. The model receives eight company summaries. Eligibility requires a matching reporting period, a comparable peer, reconciled earnings and a positive operating or valuation comparison. It can pass on further suggestions. The app withholds the list if no name qualifies.</p>
      <p>The app pairs each selected metric with the nearest peer it beats by more than 0.1. It renders the rationale and review checks from supported metrics. {contextual ? 'The model weighs page-checked notes and chooses the supporting case or the counterargument. The app supplies the explanations and checks. A conditional watch signals unresolved risks. Newer quarters use limited automatic excerpts until reviewed. Only selected PDFs are read. Management expectations can be wrong.' : 'This historical model used financial comparisons only.'}</p>
      <p>Local model output · <code>{run.reply.answer}</code></p>
    </details>
    <p className="ms-source">Generated {stamp(run.finished)} · {run.policy} · {run.id.slice(0, 12)} · Unreviewed. Check announcements and share changes before use.</p>
    <button type="button" onClick={() => download(run)}>Save run and evidence</button>
  </>;
}
export function Autonomous() {
  const [id, select] = useState(''), [problem, setProblem] = useState(null);
  const live = useData('/ideas', { on: 'ideas evidence', every: 30000 });
  const archived = useData(id ? '/ideas/' + id : null);
  const data = live.data;
  if (live.error) return <Problem error={live.error} />;
  if (!data?.enabled) return null;
  const run = id ? (archived.data?.id === id ? archived.data : null) : data.ready ? data.run : null;
  const check = async () => {
    try { setProblem(null); await send('/ideas/run'); reload('/ideas'); }
    catch (error) { setProblem(error); }
  };
  return <Box title="AI research · IT services">
    <p className="ms-source">{data.model} · Research with company filings, peer checks and risk evidence. No orders.</p>
    <div className="mb-tools">
      <label>Analysis <select value={id} onChange={e => select(e.target.value)}>
        <option value="">Current</option>{data.history.map(r => <option key={r.id} value={r.id}>{stamp(r.t)} · {r.id.slice(0, 8)}</option>)}
      </select></label>
      <button type="button" onClick={check} disabled={data.working}>Check for changes</button>
    </div>
    {id && <p className="ms-note">Historical snapshot. Prices and filings may have changed.</p>}
    {!id && !data.ready && <p role="status">{data.progress || data.error || 'Waiting for a verified NSE refresh.'} {data.retry && !data.working ? 'Retry ' + stamp(data.retry) : ''}</p>}
    {(problem || archived.error) && <Problem error={problem || archived.error} />}
    {run && <Result run={run} />}
  </Box>;
}
