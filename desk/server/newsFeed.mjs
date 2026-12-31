import { extractText } from 'unpdf';
import { digest, getPublic } from './sources/filings.mjs';
import { addDays, istDate } from './clock.mjs';

const requireSource=(ok,message)=>{if(!ok) throw Error(message);};
const pdf=/^https:\/\/nsearchives\.nseindia\.(in|com)\/corporate\/[\w.-]+\.pdf$/i;
const stamp=s=>Date.parse(s.replace(' ','T')+'+05:30');
const date=s=>s.split('-').reverse().join('-');
export function newsUrl(row,cutoff) {
  return 'https://www.nseindia.in/api/corporate-announcements?index=equities&symbol='+row.symbol+
    '&from_date='+date(addDays(row.latest,1))+'&to_date='+date(istDate(cutoff));
}
export function parseNews(bytes,row,cutoff) {
  const list=JSON.parse(bytes), seen=new Set(), records=[];
  requireSource(Array.isArray(list)&&list.length>0,'No announcements for '+row.symbol);
  for (const x of list) {
    const published=x.sort_date,seq=String(x.seq_id);
    requireSource(x.symbol===row.symbol && /^INE[A-Z0-9]{9}$/.test(x.sm_isin) &&
      /^\d+$/.test(seq) && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(published) &&
      Number.isFinite(stamp(published)) && istDate(stamp(published))===published.slice(0,10) &&
      typeof x.desc==='string' && !seen.has(seq),'Invalid NSE announcement for '+row.symbol);
    seen.add(seq);
    if (stamp(published)>cutoff || published.slice(0,10)<=row.latest) continue;
    records.push({seq,published,isin:x.sm_isin,url:pdf.test(x.attchmntFile)?x.attchmntFile:null,
      category:x.desc,title:String(x.attchmntText??'')});
  }
  return records.sort((a,b)=>b.published.localeCompare(a.published)||b.seq.localeCompare(a.seq));
}
export function alertType(item) {
  const text=item.category+' '+item.title;
  if (/\b(fraud|default|insolvency|forensic audit|winding up|going concern|restatement|withdrawal of guidance|profit warning|termination of (?:a )?contract)\b/i.test(text)) return 'urgent review';
  if (/litigation|dispute|penalt|resign|investigation|downgrade|lawsuit|arbitration|regulatory action|cyber incident/i.test(text)) return 'legal or leadership';
  if (/acquisition|merger|restructuring|allotment of securities|bonus issue|buyback/i.test(text)) return 'capital or integration';
  if (/transcript|earnings call|financial results|guidance/i.test(text)) return 'outlook';
  return null;
}
export function saveBytes(store,bytes) {
  const id=digest(bytes);
  if (!store.doc('aiNews',id)) store.putDoc('aiNews',id,{raw:bytes.toString('base64')});
  return id;
}
export async function document(item,expected,ctx) {
  const {store,pace,signal,fetchImpl}=ctx;
  requireSource(item.url && pdf.test(item.url),'Invalid PDF link '+item.seq);
  const cached=expected && store.doc('aiNews',expected);
  if (!cached) await pace(400);
  signal.throwIfAborted();
  const bytes=cached?Buffer.from(cached.raw,'base64'):await getPublic(item.url,fetchImpl,12*1024*1024);
  signal.throwIfAborted();
  requireSource((!expected||digest(bytes)===expected)&&bytes.subarray(0,5).toString()==='%PDF-' &&
    bytes.subarray(-1024).includes('%%EOF'),'Incomplete or changed NSE PDF '+item.seq);
  const {text}=await extractText(new Uint8Array(bytes),{mergePages:false});
  const pages=text.map(t=>t.normalize('NFKC').replace(/\s+/g,' ').trim());
  return {pages,sha256:saveBytes(store,bytes)};
}
