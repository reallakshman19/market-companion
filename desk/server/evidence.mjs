import { gzipSync, gunzipSync } from 'node:zlib';
import { PILOT, concepts, digest, filingsFor, getPublic, indexUrl, parseStatement } from './sources/filings.mjs';
import { SourceError } from './net.mjs';

const DAY=86_400_000;
const fields=['income','balance','cash','quarters'];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const problem=error=>error.name==='SourceError' ? error.message : 'Invalid exchange response or storage error';
const numberPeriod=end=>end.slice(0,7).replace('-','');
const version=value=>digest(JSON.stringify(value));
const previousYearEnd=date=>String(Number(date.slice(0,4))-(Number(date.slice(5,7))<3?1:0))+'-03-31';

export function marketUrl(day) {
  const [y,m,d]=day.split('-');
  return 'https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+d+m+y+'.csv';
}
export function parseClose(bytes,day) {
  const [head,...rows]=bytes.toString('utf8').trim().split(/\r?\n/);
  const columns=head.split(',').map(s=>s.trim());
  const [y,m,d]=day.split('-');
  const date=d+'-'+'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(m)-1]+'-'+y;
  const quotes={};
  for (const row of rows) {
    const cells=row.split(',').map(s=>s.trim());
    const read=name=>cells[columns.indexOf(name)];
    const symbol=read('SYMBOL');
    if (!Object.hasOwn(PILOT,symbol) || read('SERIES')!=='EQ') continue;
    const close=Number(read('CLOSE_PRICE'));
    if (read('DATE1')!==date || !Number.isFinite(close) || close<=0 || quotes[symbol]) throw Error('Invalid or ambiguous close');
    quotes[symbol]=close;
  }
  return quotes;
}

// Keep the raw filing, its digest, the exchange release clock and the field map.
// The recorded observation time is never used to backdate a filing.
function archive(store,bytes) {
  const hash=digest(bytes);
  if (!readArchive(store,hash)) store.putDoc('nseBytes',hash,{gzip:gzipSync(bytes).toString('base64')});
  return hash;
}
export function readArchive(store,hash) {
  const raw=store.doc('nseBytes',hash);
  if (!raw) return null;
  try {
    const bytes=gunzipSync(Buffer.from(raw.gzip,'base64'),{maxOutputLength:5*1024*1024});
    return digest(bytes)===hash ? bytes : null;
  } catch { return null; }
}

export function accountsFrom(reports) {
  const parts={ income:{},balance:{},cash:{},quarters:{} };
  function append(part,values,period) {
    for (const [field,value] of Object.entries(values)) (parts[part][field]??={})[period]=value;
  }
  for (const report of reports) {
    const period=numberPeriod(report.end);
    append('quarters',report.quarter,period);
    if (report.end.endsWith('-03-31')) {
      append('income',report.ytd,period);
      append('cash',report.flows,period);
      append('balance',report.balance,period);
    }
  }
  return parts;
}

// Project into the stock view only. No writes to legacy ranking, broker or portfolio tables.
export function statementView(packet,broker={}) {
  if (!packet?.reports || fields.some(key=>Object.keys(broker[key]??{}).length)) return {};
  return {...accountsFrom(packet.reports), incomeKind:'consolidated', incomeAt:packet.checked, incomeNSE:true};
}

export function createEvidence({store,clock,symbols,fetchImpl=fetch,pace=wait,onChange=()=>{}}) {
  let flight=null, stopped=false;
  const now=()=>clock.now();
  const current=isin=>store.doc('nseCurrent',isin);
  function view(isin) {
    const state=current(isin);
    if (!state) return null;
    const packet=state.run && store.doc('nsePacket',state.run);
    if (!packet) return { ...state,ready:false };
    const session=clock.latestClose();
    const ready=!state.error && packet.quote?.day===session && now()-state.checked<DAY;
    return {...packet,...state,ready,expected:session};
  }
  async function get(url) {
    if (stopped) throw Error('Stopped');
    await pace(400);
    if (stopped) throw Error('Stopped');
    return getPublic(url,fetchImpl);
  }
  async function closes(day) {
    const url=marketUrl(day), prior=store.doc('nseClose',day);
    const cached=prior && readArchive(store,prior.hash);
    if (cached) return {...prior,values:parseClose(cached,day)};
    const bytes=await get(url);
    const values=parseClose(bytes,day);
    if (!Object.keys(values).length) throw Error('Close file missing');
    const record={day,url,hash:archive(store,bytes),retrieved:now()};
    if (Object.keys(values).length===Object.keys(PILOT).length) store.putDoc('nseClose',day,record);
    return {...record,values};
  }
  async function statement(share,row) {
    const key=version([share.isin,row]);
    const receipt=store.doc('nseReceipt',key);
    const cached=receipt && readArchive(store,receipt.hash);
    const bytes=cached || await get(row.xml);
    const retrieved=cached ? receipt.retrieved : now();
    let report;
    try { report=parseStatement(bytes,share,row); }
    catch (error) {
      if (error.code==='evidence') {
        error.hash=archive(store,bytes);
        error.retrieved=retrieved;
        if (!cached && /^(ISIN mismatch|Unexpected symbol)/.test(error.message)) {
          store.putDoc('nseReceipt',key,{hash:error.hash,retrieved});
        }
      }
      throw error;
    }
    if (!cached) {
      archive(store,bytes);
      store.putDoc('nseReceipt',key,{hash:report.hash,retrieved});
    }
    return {...report,retrieved};
  }
  async function collect(share,price,started,priceError) {
    await pace(400);
    if (stopped) return;
    const {entries,indexHash,indexBytes}=await filingsFor(share.symbol,started,fetchImpl);
    const previous=current(share.isin);
    const old=previous?.run && store.doc('nsePacket',previous.run);
    const reports=[], excluded=[];
    const annual=previousYearEnd(entries[0].end);
    if (started-Date.parse(entries[0].end)>155*DAY) throw new SourceError('Latest filing is too old');
    for (let back=0; back<5; back++) {
      const end=new Date(entries[0].end);
      const expected=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1-back*3,0)).toISOString().slice(0,10);
      if (entries[back]?.end!==expected) throw new SourceError('Missing exchange period '+expected);
    }
    if (!entries.some(r=>r.end===annual)) throw new SourceError('Annual statement missing');
    for (const row of entries) {
      const prior=old?.reports.find(r=>r.end===row.end);
      if (prior && (row.published<prior.published || (row.published===prior.published && row.xml!==prior.xml))) throw new SourceError('Older revision returned');
      try { reports.push(await statement(share,row)); }
      catch (err) {
        if (row===entries[0] || row.end===annual || prior || err.code!=='evidence') throw err;
        excluded.push({...row,hash:err.hash,retrieved:err.retrieved,reason:problem(err)});
      }
    }
    if (old && old.reports[0].end>reports[0].end) throw new SourceError('Older statement returned');
    const value=price?.values[share.symbol];
    const quote=value ? {day:price.day,close:value,source:price.url,retrieved:price.retrieved,hash:price.hash} : null;
    const latest=reports[0];
    const packet={schema:1,isin:share.isin,symbol:share.symbol,index:indexUrl(share.symbol),indexHash,
      units:'INR crore except per-share INR',concepts,quote,annual,latest:latest.end,reports,excluded};
    const run=version(packet);
    const checked=now();
    store.together(()=>{
      archive(store,indexBytes);
      if (!store.doc('nsePacket',run)) store.putDoc('nsePacket',run,packet);
      store.putDoc('nseCurrent',share.isin,{run,checked,cutoff:started,error:quote?null:priceError||'No verified close for '+clock.latestClose()});
    });
  }
  async function refresh() {
    const day=clock.latestClose(), started=now();
    let prices=null, priceError=null;
    try { prices=await closes(day); } catch (error) { priceError='NSE close '+day+' unavailable. '+problem(error); }
    const failed=[];
    let exclusions=0;
    for (const [symbol,isin] of Object.entries(PILOT)) {
      if (stopped) break;
      try {
        const share=symbols.byIsin(isin);
        if (share?.symbol!==symbol || share.isin!==isin || share.segment!=='NSE_EQ' || share.type!=='EQ') throw new SourceError('Instrument mapping needs review');
        await collect(share,prices,started,priceError);
      } catch (err) {
        const state=current(isin);
        store.putDoc('nseCurrent',isin,{run:state?.run??null,cutoff:state?.cutoff??null,checked:now(),error:problem(err)});
      }
      if (stopped) break;
      const result=view(isin);
      if (!result.ready) failed.push(symbol+' '+result.error);
      exclusions+=result.excluded?.length??0;
    }
    if (!stopped) {
      const members=Object.values(PILOT).map(isin=>{
        const {run,ready,error}=view(isin);
        return {isin,run,ready,error};
      });
      const batch={cutoff:started,day,members};
      store.putDoc('nseBatch',version(batch),batch);
      onChange();
    }
    const total=Object.keys(PILOT).length;
    const note=(total-failed.length)+'/'+total+' NSE accounts and closes, '+exclusions+' historical gaps';
    if (failed.length) throw new Error(note+' · '+failed.join(', '));
    return note;
  }
  return {
    view,
    busy:()=>Boolean(flight),
    list:()=>Object.entries(PILOT).map(([symbol,isin])=>({symbol,isin,...view(isin)})),
    mapped:()=>Object.values(PILOT).some(isin=>symbols.byIsin(isin)),
    run() { flight??=refresh().finally(()=>{flight=null;}); return flight; },
    async stop(){stopped=true; await flight?.catch(()=>{});},
  };
}
