import {statementDiff} from "./statementDiff.mjs";
import {researchLog} from './researchLog.mjs';
import {dayNumber} from './clock.mjs';
import {periodOf,periodText,periodsOf} from './calc/company.mjs';
import {validDay} from '../../shared/rank/facts.js';
import {benchmarks} from '../../shared/rank/valuationStudy.js';

const fields=['sales','profit','op','eps','assets','capital','reserves','debt','deposits','cash','free','interest','pbt'];
function validate(items,held,today){
  if(!Array.isArray(items)||!items.length||new Set(items.map(x=>x.key)).size!==items.length)throw Error('Select unique holdings');
  for(const r of items){
    if(!held.some(h=>h.key===r.key&&h.symbol===r.symbol)||!validDay(r.asOf)||r.asOf>today||
      !/^https:\/\//.test(r.source)||typeof r.bank!=='boolean'||typeof r.sector!=='string'||!Array.isArray(r.annual)||!r.annual.length||
      !Array.isArray(r.quarters)||[r.book,r.pe].some(v=>v!=null&&!Number.isFinite(v)))throw Error('Check holding, reporting date and source');
    for(const rows of [r.annual,r.quarters]){
      let last=0;
      for(const x of rows){
        const t=periodOf(x.end);
        if(typeof x.end!=="string"||!/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 20[0-9]{2}$/.test(x.end)||!t||t<=last||new Date(Date.UTC(Math.floor(t/100),t%100,0)).toISOString().slice(0,10)>r.asOf||[...fields,'gnpa','nnpa'].some(k=>x[k]!=null&&!Number.isFinite(x[k]))||
          rows===r.annual&&(!['standalone','consolidated'].includes(x.basis)||![12,15].includes(x.months)||x.year!==Math.floor(t/100)))throw Error('Check periods, scope and numeric inputs');
        last=t;
      }
    }
  }
}
export function combine(r,p){
  const annual=new Map((r?.annual??[]).map(x=>[periodOf(x.end),x]));
  const quarters=new Map((r?.quarters??[]).map(x=>[periodOf(x.end),x]));
  for(const t of periodsOf(p.income)){
    if(p.incomeKind!=='consolidated'||annual.has(t))continue;
    const i=p.income,b=p.balanceKind==='consolidated'?p.balance:null;
    const back=periodsOf(p.income).filter(x=>x<t)[0];
    annual.set(t,{months:back===t-100?12:null,end:periodText(t),year:Math.floor(t/100),basis:p.incomeKind,source:'Upstox',received:p.incomeAt,
      sales:i.revenue?.[t],profit:i.net_profit?.[t],eps:i.eps?.[t],assets:b?.total_asset?.[t],
      cash:p.cashKind==='consolidated'?p.cash?.operating?.[t]:null});
  }
  if(p.quartersKind==='consolidated')for(const t of periodsOf(p.quarters)){
    if(!quarters.has(t))quarters.set(t,{end:periodText(t),eps:p.quarters.eps?.[t],profit:p.quarters.net_profit?.[t],source:'Upstox',received:p.quartersAt});
  }
  const recent=(m,n)=>[...m].sort(([a],[b])=>a-b).slice(-n).map(([,x])=>x);
  return {...r,annual:recent(annual,5),quarters:recent(quarters,4)};
}
export async function dossier({store,portfolio,companies,symbols,clock,tokens},body={}){
  const today=clock.today(),held=portfolio.overview(null).holdings.filter(h=>h.asset==='share');
  const doc='dailyStatements',saved=store.doc(doc,'local')?.items??[];
  const map=new Map(saved.map(r=>[r.key,r]));
  if(body.items){
    validate(body.items,held,today);
    for(const r of body.items){
      if(map.get(r.key)?.asOf>r.asOf)throw Error('Newer history already saved');
      const clean=(x,keys)=>Object.fromEntries(keys.filter(k=>x[k]!=null).map(k=>[k,x[k]]));
      map.set(r.key,{...clean(r,['symbol','key','bank','sector','source','asOf','book','pe']),
        annual:r.annual.map(x=>clean(x,['end','year','basis','months',...fields])),
        quarters:r.quarters.map(x=>clean(x,['end','eps','gnpa','nnpa']))});
    }
    store.putDoc(doc,'local',{items:[...map.values()]});
  }
  if(body.clear===true){map.clear();store.putDoc(doc,'local',{items:[]});}
  const prices=k=>store.all('SELECT day,c FROM candles_day WHERE key=? AND day<=? ORDER BY day DESC LIMIT 1500',k,dayNumber(today)).reverse();
  const rows=[],checks=[];
  const parts=['income','balance','cash','quarters'];
  const connected=()=>Boolean(tokens?.read());
  let authFailed=false;
  for(const h of held){
    const s=symbols?.get(h.key);
    let problem;
    const read=()=>s?.isin&&companies?companies.partsOf(s.isin):{};
    const before=read(),available=connected()&&!authFailed;
    if(body.refresh&&available&&companies&&s?.isin){
      try{problem=await companies.load(s,{parts,background:true,actions:false,force:body.force===true});}
      catch{problem=true;}
    }
    if(problem?.code==='token')authFailed=true;
    const p=read();
    if(body.refresh)for(const name of parts){
      const at=p[name+'At'],changed=at!==before[name+'At'];
      const updated=JSON.stringify(p[name])!==JSON.stringify(before[name]);
      const status=!s?.isin?'No mapping':!available?'Disconnected':problem&&!changed?'Refresh failed':!p[name]?'Missing':p[name+'Empty']?'No new data · retained cache':
        !changed?'Cached':updated?'Changed':'Checked, same values';
      checks.push({symbol:h.symbol,name,status,at:at??null,basis:p[name+'Kind']});
    }
    const r=map.get(h.key);
    const stale=s?.isin?parts.filter(k=>companies?.stalePart?.(s.isin,k)):[];
    rows.push({...combine(r,p),comparison:statementDiff(r,p,stale),key:h.key,symbol:h.symbol,prices:prices(h.key),
      status:problem?'Refresh incomplete':p.incomeAt?'Cache checked '+new Date(p.incomeAt).toISOString().slice(0,10):'No provider history'});
  }
  const log=researchLog(store,today,held,body);
  const receipt='statementRefresh';
  if(body.clear)store.dropDoc(receipt,'recent');
  if(body.refresh){
    const history=store.doc(receipt,'recent')?.history??[];
    store.putDoc(receipt,'recent',{history:[...history,{time:clock.now(),forced:body.force===true,checks}].slice(-2)});
  }
  const refresh=(store.doc(receipt,'recent')?.history??[]).map(x=>({...x,checks:x.checks.filter(c=>held.some(h=>h.symbol===c.symbol))}));
  return {rows,index:prices(benchmarks[0]),today,connected:connected()&&!authFailed,refresh,log:log.finish?log.finish(rows):log};
}
