// Descriptive filing evidence. No ranking input or fitted rule.
const producers=new Map([
  ['ULTRACEMCO',['INE481G01011','consolidated','Total sales after intercompany eliminations']],
  ['SHREECEM',['INE070A01015','standalone','Cement and clinker sales']],
  ['AMBUJACEM',['INE079A01024','consolidated','CLC sales']],
]);
export function cementScope({symbol,isin}) {
  const meta=producers.get(symbol);
  return meta && meta[0]===isin ? {basis:meta[1],scope:meta[2]} : null;
}

const group='Cement operations';
const positive=n=>Number.isFinite(n) && n>0;
export function addCement(report,{current,previous}) {
  if (current?.cement==null) return;
  const spec=cementScope(report);
  if (!spec || report.type!=='company' || report.basis!==spec.basis ||
      report.unit!=='INR crore' || current.months!==12 || !current.end.endsWith('-03-31')) {
    report.warnings.push('Skipped cement data. Check producer, accounting basis, INR crore and March year end.');
    return;
  }
  const prefix=[report.isin,report.asOf,spec.basis,'cement-v1'].join('/');
  function collect(row) {
    const data=row?.cement;
    if (data==null) return {};
    if (row.months!==12 || data.scope!==spec.scope || !positive(data.volumeMt)) {
      report.warnings.push('Check '+row.end+' volume in million tonnes for '+spec.scope+'.');
      return {};
    }
    function fact(field,label,value,unit) {
      if (!Number.isFinite(value) || value<0) return;
      const {end,months,source,published,location}=row;
      const item={id:[prefix,end,field].join('/'),field,label,value,unit,end,months,source,
        published,location,basis:spec.basis};
      report.facts.push(item);
      return item;
    }
    return {
      sales:report.facts.find(f=>f.end===row.end && f.field==='sales' && positive(f.value)),
      volume:fact('cementMt',spec.scope,data.volumeMt,'Mt'),
      energy:fact('cementEnergy','Power and fuel',data.powerFuel,report.unit),
      freight:fact('cementFreight','Freight and forwarding',data.freight,report.unit),
    };
  }
  const a=collect(current);
  const b=previous?.source===current.source && previous.published===current.published ? collect(previous) : {};
  if (previous?.cement && !b.volume) report.warnings.push('For changes, use the comparative column of the same filing and scope.');
  let present=0,total=0;
  function add(key,label,unit,refs,calculate,formula,reason) {
    total++;
    const value=refs.every(Boolean) ? calculate(...refs.map(x=>x.value)) : null;
    if (!Number.isFinite(value)) {
      report.missing.push({key,label,group,reason:'Check scope, dates and inputs. '+formula});
      return;
    }
    present++;
    report.findings.push({id:[prefix,current.end,key].join('/'),key,label,group,value,unit,formula,reason,
      basis:spec.basis,period:current.end,knownOn:current.published,sources:[current.source],inputIds:refs.map(r=>r.id)});
  }
  add('cementVolume','Sales volume change','%',[a.volume,b.volume],(v,w)=>100*(v/w-1),
    '(Current volume / prior volume − 1) × 100','Check acquisitions and consolidation dates before assuming organic growth.');
  function perT(key,label,ref,reason) {
    add(key,label+' per tonne','INR/t',[ref,a.volume],(amount,v)=>amount*10/v,
      label+' (INR crore) × 10 / '+spec.scope+' (Mt)',reason);
  }
  const blended='Company totals can include other products. This ratio cannot isolate the cement selling price.';
  perT('cementRevenue','Operating revenue',a.sales,blended);
  add('cementMove','Revenue per tonne change','%',[a.sales,a.volume,b.sales,b.volume],
    (x,v,y,w)=>100*((x/v)/(y/w)-1),'((Revenue / volume) current ÷ (revenue / volume) prior − 1) × 100',blended);
  perT('cementPower','Power and fuel',a.energy,'Includes other operations. Check fuel mix and plant utilisation.');
  perT('cementTransport','Freight and forwarding',a.freight,'Distance and product mix can change this allocation.');
  report.coverage.push({group,present,total});
  report.cement={version:'cement-v1',...spec};
  report.warnings.push('Blended figures include changes in business mix. Check acquisitions and revenue reclassifications. No cement score or forecast.');
}
