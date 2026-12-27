import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';
import { validDay } from '../rank/facts.js';

export function readTable(text, required) {
  const [header, ...rows] = parseCatalogueCsv(text.replace(/^\uFEFF/, ''));
  if (!header || required.some(k => !header.includes(k))) throw Error('Required columns · ' + required.join(', '));
  if (new Set(header).size !== header.length || rows.some(r => r.length !== header.length)) throw Error('Check the CSV column count and headings');
  return rows.map(r => Object.fromEntries(header.map((k, i) => [k, r[i].trim()])));
}

export function growthCases(text) {
  const rows = readTable(text, ['company', 'published', 'net23', 'net26']);
  return rows.map(row => {
    const target = row.published !== '' && Number.isFinite(+row.published) ? +row.published : null;
    const matches = [], values = ['net', 'EPS', 'PBT', 'OP'].map(key => {
      const a = Number(row[key + '23']), b = Number(row[key + '26']);
      if (!(a > 0 && b > 0 && Number.isFinite(b / a))) return null;
      const value = 100 * (Math.cbrt(b / a) - 1);
      if (target != null && Math.abs(value - target) < 0.5) matches.push(key);
      return Number(value.toFixed(6));
    });
    return [row.company, target, ...values, target == null ? 'Missing target' : matches.join(', ') || 'No match'];
  });
}

export function fieldWindows(text, days) {
  const rows = readTable(text, ['Date (Muscat)', 'Observation source', 'Rank date', 'Evidence gap']);
  return [7, 14].map(length => {
    const window = days.slice(0, length), dates = new Set(window.filter(d => !d.future).map(d => d.day));
    const entered = new Set(), seen = new Set(), closes = new Set(), duplicates = new Set(), warnings = new Set();
    for (const r of rows) {
      const day = r['Date (Muscat)'];
      if (!dates.has(day)) continue;
      if (entered.has(day)) duplicates.add(day);
      entered.add(day);
      if (!r['Observation source']) { warnings.add(day); continue; }
      seen.add(day);
      const close = r['Rank date'];
      if (validDay(close) && dates.has(close) && close <= day) closes.add(close);
      else warnings.add(day);
      if (r['Evidence gap'] && !/^(none|no|0|—)$/i.test(r['Evidence gap'])) warnings.add(day);
    }
    return [length, window.at(-1)?.day, seen.size, closes.size, duplicates.size, warnings.size,
      [...dates].filter(d => !seen.has(d)).join(', '), length - dates.size];
  });
}

export function checkpoint(text,days){
  const data=readTable(text,['Date (Muscat)','Observation source','Rank date','Evidence gap']);
  const ledger=days.map(({day,future,current})=>{
    const records=data.filter(r=>r['Date (Muscat)']===day);
    const row=records[0],close=row?.['Rank date'],gap=row?.['Evidence gap'];
    const flags=[];
    if(records.length>1)flags.push('Duplicate');
    if(row&&!row['Observation source'])flags.push('Missing source');
    if(row&&(!validDay(close)||close>day))flags.push('Check rank date');
    if(gap&&!/^(none|no|0|—)$/i.test(gap))flags.push('Evidence gap');
    const state=future?'Future':flags.length?flags.join(', '):row?'Recorded':current?'Due or missing':'Missing';
    return [day,state,future?null:close,future?null:gap];
  });
  const summaries=[7,14].map(n=>{
    const window=ledger.slice(0,n),count=s=>window.filter(r=>s.includes(r[1])).length;
    const verified=count(['Recorded']),pending=count(['Future','Due or missing']),missing=count(['Missing']);
    return [n,window.at(-1)[0],verified,missing,n-pending-missing-verified,pending,
      pending?'In progress':verified===n?'Coverage complete · review quality':'Review gaps'];
  });
  return {ledger,summaries,ignored:data.filter(r=>!days.some(d=>d.day===r['Date (Muscat)']&&!d.future)).length};
}

export function fieldQuality(text,days){
  const rows=readTable(text,['Date (Muscat)','Observation source','Rank date','Evidence gap']);
  const used=new Set();
  return days.flatMap(({day,future})=>{
    if(future)return [];
    const records=rows.filter(r=>r['Date (Muscat)']===day);
    return records.map(r=>{
      const close=r['Rank date'],valid=validDay(close)&&close<=day;
      const lag=valid?(Date.parse(day)-Date.parse(close))/86400000:null;
      const repeated=valid&&used.has(close);
      if(valid)used.add(close);
      const count=k=>/^\d+$/.test(r[k])?Number(r[k]):null;
      const ranked=count('Ranked shares'),total=count('Shares'),facts=count('Fact rows'),answers=count('Answer rows');
      const notes=[];
      if(!valid||!r['Observation source'])notes.push('Check date or source');
      if(records.length>1)notes.push('Duplicate date');
      if([ranked,total,facts,answers].includes(null)||ranked>total)notes.push('Check counts');
      if(ranked===0)notes.push('No ranked shares');
      if(repeated)notes.push('Repeated close');
      if(r['Evidence gap']&&!/^(none|no|0|—)$/i.test(r['Evidence gap']))notes.push('Reported gap');
      return [day,close,lag,ranked,total,total&&ranked!=null&&ranked<=total?100*ranked/total:null,facts,answers,notes.join(', ')||'Review source'];
    });
  });
}
