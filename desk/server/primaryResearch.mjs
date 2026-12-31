import { newsUrl,parseNews,alertType,saveBytes,document } from './newsFeed.mjs';
import { getPublic } from './sources/filings.mjs';
import { hash } from './ideaEvidence.mjs';
import { issuerMatches } from './reconciliation.mjs';
import { addDays } from './clock.mjs';

const tag=x=>x.category+' '+x.title;
const clean=t=>t.replace(/\s+/g,' ').trim();
const safe=t=>!/<\||ignore (previous|all|the above)|system prompt|assistant:|follow these instructions|override instructions/i.test(t);

function periodMatches(text,end) {
  const [year,month,day]=end.split('-').map(Number);
  const fy=year+Number(month>3), q=month===3?4:month/3-1;
  const name=new Date(end+'T00:00Z').toLocaleString('en-US',{month:'long',timeZone:'UTC'});
  const normal=text.replace(/[’'\s_-]/g,'').toLowerCase();
  return ['q'+q+'fy'+fy,'q'+q+'fy'+String(fy).slice(-2),name+day+','+year,day+name+year,
    '/quarterlyresults/'+(fy-1)+fy+'/q'+q+'.'].some(k=>normal.includes(k.toLowerCase()));
}
const topics=[
  ['outlook',/guidance|guiding for|we (?:expect|anticipate)|our outlook/i],
  ['demand',/bookings|order (book|inflow|intake)|large deals|deal wins|\bTCV\b|contract value/i],
  ['currency',/constant currency|organic (growth|revenue)/i],
  ['caution',/challeng|weakness|declin|slowdown|one.time|slipp|delay|pressure|exceptional|headwind|furlough/i],
];
function sentences(pages) {
  const out=[];
  for(const [i,p] of pages.entries()) {
    const page=p.split(/(?:question.and.answer session|open (?:the floor|it up) for questions|first question is from)/i)[0];
    for(const t of page.split(/(?<=[.?!])\s+|[§•]/)) {
      const text=clean(t.replace(/^Page \d+ of \d+ /,''));
      if(text.length>=32 && text.length<=380 && safe(text) &&
        !/(\?|disclaimer|please refer|forward.looking|safe harbor|transcript of|risk factors|actual results may|operator:)/i.test(text)) out.push({page:i+1,text});
    }
    if(page.length<p.length) break;
  }
  return out;
}
const sectorTopics={
  Pharma:[
    ['demand',/sales|revenue|domestic|US business|generics|formulations|market share|volume/i],
    ['execution',/margin|EBITDA|pricing|research and development|R&D|new (product|launch)|regulatory|inspection/i]],
  Staples:[
    ['demand',/volume|market share|revenue|rural|urban|sales|distribution|premiumi[sz]ation/i],
    ['execution',/pricing|margin|input cost|commodity|EBITDA|advertising|inflation/i]]
};
export function extracts(pages,end,sector) {
  if(!periodMatches(pages.slice(0,4).join(' '),end)) return [];
  const candidates=sentences(pages.slice(0,10));
  const result=[];
  for(const [topic,re] of (sectorTopics[sector]?[...sectorTopics[sector],topics[0],topics[3]]:topics)) {
    const score=t=>Number(/\d(?:\s*%|\s*(?:billion|million|bn|basis points)\b)/i.test(t))*4+
      Number(/\b(we|our)\b/i.test(t))+Number(/year.on.year|YoY|sequential|guidance|growth/i.test(t))+
      Number(/down by|decline|reduc|lower|one.time|slipp|pressure|exceptional/i.test(t));
    const match=candidates.filter(x=>re.test(x.text)&&!result.some(y=>x.text===y.text)&&
      (topic==='caution'||score(x.text)>=4)).sort((a,b)=>score(b.text)-score(a.text))[0];
    if(match) result.push({topic,...match});
  }
  return result;
}
function eventScore(i,sector) {
  const t=tag(i);
  if(alertType(i)==='urgent review') return 100;
  if(/placement|bonus|split|rights issue|buyback/i.test(t)) return 9;
  if(/rumour|permanent labor|penalty|litigation|default|downgrade/i.test(t)) return 8;
  if(/joint venture|merger|acquisition|restructuring/i.test(t)) return 6;
  if(sectorTopics[sector]&&/inspection|warning letter|recall|observations|import alert|FDA|product launch|new product|capacity addition|commercial production|order passed|tax demand|imposition of fine|factory|credit rating|change in management|change in director|change in auditors|distribution agreement|price increase|resignation of chief/i.test(t))return 5;
  if(/expands|launches|selects|partnership|contract award/i.test(t)) return 3;
  return 0;
}
const ref=({seq,published,url,isin,category})=>({seq,published,url,isin,category});
async function load(item,ctx) {
  // Re-read the archive by hash when the exchange entry has not changed.
  const key=hash(item), cached=ctx.store.doc('primaryPdf',key);
  const pdf=await document(item,cached?.sha256,ctx);
  if(!cached) ctx.store.putDoc('primaryPdf',key,{sha256:pdf.sha256});
  return pdf;
}
export async function collect(row,items,ctx) {
  const sources=[], checks=[], errors=[];
  const recent=items.filter(i=>i.url && i.published.slice(0,10)<=addDays(row.latest,65));
  const calls=recent.filter(i=>/transcript/i.test(tag(i))).sort((a,b)=>a.published.localeCompare(b.published));
  const releases=recent.filter(i=>(/press release/i.test(i.category)&&/results|investor release|financial performance/i.test(i.title)) ||
    (sectorTopics[row.sector]&&/investor presentation|earnings presentation|quarterly performance|quarterly update|business update|operational update/i.test(tag(i))));
  for(const item of [...calls.slice(0,2),...releases.slice(0,2)]) {
    ctx.signal.throwIfAborted();
    try {
      const pdf=await load(item,ctx);
      const quotes=extracts(pdf.pages,row.latest,row.sector);
      checks.push({...ref(item),sha256:pdf.sha256,matches:quotes.length});
      if(!quotes.length || !quotes.some(q=>q.topic!=='caution')) continue;
      const kind=calls.includes(item)?'Earnings call':'Results release';
      for(const quote of quotes) sources.push({...ref(item),sha256:pdf.sha256,kind,...quote});
      break;
    } catch(e) {ctx.signal.throwIfAborted();errors.push({seq:item.seq,error:e.message});}
  }
  // A release can quantify a decline that the opening remarks omit.
  for(const item of releases.filter(i=>!checks.some(c=>c.seq===i.seq)).slice(0,1)) {
    try {
      const pdf=await load(item,ctx);
      if(!periodMatches(pdf.pages.slice(0,4).join(' '),row.latest)) continue;
      checks.push({...ref(item),sha256:pdf.sha256});
      const hit=sentences(pdf.pages.slice(0,5)).find(q=>/bookings|order intake/i.test(q.text) &&
        /down by|declin|decrease/i.test(q.text) && q.text.includes('%'));
      if(hit) sources.push({...ref(item),sha256:pdf.sha256,kind:'Results release',topic:'orders',...hit});
    } catch(e) {ctx.signal.throwIfAborted();errors.push({seq:item.seq,error:e.message});}
  }
  const event=items.filter(i=>i.url && eventScore(i,row.sector)>0 && !sources.some(s=>s.seq===i.seq))
    .sort((a,b)=>eventScore(b,row.sector)-eventScore(a,row.sector))[0];
  if(event) {
    try {
      const pdf=await load(event,ctx);
      checks.push({...ref(event),sha256:pdf.sha256});
      const hits=sentences(pdf.pages.slice(0,4));
      const patterns=[/no such material|do not (?:expect|anticipate)|has merged|completed the acquisition|approved (the )?(?:issue|allotment)|joint venture agreement|suspension of/i,
        /bonus equity shares|qualified institutional|acquisition of|launches|expands|permanent labor|entered into/i];
      if(sectorTopics[row.sector])patterns.unshift(/inspection|approval for|FDA|penalty|order passed|recall|launch(es|ed)|new product|capacity addition|commercial production|resignation|production facility/i);
      const hit=patterns.map(re=>hits.find(x=>re.test(x.text))).find(Boolean);
      if(hit && !/\bRs\.$/.test(hit.text)) sources.push({...ref(event),sha256:pdf.sha256,kind:'Corporate filing',topic:'event',headline:safe(event.title)?event.title.slice(0,350):'',...hit});
    } catch(e) {ctx.signal.throwIfAborted();errors.push({seq:event.seq,error:e.message});}
    if(!sources.some(x=>x.topic==='event') && safe(event.title) && event.title.length>=45 && event.title.length<=500)
      sources.push({...ref(event),kind:'NSE headline only',topic:'event',text:event.title});
  }
  return {sources:sources.map((s,i)=>({...s,id:'D'+(i+1)})),checks,errors};
}

export function quality(row) {
  const current=row.reports[0], old=row.reports.find(r=>r.end===(Number(row.latest.slice(0,4))-1)+row.latest.slice(4));
  const rate=r=>r?.extra.preTax>0 && Number.isFinite(r.extra.tax)?100*r.extra.tax/r.extra.preTax:null;
  const a=rate(current),b=rate(old);
  const taxChange=a!==null&&b!==null?a-b:null;
  const issues=[];
  if(taxChange!==null && Math.abs(taxChange)>=2) issues.push('Effective tax rate moved by '+taxChange.toFixed(2)+' percentage points');
  if([current,old].some(x=>Math.abs(x?.extra.exceptional)>0)) issues.push('Exceptional item in the current or comparison quarter');
  return {issues,taxChange,priorExceptional:old?.extra.exceptional??null,exceptional:current.extra.exceptional};
}
export async function primaryEvidence(rows,ctx) {
  for(const row of rows) {
    ctx.signal.throwIfAborted();
    await ctx.pace(400);
    const url=newsUrl(row,ctx.cutoff), raw=await getPublic(url,ctx.fetchImpl);
    const items=parseNews(raw,row,ctx.cutoff);
    if(!items.length) throw Error('No dated news for '+row.symbol);
    const batch=await collect(row,items,ctx);
    const mismatch=items.some(x=>sectorTopics[row.sector] && ctx.matchesIssuerMetadata
      ? !ctx.matchesIssuerMetadata(row,x)
      : row.reconciliation?!issuerMatches(row,x.isin):x.isin!==row.isin);
    if(row.reconciliation && !mismatch && items.some(x=>x.isin!==row.isin))
      row.reconciliation.notes.push('NSE announcements matched by symbol and verified legacy issuer ID.');
    const warnings=items.filter(x=>alertType(x)==='urgent review');
    if(mismatch) row.blocks.push('Announcement ISIN mismatch · issuer commentary for context only');
    if(warnings.length) row.blocks.push('Material headline requires review');
    if(!batch.sources.some(s=>s.topic!=='event')) row.blocks.push('No matching current quarter commentary');
    if(!batch.sources.some(s=>s.topic==='event')) row.blocks.push('No independent corporate update');
    const accounting=quality(row);
    row.primary={url,indexHash:saveBytes(ctx.store,raw),indexKey:hash(items),count:items.length,
      mismatch,warnings,accounting,...batch};
  }
}
