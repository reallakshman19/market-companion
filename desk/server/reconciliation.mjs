import {PILOT,parseStatement,analysisLines} from './sources/filings.mjs';
import {document} from './newsFeed.mjs';

// These IDs identify the issuer only on the two NSE metadata feeds.
// They are never accepted for a quote, instrument, or arbitrary filing.
const former={COFORGE:'INE591G01017',PERSISTENT:'INE262H01013',TECHM:'INE669C01028'};
export function issuerMatches(row,isin) {
  return row.isin===isin || (row.isin===PILOT[row.symbol] && former[row.symbol]===isin &&
    row.reports[0].isin===row.isin && row.reports[0].symbol===row.symbol);
}

const notices={
  TECHM:{seq:'106875672',published:'2026-12-01T17:23:55+05:30',kind:'1:1 bonus',face:5,
    url:'https://nsearchives.nseindia.in/corporate/Apekshakhemka_01122026172240_Intimation_allotmentofbonusequitysharesS.pdf',
    sha256:'cc0175304931a3cef630d1f48ddffb6837df53295b95edc458289614df4f76c5'},
  PERSISTENT:{seq:'106829445',published:'2026-10-26T23:25:38+05:30',kind:'Institutional placement',face:5,
    url:'https://nsearchives.nseindia.in/corporate/PERSISTENTUSER1_26102026232529_PersistentSEOutcomeAllotmentofsharesOct262026IIFLSigned.pdf',
    sha256:'ccdc424d18c39593e803d39e0b34ed50885a959e7428d4cdd5de7fd026502020'},
};
export async function capitalNotice(row,ctx) {
  const notice=notices[row.symbol];
  if(!notice || row.latest!=='2026-09-30' || row.quote.day<notice.published.slice(0,10))return null;
  if(ctx.cutoff<Date.parse(notice.published))return {error:'Awaiting published share count'};
  try {
    const pdf=await document(notice,notice.sha256,ctx);
    const text=pdf.pages[0].replaceAll(',','').replace(/\s+/g,' ');
    const capital=text.match(/consequent to the aforesaid allotment.{0,340}/i)?.[0]??'';
    const matches=[...capital.matchAll(/(\d{8,})\/- (?:divided into|consisting of) (\d{8,}) equity shares/gi)];
    const [,rupees,shares]=matches.at(-1)??[];
    if(!(Number(shares)>0 && Number(rupees)===Number(shares)*notice.face))throw Error('Share count mismatch');
    return {...notice,page:1,shares:Number(shares)/1e7};
  } catch {ctx.signal.throwIfAborted();return {error:'Unverified post-quarter share count'};}
}

export function recover(row,entries,read,notes) {
  const unresolved=[],reports=[];
  for(const x of row.excluded) {
    const entry=entries.find(t=>t.end===x.end);
    if(!entry||x.seq!==entry.seq||x.xml!==entry.xml||x.published!==entry.published)throw Error('Excluded filing changed');
    const bytes=read(x.hash);
    try {
      const checked=parseStatement(bytes,row,entry,true);
      if(!checked.identityCheck)throw Error('No confirmed identity');
      reports.push({...checked,extra:analysisLines(bytes)});
      notes.push(entry.end+' · '+checked.identityCheck);
    } catch {unresolved.push(x);}
  }
  return {reports,unresolved};
}

// Annual plus year to date less prior year to date is independent of
// individual quarterly cells. Only allow known, version-specific anomalies.
const exceptions={
  COFORGE:['210654bf763861ff07020e234471192537e31b1fdbea5b3e34175ed6883ae6ba','b62df1c66527bef2be46fd82cf1ad7a89318d102407403d9f15c00f82ffc4915'],
  TECHM:['b215d540baae2dd7c5c890ff73931ca22b3462ebfd8e080902bb39027fbc3969','830e8d294a70f41c5238204cb9383e584aaf602a77955ae266dd2b1e01722e45'],
  PERSISTENT:['948ec3436e21d80925bbda8a4b18feaaeabc91c6dfce63e495cbb7da7da148a4','215e45c1fc2c1b03e7633e507a80ef58358d42798d42d62d841bb1850d1faf8f'],
};
export function bridgeAllowed(symbol,reports,bridge,total) {
  const pins=exceptions[symbol];
  if(!(bridge>0 && total>0) || reports.length!==5 || !pins?.every(h=>reports.some(r=>r.hash===h)))return false;
  const gap=bridge-total;
  if(symbol==='PERSISTENT')return reports[0].end==='2026-09-30' && Math.abs(gap-reports[1].quarter.net_profit)<0.001;
  // At later dates the rolling discrepancy must still equal the annual gap.
  return Math.abs(gap-(symbol==='TECHM'?923.3:50.3))<0.11;
}
