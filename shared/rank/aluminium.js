// Opt-in, sourced annual observations only. No ranking, valuation or price forecast.
import { validDay } from './facts.js';

const producers = new Map([
  ['NATIONALUM', ['INE139A01034','Aluminium incl captive energy','Segment result']],
  ['HINDALCO', ['INE038A01020','India aluminium upstream','Adjusted EBITDA']],
  ['VEDL', ['INE205A01025','Aluminium','EBITDA']],
]);
export function aluminiumScope({symbol,isin}) {
  const item=producers.get(symbol);
  return item && item[0]===isin ? {scope:item[1],measure:item[2]} : null;
}
const group='Aluminium operations';
const finite=Number.isFinite;
const nonnegative=x=>finite(x) && x>=0;
const percent=(x,y)=>finite(x) && y>0 ? x/y*100 : null;

function marketQuote(q,row,asOf) {
  if (!q || !finite(q.usdPerT) || q.usdPerT<=0 || q.end!==row.end ||
      typeof q.published!=='string' || !validDay(q.published) ||
      q.published<row.end || q.published>asOf || typeof q.location!=='string' || !q.location.trim() ||
      typeof q.source!=='string' || !/^https:\/\/[^\s]+$/.test(q.source) || !URL.canParse(q.source)) return false;
  const u=new URL(q.source);
  return !u.username && !u.password;
}

export function addAluminium(report,{current,previous}) {
  if (current?.aluminium==null) return;
  const definition=aluminiumScope(report);
  if (!definition || report.type!=='company' || report.unit!=='INR crore' ||
      report.basis!=='consolidated' || !current.end.endsWith('-03-31')) {
    report.warnings.push('Aluminium inputs omitted. Check producer ISIN, consolidated INR crore and March year end.');
    return;
  }
  const {scope,measure}=definition;
  const namespace=[report.isin,report.asOf,'consolidated','aluminium-v1'].join('/');
  const companyLine=report.facts.find(f=>f.end===current.end && f.field==='sales');
  function collect(row) {
    const data=row?.aluminium;
    const facts={};
    if (!data) return facts;
    const put=(field,label,value,unit,basis,ref=row)=>{
      const fact={id:[namespace,row.end,field].join('/'),field,label,value,unit,basis,
        end:row.end,months:row.months,published:ref.published,source:ref.source,location:ref.location};
      report.facts.push(fact);
      facts[field]=fact;
    };
    if (data.scope!==scope || data.measure!==measure) {
      report.warnings.push('Skipped aluminium segment rows for '+row.end+'. Expected '+scope+' and '+measure+'.');
    } else {
      if (nonnegative(data.revenue)) put('alRevenue','Segment revenue before eliminations',data.revenue,'INR crore',scope);
      if (finite(data.result)) put('alResult',measure,data.result,'INR crore',scope);
    }
    if (nonnegative(data.powerFuel)) put('groupPower','Group power and fuel',data.powerFuel,'INR crore','consolidated');
    if (nonnegative(data.outputKt) && data.scope===scope) {
      put('alOutput','Primary aluminium production',data.outputKt,'kt',scope);
    }
    if (marketQuote(data.lme,row,report.asOf)) {
      put('alBenchmark','Annual LME aluminium cash average',data.lme.usdPerT,'USD/t','market benchmark',data.lme);
    } else if (data.lme!=null) {
      report.warnings.push('Omitted unmatched, incomplete or later LME evidence for '+row.end+'.');
    }
    return facts;
  }
  const a=collect(current),b=collect(previous);
  let total=0,present=0;
  function add(key,label,unit,value,refs,formula,reason) {
    total++;
    if (!finite(value) || refs.some(x=>!x)) {
      report.missing.push({key,group,label,reason:'Check dates, matching scope, required lines and positive denominators. '+formula});
      return;
    }
    present++;
    report.findings.push({id:[namespace,current.end,key].join('/'),group,key,label,unit,value,formula,reason,
      basis:refs[0].basis,period:current.end,knownOn:refs.map(r=>r.published).sort().at(-1),
      sources:[...new Set(refs.map(r=>r.source))],inputIds:refs.map(r=>r.id)});
  }
  const margin=x=>percent(x.alResult?.value,x.alRevenue?.value);
  const now=margin(a),before=margin(b);
  add('alMargin',measure+' margin','%',now,[a.alResult,a.alRevenue],
    measure+' / segment revenue × 100','Use only within this segment and result definition.');
  add('alMove','Segment margin change','pp',now!=null && before!=null ? now-before : null,
    [a.alResult,a.alRevenue,b.alResult,b.alRevenue],'Current margin − prior margin, both on segment revenue',
    'Check reporting changes and restated comparatives.');
  add('alPower','Group power and fuel / revenue','%',percent(a.groupPower?.value,companyLine?.value),
    [a.groupPower,companyLine],'Consolidated power and fuel / consolidated revenue × 100',
    'Includes other businesses. Cannot establish smelting cost per tonne.');
  function change(key,label,field,reason) {
    const x=a[field],y=b[field];
    add(key,label,'%',percent(x?.value-y?.value,y?.value),[x,y],
      '(Current − prior) / prior × 100',reason);
  }
  change('alVolume','Primary output change','alOutput','Production can diverge from sales and inventory changes.');
  change('alPrice','LME cash price change','alBenchmark','Annual market benchmark in USD/t. Realisations also depend on currency, mix, premia and hedging.');
  report.coverage.push({group,present,total});
  report.aluminium={version:'aluminium-v1',scope,measure};
  report.warnings.push('Keep the segment definition, group costs and market price separate. No aluminium score or forecast.');
}
