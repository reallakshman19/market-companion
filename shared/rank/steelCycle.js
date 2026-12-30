// Display only. Keep tubes, mining and diversified groups outside this producer pilot.
const producers = new Map([
  ['TATASTEEL','INE081A01020'], ['JSWSTEEL','INE019A01038'], ['SAIL','INE114A01011'],
  ['JINDALSTEL','INE749A01030'], ['JSL','INE220G01021'],
]);
export const isSteel = ({symbol,isin}) => producers.has(symbol) && producers.get(symbol) === isin;

export function cycleRows(security, rows, years, unit, basis) {
  if (!isSteel(security) || basis !== 'consolidated' || unit !== 'INR crore') {
    throw Error('Steel history needs a matching producer ISIN and consolidated INR crore statements.');
  }
  if (![7,8,9,10].includes(years)) throw Error('Choose 7 to 10 annual steel periods.');
  if (!rows.length) return [];
  const last = Number(rows[0].end.slice(0,4));
  return rows.filter(r => Number(r.end.slice(0,4)) > last-years && r.end.endsWith('-03-31'));
}

const finite = Number.isFinite;
function middle(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  const k = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[k] : (sorted[k-1]+sorted[k])/2;
}

// A historical comparison only. Negative profits remain in every distribution.
export function steelMeasures(rows, years, price) {
  const result = [];
  const head = rows[0];
  if (!head) return result;
  const consecutive = rows.length === years && rows.every((r,i) =>
    r.end === String(Number(head.end.slice(0,4))-i)+'-03-31' && r.months === 12);
  const put = (key,label,unit,value,fields,formula,reason,all=false) => {
    const inputs = (all ? rows : [head]).flatMap(r=>fields.map(field=>[r.end,field]));
    result.push({key,label,unit,value:finite(value)?value:null,inputs,formula,reason,
      gap:all ? 'Supply '+years+' consecutive March years, positive sales and the specified lines.' : 'Check source values, denominator and any dated matching close.'});
  };
  const profits = consecutive && rows.every(r=>finite(r.profit));
  const margins = profits && rows.every(r=>r.sales>0) ? rows.map(r=>100*r.profit/r.sales) : null;
  const median = margins && middle(margins);
  put('steelPAT','Median annual profit','INR crore',profits ? middle(rows.map(r=>r.profit)) : null,['profit'],
    'Median of annual profit including losses','Review changes in capacity, group composition and exceptional items.',true);
  put('steelMargin','Median net margin','%',median,['sales','profit'],
    'Median of annual profit / sales × 100','Gives each year equal weight regardless of sales.',true);
  put('steelGap','Margin above or below median','pp',margins ? margins[0]-median : null,['sales','profit'],
    'Latest net margin − median net margin','A high margin can make the current earnings multiple look low. This does not identify a peak.',true);
  put('steelLosses','Loss years','years',profits ? rows.filter(r=>r.profit<0).length : null,['profit'],
    'Count annual losses','Includes difficult years even when a P/E is unavailable.',true);
  put('steelConversion','Cash conversion over the cycle','×',
    profits && rows.every(r=>finite(r.cash)) && rows.reduce((n,r)=>n+r.profit,0)>0 ?
      rows.reduce((n,r)=>n+r.cash,0)/rows.reduce((n,r)=>n+r.profit,0) : null,['cash','profit'],
    'Sum of operating cash / positive sum of profits','Use actual cash flows, including cash used during losses.',true);
  put('steelUnit','EBITDA per tonne delivered','INR/t',head.deliveriesMt>0 ? 10*head.ebitda/head.deliveriesMt : null,
    ['ebitda','deliveriesMt'],'Reported EBITDA in crore × 10 / deliveries in million tonnes',
    'Consolidated EBITDA includes other operations. Use deliveries from the same perimeter.');
  put('steelSales','Revenue per tonne delivered','INR/t',head.deliveriesMt>0 ? 10*head.sales/head.deliveriesMt : null,
    ['sales','deliveriesMt'],'Revenue in crore × 10 / deliveries in million tonnes',
    'Includes other revenue. This is not a realised steel selling price.');
  put('steelPB','Price / book value','×',price>0 && head.ownerEquity>0 && head.ordinaryShares>0 ?
    price * head.ordinaryShares / (head.ownerEquity * 1e7) : null,
    ['price','ownerEquity','ordinaryShares'],'Close × closing ordinary share count / (equity attributable to owners × 10,000,000)',
    'Exclude minority interests. Check for splits and new shares between closing the books and pricing.');
  return result;
}

export function addSteel(report, snapshot) {
  const { steelYears: years, steelRows: rows, current, quote } = snapshot;
  const group='Steel cycle';
  const ready = current && rows[0]===current;
  const observations = ready ? steelMeasures(rows,years,quote?.price) : [];
  const byKey=new Map(report.facts.map(f=>[f.end+'/'+f.field,f]));
  const namespace = [report.isin,report.asOf,report.basis,'steel-v1',years].join('/');
  let present=0;
  if (!ready) report.missing.push({group,key:'steelPeriod',label:group,reason:'A March annual statement is required at this cutoff.'});
  for (const item of observations) {
    const { key,label,unit,value,formula,reason }=item;
    const refs=item.inputs.map(([end,field])=>byKey.get((field==='price'?quote?.day:end)+'/'+field));
    if (value===null || refs.some(f=>!f)) {
      report.missing.push({group,key,label,reason:item.gap+' '+formula});
      continue;
    }
    present++;
    report.findings.push({id:namespace+'/'+current.end+'/'+key,group,key,label,unit,value,formula,reason,
      period:current.end,basis:report.basis,knownOn:refs.map(f=>f.published).sort().at(-1),
      sources:[...new Set(refs.map(f=>f.source))],inputIds:refs.map(f=>f.id)});
  }
  report.coverage.push({group,present,total:observations.length||1});
  report.steel={version:'steel-v1',years,ends:rows.map(r=>r.end)};
  report.warnings.push('Steel history includes the latest year. Check acquisitions, discontinued operations and restatements before comparing margins. No margin forecast or sector score.');
}
