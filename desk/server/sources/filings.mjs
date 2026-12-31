/** Public Ind AS integrated filings. The exchange's XML monetary facts are in rupees,
 * even if its HTML presentation rounds to lakhs or crores. No broker session required. */
import { createHash } from 'node:crypto';
import { SaxesParser } from 'saxes';
import { request, toJson, SourceError } from '../net.mjs';

export const PILOT = Object.freeze({
  COFORGE: 'INE591G01025', HCLTECH: 'INE860A01027', INFY: 'INE009A01021', LTM: 'INE214T01019',
  PERSISTENT: 'INE262H01021', TCS: 'INE467B01029', TECHM: 'INE669C01036', WIPRO: 'INE075A01022',
});
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = text => { throw new SourceError(text, { code: 'evidence' }); };
const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
function date(text) {
  const [day, month, year] = String(text).toUpperCase().split('-');
  const iso = [year, String(months.indexOf(month) + 1).padStart(2, '0'), day].join('-');
  if (!/^\d{4}-\d\d-\d\d$/.test(iso) || !Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0,10) !== iso) fail('Invalid filing date');
  return iso;
}
export const indexUrl = symbol => 'https://www.nseindia.in/api/integrated-filing-results?index=equities&symbol=' + encodeURIComponent(symbol);

export function catalogue(symbol, response, now) {
  if (!Array.isArray(response?.data)) fail('Exchange filing list unavailable');
  const rows = [];
  for (const row of response.data) {
    if (row.symbol !== symbol || row.consolidated !== 'Consolidated' || row.type !== 'Integrated Filing- Financials') continue;
    if (!['Original','Revision'].includes(row.type_Sub)) fail('Unexpected filing version');
    const revision = row.type_Sub === 'Revision';
    const [day, time] = String(revision ? row.revised_Date : row.broadcast_Date).split(' ');
    if (!/^\d\d:\d\d:\d\d$/.test(time)) fail('Missing release clock');
    const published = date(day) + 'T' + time + '+05:30';
    if (!Number.isFinite(Date.parse(published))) fail('Invalid release clock');
    if (Date.parse(published) > now) continue;
    const end = date(row.qe_Date);
    if (end > published.slice(0,10)) fail('Period after release');
    if (!/^https:\/\/nsearchives\.nseindia\.(?:in|com)\/corporate\/xbrl\/INTEGRATED_FILING_INDAS_\d+_\d+_WEB\.xml$/.test(row.xbrl)
      || !/^https:\/\/nsearchives\.nseindia\.(?:in|com)\/corporate\/ixbrl\/INTEGRATED_FILING_INDAS_\d+_\d+_iXBRL_WEB\.html$/.test(row.ixbrl)
      || !/^\d+$/.test(row.seq_Id) || !row.ixbrl.includes('_'+row.seq_Id+'_')) fail('Unexpected filing links');
    rows.push({ seq:String(row.seq_Id), end, published, revision, indexAudit:row.audited, xml:row.xbrl, page:row.ixbrl });
  }
  rows.sort((a,b) => b.end.localeCompare(a.end) || b.published.localeCompare(a.published));
  const unique = new Map();
  for (const row of rows) {
    const old = unique.get(row.end);
    if (old && old.published === row.published && old.xml !== row.xml) fail('Conflicting filings at same timestamp');
    if (!old) unique.set(row.end,row);
  }
  if (!unique.size) fail('No consolidated NSE results available');
  return [...unique.values()].slice(0,5);
}

export const concepts = Object.freeze({
  revenue:'RevenueFromOperations', net_profit:'ProfitLossForPeriod',
  parent_profit:'ProfitOrLossAttributableToOwnersOfParent',
  'EPS - Basic':'BasicEarningsLossPerShareFromContinuingAndDiscontinuedOperations',
  'EPS - Diluted':'DilutedEarningsLossPerShareFromContinuingAndDiscontinuedOperations',
  total_asset:'Assets', total_liability:'Liabilities', equity:'Equity', cash:'CashAndCashEquivalents',
  operating:'CashFlowsFromUsedInOperatingActivities', investing:'CashFlowsFromUsedInInvestingActivities',
});
const wanted = new Set(['Expenses','FinanceCosts','PaidUpValueOfEquityShareCapital','FaceValueOfEquityShareCapital',
  'TradeReceivablesCurrent','ExceptionalItemsBeforeTax','TaxExpense','ProfitBeforeTax',...Object.values(concepts), 'ISIN','Symbol','WhetherResultsAreAuditedOrUnaudited','ScripCode','DescriptionOfPresentationCurrency',
  'DateOfStartOfReportingPeriod','DateOfEndOfReportingPeriod','NatureOfReportStandaloneConsolidated']);

// Collect only top-level, non-dimensional, company-wide contexts. Never evaluate markup in notes.
function readXml(bytes) {
  const parser = new SaxesParser({ xmlns:true });
  const contexts = {}, facts = new Map(), units = new Map();
  let depth=0, top, text='', context, measures;
  parser.on('doctype', () => fail('Unexpected document type'));
  parser.on('opentag', node => {
    if (++depth > 64) fail('Excessive nesting in filing');
    if (depth === 1 && (node.local !== 'xbrl' || node.uri !== 'http://www.xbrl.org/2003/instance')) fail('Expected an XBRL document');
    if (depth === 2) {
      top = node;
      const id = node.attributes.id?.value;
      if (node.local === 'context' && ['OneD','FourD','OneI'].includes(id)) {
        if (contexts[id]) fail('Duplicate context');
        context = contexts[id] = {};
      }
      if (node.local === 'unit' && ['INR','INRPerShare'].includes(id)) measures=[];
    }
    if (context && ['scenario','segment'].includes(node.local)) fail('Dimensional summary context');
    text='';
  });
  parser.on('text', value => { text+=value; });
  parser.on('closetag', node => {
    const value=text.trim();
    if (context && ['identifier','startDate','endDate','instant'].includes(node.local)) context[node.local]=value;
    if (measures && node.local==='measure') measures.push(value);
    if (depth===2) {
      const ref=top.attributes.contextRef?.value;
      if (measures) units.set(top.attributes.id.value,measures.join('/'));
      if (['OneD','OneI','FourD'].includes(ref) && wanted.has(node.local)) {
        if (!/^http:\/\/www\.sebi\.gov\.in\/xbrl\/\d{4}-\d\d-\d\d\/in-capmkt$/.test(node.uri)) fail('Unexpected financial taxonomy');
        const key=ref+'.'+node.local;
        if (facts.has(key)) fail('Duplicate '+key);
        facts.set(key, { value, unit:top.attributes.unitRef?.value });
      }
      measures=null; context=null;
    }
    depth--;
  });
  parser.write(bytes.toString('utf8')).close();
  if (units.get('INR')!=='iso4217:INR' || units.get('INRPerShare')!=='iso4217:INR/xbrli:shares') fail('Unconfirmed currency or EPS unit');
  return {contexts,facts};
}

// Confirm only these archived exceptions with a second exchange code and the
// precise filed bytes. Future revisions go back through normal validation.
const verifiedExceptions={
  '136897':['COFORGE','532541','NUCLEUS','INE591G01025','210654bf763861ff07020e234471192537e31b1fdbea5b3e34175ed6883ae6ba'],
  '89330':['COFORGE','532541','COFORGE','INE591G01017','9e55963ec9e8aaed63973ad91520a2b85b219748a7d1557083226c7cc4c3b9be'],
  '119621':['PERSISTENT','533179','PERSISTENT','INE262H01016','126955983b050a87896e4aa5bd222812b19d270337a8afff3056bc16bba1e66b'],
  '105050':['PERSISTENT','533179','PERSISTENT','INE262H01016','7c059b5135f2c95a0f292e65b64e1b62f4d9ad72d8d930c74f2f693b7f2345ab'],
};
export function parseStatement(bytes, share, row, reconcile=false) {
  const {contexts,facts}=readXml(bytes);
  const value=(name,ref='OneD')=>facts.get(ref+'.'+name)?.value;
  const check=reconcile && verifiedExceptions[row.seq];
  const verified=check && share.symbol===check[0] && share.isin===PILOT[check[0]] &&
    value('ScripCode')===check[1] && contexts.OneD?.identifier===check[1] && value('Symbol')===check[2] &&
    value('ISIN')===check[3] && digest(bytes)===check[4];
  const identityCheck=verified?'Filed as '+check[2]+' / '+check[3]+'. Matched exchange sequence '+row.seq+', scrip '+check[1]+' and archived XML hash.':null;
  if (!verified && value('ISIN')!==share.isin) fail('ISIN mismatch');
  const symbol=value('Symbol');
  if (!verified && symbol!==share.symbol && !(share.symbol==='LTM' && symbol==='LTIM' && share.isin===PILOT.LTM && row.end<='2026-03-31')) fail('Unexpected symbol '+String(symbol).slice(0,16));
  if (value('DescriptionOfPresentationCurrency')!=='INR') fail('Non-INR report');
  function read(ref,keys) {
    const out={};
    for (const key of keys) {
      const name=concepts[key], raw=facts.get(ref+'.'+name);
      if (!raw?.value) continue;
      const eps=key.startsWith('EPS');
      if (raw.unit!==(eps?'INRPerShare':'INR') || !/^-?\d+(\.\d+)?$/.test(raw.value) || !Number.isFinite(Number(raw.value))) fail('Invalid '+ref+'.'+name);
      out[key]=Number(raw.value)/(eps?1:1e7);
    }
    return out;
  }
  const end=row.end, month=Number(end.slice(5,7)), year=Number(end.slice(0,4));
  if (![3,6,9,12].includes(month) || new Date(Date.UTC(year,month,0)).toISOString().slice(0,10)!==end) fail('Expected quarter end');
  const fiscalStart=(month===3?year-1:year)+'-04-01';
  const quarterStart=new Date(Date.UTC(year,month-3,1)).toISOString().slice(0,10);
  const entity=contexts.OneD?.identifier;
  if (!entity || ![value('ScripCode'), symbol].includes(entity)) fail('Unknown XBRL entity');
  function period(ref,start) {
    const ctx=contexts[ref];
    if (!entity || ctx?.identifier!==entity || ctx.startDate!==start || ctx.endDate!==end ||
        value('DateOfStartOfReportingPeriod',ref)!==start || value('DateOfEndOfReportingPeriod',ref)!==end ||
        value('NatureOfReportStandaloneConsolidated',ref)!=='Consolidated') fail('Invalid '+ref+' dates, entity or basis');
    const values=read(ref,['revenue','net_profit','parent_profit','EPS - Basic','EPS - Diluted']);
    if (!(values.revenue>0) || values.net_profit==null || values['EPS - Basic']==null) fail('Required income lines unavailable');
    return values;
  }
  const quarter=period('OneD',quarterStart);
  const ytd=month===6?quarter:period('FourD',fiscalStart);
  const balance=read('OneI',['total_asset','total_liability','equity','cash']);
  const flows=read(month===6?'OneD':'FourD',['operating','investing']);
  if ([3,9].includes(month)) {
    const {total_asset:a,total_liability:l,equity:e}=balance;
    if (contexts.OneI?.instant!==end || contexts.OneI.identifier!==entity || !(a>0) || !(l>=0) || e==null ||
        Math.abs(a-l-e)>Math.max(1,a*0.00001) || flows.operating==null) fail('Missing or inconsistent balance sheet or cash flow');
  }
  const annualAudit=month===3 ? value('WhetherResultsAreAuditedOrUnaudited','FourD') : null;
  if (month===3 && annualAudit!=='Audited') fail('Missing audited annual result');
  return { ...row, ...(identityCheck?{identityCheck}:{}), annualAudit, symbol, isin:share.isin, basis:'consolidated', quarterStart, fiscalStart,
    quarter, ytd, balance, flows, hash:digest(bytes) };
}

// Supplemental inputs read from the same archived, identity-checked filing.
// Missing data stays unknown. Original Phase 3 packets retain their old hashes.
export function analysisLines(bytes) {
  const {facts}=readXml(bytes);
  const read=(key,ref='OneD',unit='INR')=>{
    const f=facts.get(ref+'.'+key);
    return f?.unit===unit && /^-?\d+(\.\d+)?$/.test(f.value) && Number.isFinite(Number(f.value))
      ? Number(f.value)/(unit==='INR'?1e7:1) : null;
  };
  return {expenses:read('Expenses'),finance:read('FinanceCosts'),capital:read('PaidUpValueOfEquityShareCapital'),
    face:read('FaceValueOfEquityShareCapital','OneD','INRPerShare'),receivables:read('TradeReceivablesCurrent','OneI'),
    tax:read('TaxExpense'),preTax:read('ProfitBeforeTax'),exceptional:read('ExceptionalItemsBeforeTax')};
}

export async function getPublic(url,fetchImpl,maxBytes=5*1024*1024) {
  const reply=await request(url,{ fetchImpl,timeoutMs:18000,maxBytes });
  if (reply.status!==200) throw new SourceError('NSE answered '+reply.status,{status:reply.status});
  return reply.bytes;
}
export async function filingsFor(symbol,now,fetchImpl) {
  const bytes=await getPublic(indexUrl(symbol),fetchImpl);
  return { entries:catalogue(symbol,toJson(bytes),now),indexHash:digest(bytes),indexBytes:bytes };
}
