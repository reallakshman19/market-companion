import { digest, PILOT, analysisLines, getPublic, parseStatement, catalogue } from './sources/filings.mjs';
import { readArchive, parseClose, marketUrl } from './evidence.mjs';
import { issuerMatches,capitalNotice,recover,bridgeAllowed } from './reconciliation.mjs';
import { addDays } from './clock.mjs';

export const hash=value=>digest(JSON.stringify(value));
const requireData=(ok,message)=>{if(!ok) throw Error(message);};
const growth=(now,was)=>Number.isFinite(now)&&was>0?100*(now/was-1):null;
const median=values=>{
  const sorted=values.slice().sort((a,b)=>a-b), i=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2;
};
const fmt=n=>n.toFixed(2);
const symbols=Object.keys(PILOT);
export function signature(rows) {
  if (rows.length!==symbols.length || rows.some((r,i)=>!r.ready || r.symbol!==symbols[i] || PILOT[r.symbol]!==r.isin ||
    !r.quote || r.quote.day!==rows[0].quote.day || r.cutoff!==rows[0].cutoff)) return null;
  return hash(rows.map(r=>[r.symbol,r.quote.day,r.quote.close,r.quote.hash,
    [...r.reports,...r.excluded].map(x=>[x.hash,x.end,x.seq,x.published])]));
}
export function actionUrl(symbol,end,day) {
  const date=s=>s.split('-').reverse().join('-');
  const start=addDays((Number(end.slice(0,4))-1)+end.slice(4),1);
  return 'https://www.nseindia.in/api/corporates-corporateActions?index=equities&symbol='+symbol+'&from_date='+date(start)+'&to_date='+date(day);
}
function analyze(store,r,action,repair,notice) {
  const {symbol,isin,quote,latest,annual}=r;
  const read=h=>{
    const bytes=readArchive(store,h);
    requireData(bytes,'Missing or damaged source for '+symbol);
    return bytes;
  };
  const prices=parseClose(read(quote.hash),quote.day);
  requireData(quote.source===marketUrl(quote.day) && prices[symbol]===quote.close,'Price mismatch for '+symbol);
  const entries=catalogue(symbol,JSON.parse(read(r.indexHash)),r.cutoff);
  requireData(entries.length===5 && entries[0].end===latest,'Filing index mismatch for '+symbol);
  const reports=r.reports.map(s=>{
    const e=entries.find(t=>t.end===s.end);
    requireData(e && e.seq===s.seq && e.xml===s.xml && e.page===s.page && e.published===s.published,'Revision mismatch for '+symbol);
    const raw=read(s.hash), verified=parseStatement(raw,r,e);
    requireData(hash({...verified,retrieved:s.retrieved})===hash(s),'Filing mismatch for '+symbol);
    return {...verified,extra:analysisLines(raw)};
  });
  const notes=[];
  const {reports:extra,unresolved}=repair?recover(r,entries,read,notes):{reports:[],unresolved:r.excluded};
  reports.push(...extra);
  reports.sort((a,b)=>b.end.localeCompare(a.end));
  const current=reports[0], prior=reports.find(x=>x.end===(Number(latest.slice(0,4))-1)+latest.slice(4));
  const fy=reports.find(x=>x.end===annual);
  requireData(current.end===latest && fy?.annualAudit==='Audited','Period mismatch for '+symbol);
  const half=reports.find(x=>['09','03'].includes(x.end.slice(5,7)));
  const cashPeriod=half.end, cashProfit=half.ytd.net_profit;
  const cash=cashProfit>0?100*half.flows.operating/cashProfit:null;
  const yrCash=fy.ytd.net_profit>0?100*fy.flows.operating/fy.ytd.net_profit:null;
  const margin=x=>x && Number.isFinite(x.extra.expenses) && Number.isFinite(x.extra.finance)
    ? 100*(1-(x.extra.expenses-x.extra.finance)/x.quarter.revenue):null;
  const op=margin(current),before=margin(prior);
  const sales=growth(current.quarter.revenue,prior?.quarter.revenue);
  const profit=growth(current.quarter.parent_profit,prior?.quarter.parent_profit);
  const change=op!==null && before!==null?op-before:null;
  const ar=growth(half.extra.receivables,reports.find(x=>x.end===(Number(cashPeriod.slice(0,4))-1)+cashPeriod.slice(4))?.extra.receivables);
  const blocks=unresolved.map(x=>x.end+' '+x.reason);
  if (!prior || reports.length!==5) blocks.push('Five comparable quarters required');
  if (action.items.some(a=>a.isin!==isin)) {
    if(repair && action.items.every(a=>issuerMatches(r,a.isin)))notes.push('Action feed uses legacy issuer ID '+action.items[0].isin+'. Equity remains '+isin+'.');
    else blocks.push('Action-feed ISIN needs reconciliation');
  }
  if(notice?.error)blocks.push(notice.error);
  // The September share base already reflects a completed earlier buyback.
  if (action.items.some(a=>{
    if (notice?.shares && r.symbol==='TECHM' && a.subject==='Bonus 1:1' && a.exDate==='30-Nov-2026') return false;
    if (/^buy.?back$/i.test(a.subject) && Date.parse(a.exDate)<Date.parse(latest)-90*86400000) return false;
    return !/dividend/i.test(a.subject) || /bonus|split|rights|merger|consolidation|buy.?back|capital reduction/i.test(a.subject);
  })) blocks.push('Capital event requires review');
  const {capital,face}=current.extra;
  const shares=capital>0 && face>0?capital/face:null;
  const recent=reports.slice(0,4);
  const totals=recent.map(x=>x.quarter.parent_profit);
  const summed=totals.every(Number.isFinite) && reports.length===5?totals.reduce((a,b)=>a+b,0):null;
  const bridge=latest===annual?fy.ytd.parent_profit:
    prior && [fy.ytd.parent_profit,current.ytd.parent_profit,prior.ytd.parent_profit].every(Number.isFinite)?
      fy.ytd.parent_profit+current.ytd.parent_profit-prior.ytd.parent_profit:null;
  const useBridge=repair && bridgeAllowed(symbol,reports,bridge,summed);
  const ttm=useBridge?bridge:summed;
  if(useBridge)notes.push('Quarter sum ₹'+fmt(summed)+' crore differs from the audited annual roll-forward ₹'+fmt(bridge)+' crore. Using the latter. Check the discrepancy before acting.');
  if (!(ttm>0 && bridge>0 && Math.abs(bridge-ttm)<=Math.max(1,0.0005*ttm))) blocks.push('Quarterly owner earnings do not reconcile');
  const implied=current.quarter.parent_profit/current.quarter['EPS - Basic'];
  if (!(shares>0 && implied>0 && Math.abs(shares/implied-1)<0.03)) blocks.push('Share basis needs review');
  if (![op,sales,profit,change,cash,yrCash].every(Number.isFinite)) blocks.push('Incomplete operating or cash comparison');
  if (!(current.quarter.parent_profit>0 && sales>0 && cash>0 && yrCash>0)) blocks.push('Positive quarterly earnings, sales growth and cash generation required');
  if (profit<=0 && change<0 && cash<100) (repair?notes:blocks).push('Earnings, margin and cash weakness');
  if(notice?.shares && (notice.face!==face || notice.shares<=shares))blocks.push('Inconsistent capital notice');
  if(notice?.shares)notes.push(notice.kind+' · using '+notice.shares+' crore shares after allotment instead of '+fmt(shares)+' crore at the quarter end.');
  const pe=blocks.length?null:quote.close*(notice?.shares??shares)/ttm;
  const data={sales,profit,op,change,cash,yrCash,ar,pe,ttm,bridge,shares};
  const large=['INFY','HCLTECH','TECHM','TCS','WIPRO'].includes(symbol);
  return {symbol,isin,large,latest,cashPeriod,annual,quote,packet:r.run,indexHash:r.indexHash,index:r.index,action,blocks,data,
    ...(repair?{reconciliation:{notes,notice,useBridge,summed,recovered:extra.length}}:{}),
    reports,excluded:unresolved,peers:[],edges:[],risks:[]};
}

export const metrics={sales:'Revenue growth',profit:'Parent earnings growth',op:'Operating margin',change:'Margin change',cash:'Operating cash / profit',pe:'Estimated trailing P/E'};
export const units=k=>k==='pe'?'×':k==='change'?' pp':'%';
export function compare(rows) {
  for (const r of rows) {
    if (r.blocks.length) continue;
    const d=r.data, peers=rows.filter(x=>x!==r && x.large===r.large && x.latest===r.latest && !x.blocks.length);
    if (!peers.length) continue;
    r.peers=peers.map(x=>x.symbol);
    const sorted=peers.slice().sort((a,b)=>a.data.pe-b.data.pe);
    const advantages=[];
    for (const key of Object.keys(metrics)) {
      // Keep the reported number visible but exclude distorted comparisons on either side.
      if (r.research?.distorted?.includes(key) || (key==='profit' && r.primary?.accounting.issues.length)) continue;
      const candidates=sorted.filter(x=>!x.research?.distorted?.includes(key) && !(key==='profit' && x.primary?.accounting.issues.length) &&(key!=='cash'||r.cashPeriod===x.cashPeriod) &&
        (key==='pe'?x.data[key]-d[key]:d[key]-x.data[key])>0.1);
      if (!candidates.length || d[key]<=0) continue;
      const peer=candidates.sort((a,b)=>Math.abs(d[key]-a.data[key])-Math.abs(d[key]-b.data[key]))[0];
      advantages.push({key,peer:peer.symbol,value:d[key],other:peer.data[key]});
    }
    r.edges=advantages;
    d.medianPE=peers.length>=2?median(peers.map(p=>p.data.pe)):null;
    const risk=(key,text,review)=>r.risks.push({key,text,review});
    if (d.cash<100) risk('cash','Cash from operations covered only '+fmt(d.cash)+'% of group profit.','Check whether cumulative conversion recovers to 100% at the next cash statement.');
    if (d.change<0) risk('margin','Operating margin fell '+fmt(-d.change)+' percentage points year on year.','Revisit if the next quarter also shows declining margin.');
    if (d.ar!=null && r.cashPeriod===r.latest && d.ar>d.sales) risk('collections','Receivables rose '+fmt(d.ar)+'% versus sales growth of '+fmt(d.sales)+'%.','Look for receivables growth to slow below sales growth.');
    if (d.profit<d.sales) risk('earnings','Parent earnings growth of '+fmt(d.profit)+'% lagged sales growth of '+fmt(d.sales)+'%.','Check whether the gap closes in the next quarterly filing.');
    if (d.medianPE && d.pe>d.medianPE) risk('valuation','The estimated P/E is '+fmt(d.pe)+'× versus a peer median of '+fmt(d.medianPE)+'×.','Reassess the premium if earnings growth slows.');
    if (!r.risks.length) risk('downside','A 10% earnings decline at this price would raise estimated P/E to '+fmt(d.pe/0.9)+'×.','Recheck earnings after the next quarter. This is a scenario, not a forecast.');
  }
  for (const r of rows) {
    if (!r.blocks.length && !r.peers.length) r.blocks.push('No eligible same-period peer in this group');
    if (!r.reconciliation && !r.blocks.length && !r.edges.length) r.blocks.push('No positive comparative advantage');
  }
  return rows;
}

export async function makeInputs({rows,store,fetchImpl,clock,pace,signal,enrich,repair=false}) {
  const cards=[];
  for (const row of rows) {
    signal.throwIfAborted();
    await pace(400);
    const url=actionUrl(row.symbol,row.latest,row.quote.day);
    const bytes=await getPublic(url,fetchImpl);
    signal.throwIfAborted();
    const actions=JSON.parse(bytes);
    requireData(Array.isArray(actions) && actions.length>0 && actions.every(a=>a.symbol===row.symbol && a.series==='EQ' &&
      typeof a.subject==='string' && a.subject.length>0 && a.isin && a.exDate),'Action feed unavailable for '+row.symbol);
    const items=actions.map(({subject,exDate,isin})=>({subject,exDate,isin}));
    const action={url,hash:digest(bytes),items,retrieved:clock.now()};
    if (!store.doc('aiActions',action.hash)) store.putDoc('aiActions',action.hash,{raw:bytes.toString('base64')});
    const notice=repair?await capitalNotice(row,{store,fetchImpl,pace,signal,cutoff:row.cutoff}):null;
    cards.push(analyze(store,row,action,repair,notice));
  }
  if (enrich) await enrich(cards,{store,fetchImpl,pace,signal,cutoff:rows[0].cutoff});
  return compare(cards);
}
