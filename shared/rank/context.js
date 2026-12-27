import {attribution} from './attribution.js';
// Triage only. Never promote a headline to verified financial evidence.
export function direction(title){
  const t=title.toLowerCase();
  const uncertain=/\?|stocks? to watch|stocks? in news|gainers and losers|price today|to consider|board meeting|dividend date|results date|passes away|dies at|obituary|technical analysis|record date|death of|chairman emeritus|tribute|remembering|ex-dividend|share price live|fd rates?|deposit rates?|appoints|new cfo|steps? down|resigns?|demerger|stock split|tweak|revises?|clarifies|stake sale|amalgamation|changes? in|allotment|raises? funds|expir(y|es)|price hike|hike prices|monthly update/.test(t);
  const down=/\b(falls?|falls? out|decline[sd]?|drop[sp]?|dips?|slips?|low|lows|plunges?|tumbles?|crash\w*|slides?|losers?|loses?|loss|weakness|underperform\w*|sell|selloff|downgrade\w*|slump\w*|down|cuts? target|bearish|penalt\w*|fine[sd]?|fraud|defaults?|disruption|outage|affected|fire|probe|irregularities|recall|cyber\w*|hack\w*|breach|threat\w*|warning|warns|hit by|delays?|shortfall|reject\w*|tax demand|gst demand|risk[s]?|under pressure|raids?|evasion|lawsuit|accident|suspends?|suspended)\b/.test(t);
  const up=/\b(wins?|bags?|secured?|secures|awarded|lands?)\b.*\b(deal|contracts?|orders?|project|bid)|\b(bullish|boost\w*|jump\w*|gain\w*|grows?|growth|rise[sn]?|rall\w*|rebound\w*|surge\w*|up|higher|record high|new high\w*|hits? high|soars?|zooms?|beats?|buys?|top picks?|upgrad\w*|outperform\w*|upsid\w*|approval|nod|clears?|launch\w*|expands?|expansion|partnership|partners?|collaborat\w*|ties up|joins hands|signs?|ink[s]?|bagged|turnaround|restores?|order win|raises? target|recommend\w*|optimis\w*|breakout|breakthrough|strong debut)\b/.test(t);
  if(uncertain||up===down)return 0;
  return up?1:-1;
}

export function quarterBridge(x){
  const q=x?.quarters;
  if(!Array.isArray(q)||q.length!==4)return null;
  const serial=q.map(r=>{
    if(!r||!/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(r.end)||r.end>x.day||
      !Number.isFinite(r.eps)||!/^https:\/\//.test(r.source)||r.currency!=='INR')return NaN;
    return Number(r.end.slice(0,4))*4+Number(r.end.slice(5,7))/3;
  });
  if(!serial.every((s,i)=>s===serial[0]+i))return null;
  const total=q.reduce((n,r)=>n+r.eps,0);
  return {rows:q,total,pe:total>0?x.price/total:null,gap:Number.isFinite(x.eps)?total-x.eps:null};
}

export function contextReview(p,r){
  const rows=r.events??[];
  if(!Array.isArray(rows))throw Error('Expected an events array');
  const seen=new Set();
  return rows.map(v=>{
    const event=p.news.find(n=>n.id===v?.id);
    if(!event||seen.has(v.id)||![-1,0,1].includes(v.direction)||typeof v.reason!=='string'||!v.reason.trim())
      throw Error('Check event ID, duplicate, direction or rationale');
    seen.add(v.id);
    const witness=typeof v.evidence==='string'&&v.evidence.trim()&&event.sources.find(s=>s.title?.includes(v.evidence));
    const scope=['issuer','sector','market','uncertain'].includes(v.impact);
    const linked=event.issuers?.includes(v.issuer)&&scope&&witness;
    const state=!linked?'Check issuer, scope or quotation':v.impact==='issuer'&&(event.relation==='Sector'||event.scope==='Market context'||(p.focus!=='Portfolio'&&p.focus!==v.issuer))?'Check direct impact':'Text linked · interpretation unverified';
    return [event.id,event.relation,event.signal,v.direction,v.reason,witness?.url??event.sources[0].url,
      String(v.issuer??''),String(v.impact??''),String(v.evidence??''),state];
  });
}

export function issuerMention(symbol,title){
  return !attribution(symbol,title).startsWith('Review');
}

export function reconcileEPS(company,bridge){
  const other=company?.comparison;
  if(!bridge||!Array.isArray(other)||other.length!==4)return null;
  const currency=other[0]?.currency;
  if(!['USD','INR'].includes(currency)||other.some((r,i)=>r?.end!==bridge.rows[i].end||
    r.currency!==currency||!Number.isFinite(r.eps)||!/^https:\/\/[^/ ]+\//.test(r.source)))return null;
  const total=other.reduce((s,x)=>s+x.eps,0);
  const same=currency==='INR';
  return {currency,total,pe:same&&total>0?company.price/total:null,delta:same?total-bridge.total:null,
    rows:other.map((r,i)=>[r.end,bridge.rows[i].eps,r.eps,same?+(r.eps-bridge.rows[i].eps).toFixed(6):null,r.source])};
}
