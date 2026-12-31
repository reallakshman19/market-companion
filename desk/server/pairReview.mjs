import { units, metrics } from './ideaEvidence.mjs';

function ensure(ok) { if(!ok) throw Error('Incomplete or inconsistent model response'); }
// Generated interpretations do not establish an allegation. Drop unsupported
// sensitive topics and any sentence cut off by the generation limit.
export function rationale(text,row,strict=false,contextual=Boolean(row.reconciliation)) {
  ensure(typeof text==='string' && text.length>0 && text.length<=1000);
  const sentences=text.replace(/\s+/g,' ').trim().match(/[^.!?]+[.!?]+/g)??[];
  // Keep factual numbers in the checked evidence, separate from generated interpretation.
  const corpus=row.primary.sources.map(s=>s.text).join(' ').toLowerCase();
  const terms=/revenue recognition|accounting (?:fraud|irregularities)|insolvency|manipulation|restatement|regulatory breach|litigation|misconduct|leverage|default|fraud|lawsuit|misstatement|investigation|bankruptcy|money laundering/gi;
  const removed=[];
  const vetted=sentences.filter(s=>{
    // Keep financial leverage guarded. In phrases like "leverage their
    // technology" the verb means use, not borrow. Only mask this occurrence
    // for the term check. The recorded and displayed text stay unchanged.
    const scan=contextual?s.replace(/\bleverage\s+(?:(?:the|our|its|their|these|those|existing|new|acquired|digital|technical)\s+){0,3}(?:technology|technologies|skills|expertise|capabilities|platforms?|tools?|software|experience)\b/gi,' '):s;
    const missing=(scan.match(terms)??[]).filter(t=>!corpus.includes(t.toLowerCase()));
    if(strict) {
      // A percentage change in collections cannot establish financial distress.
      // Likewise a tax movement or security allotment alone cannot establish recurring earnings.
      const highImpact=/liquidity|cash[- ]flow (?:issue|problem|crisis|shortfall|concern|risk|strain)|cash crunch|financial distress|solvency|capital infusion|funding gap|debt burden|cash burn/gi;
      for(const term of s.match(highImpact)??[]) if(!corpus.includes(term.toLowerCase())) missing.push(term);
      if(/tax rate.*sustainable earnings/i.test(s) || (Number.isFinite(row.data.pe) && /(?:lack of|missing|unavailable) p\/e/i.test(s))) missing.push('unsupported inference');
      if(/^(?:if no (?:further|such)|observable evidence:\s*detailed financial analysis|\(?note:)/i.test(s.trim())) return false;
    }
    removed.push(...missing);
    return !missing.length;
  });
  const clean=vetted.map(s=>s.trim()).filter(s=>s.length>24 &&
    !/\d|[%₹$<>]|https?:|buy |sell |target price|guaranteed|^[-*#]|cite|instruction/i.test(s));
  return {analysis:clean.slice(0,2).join(' ')||null,filtered:removed.length,
    clipped:!/[.!?]$/.test(text.trim())};
}
export function assess(rows,request,answer) {
  const {cases,votes}=answer;
  ensure(request.cases.length===rows.length && cases && Object.keys(cases).length===rows.length &&
    votes?.length===request.comparisons.length && votes.every(Number.isFinite));
  const ballot=request.comparisons.map(({left,right},i)=>({left,right,gap:votes[i]}));
  const reviews=rows.map(row=>{
    const {symbol,primary,data}=row;
    const {analysis,filtered,clipped}=rationale(cases[symbol],row);
    const wins=[],losses=[],split=[];
    for(const b of ballot.filter(v=>v.left===symbol)) {
      const reverse=ballot.find(v=>v.left===b.right&&v.right===symbol);
      ensure(reverse&&!row.blocks.length);
      if(b.gap>0 && reverse.gap<0) wins.push(b.right);
      else if(b.gap<0 && reverse.gap>0) losses.push(b.right);
      else split.push(b.right);
    }
    const conditions=[];
    if(data.cash<100 && row.cashPeriod===row.latest && data.ar>data.sales)
      conditions.push('Operating cash trails profit and receivables outgrew sales');
    if(data.profit!=null && data.profit<=0) conditions.push('Owner earnings failed to grow');
    if(primary.errors.length || primary.sources.some(x=>!x.sha256)) conditions.push('Partial evidence coverage');
    if(losses.length || split.length) conditions.push('Peer comparisons were mixed');
    if(!analysis) conditions.push('Generated explanation failed validation');
    const decision=row.blocks.length?'withheld':!analysis||!wins.length||losses.length>wins.length?'pass':
      conditions.length?'conditional watch':'research';
    return {symbol,analysis,filtered,clipped,wins,losses,split,conditions,decision};
  });
  const shortlist=reviews.filter(r=>['conditional watch','research'].includes(r.decision))
    .sort((a,b)=>Number(b.decision==='research')-Number(a.decision==='research')||b.wins.length-a.wins.length||
      a.losses.length-b.losses.length||a.symbol.localeCompare(b.symbol));
  for(const other of shortlist.slice(3)) other.decision='reserve';
  const find=s=>rows.find(r=>r.symbol===s);
  const decisions=shortlist.slice(0,3).map(r=>{
    const row=find(r.symbol);
    const order=['cash','op','pe','change','sales','profit'];
    const edge=order.map(k=>row.edges.find(e=>e.key===k && r.wins.includes(e.peer))).find(Boolean);
    const peer=find(edge?.peer??r.wins[0]);
    const risk=row.risks.find(x=>['cash','earnings','collections'].includes(x.key))??row.risks[0];
    ensure(peer && !peer.blocks.length && risk && row.latest===peer.latest);
    const show=n=>n.toFixed(2)+units(edge.key);
    const comparison=edge?metrics[edge.key]+' '+show(edge.value)+' versus '+peer.symbol+' '+show(edge.other)+'.':
      'Both presentations favored '+r.symbol+' over '+peer.symbol+'.';
    return {...r,peer:peer.symbol,comparison,why:edge?.key??'paired preference',warning:risk.key,
      risk:risk.text,review:risk.review,packet:row.packet,peerPacket:peer.packet,
      citations:row.primary.sources.map(s=>s.id),peerCitations:peer.primary.sources.map(s=>s.id)};
  });
  return {reviews,decisions,ballot};
}
