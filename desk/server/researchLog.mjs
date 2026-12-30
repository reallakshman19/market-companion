import {validDay} from '../../shared/rank/facts.js';
import {periodOf} from './calc/company.mjs';

const kind='deskResearchLog';
function fail(message){throw Object.assign(Error(message),{status:400});}
const positive=x=>Number.isFinite(x)&&x>0;
function observation(x,today){
  const {symbol,date,stamp,source,price,pe,bankSource}=x;
  if(!validDay(date)||date>today||typeof stamp!=='string'||!/^([1-9]|1[0-2]):[0-5]\d [ap]\.m\.$/.test(stamp)||
    !positive(price)||!positive(pe)||!/^https:\/\//.test(source))fail('Check snapshot date, clock, source and multiples');
  const [hour,minutes]=stamp.split(/[ :]/).map(Number);
  const tick=Number(date.replaceAll('-',''))*1440+(hour%12+(stamp.includes('p.m.')?12:0))*60+minutes;
  let last=0;
  const bank=x.bank?.map(({end,gnpa,nnpa})=>{
    const t=periodOf(end);
    if(!/^https:\/\//.test(bankSource)||!t||t<=last||new Date(Date.UTC(Math.floor(t/100),t%100,0)).toISOString().slice(0,10)>date||
      ![gnpa,nnpa].every(v=>Number.isFinite(v)&&v>=0&&v<=100))fail('Check standalone asset quality periods and percentages');
    last=t;
    return {end,gnpa,nnpa};
  });
  return {symbol,date,stamp,tick,source,price,pe,bank,bankSource};
}
export function researchLog(store,today,held,body){
  const log=store.doc(kind,'local')??{};
  const quotes=log.quotes??[],versions=log.versions??[],runs=log.runs??[];
  if(body.clear===true){store.dropDoc(kind,'local');return {quotes:[],versions:[],runs:[]};}
  if(body.observations){
    const list=body.observations;
    if(!Array.isArray(list)||!list.length||new Set(list.map(x=>x.symbol)).size!==list.length)fail('Supply unique issuer observations');
    const accepted=list.filter(x=>held.some(h=>h.symbol===x.symbol)).map(x=>observation(x,today));
    if(!accepted.length)fail('No held issuers in this file');
    let changed=0,older=0;
    for(const x of accepted){
      const prior=quotes.findLast(y=>y.symbol===x.symbol);
      if(prior?.tick>x.tick){older++;continue;}
      if(JSON.stringify(x)!==JSON.stringify(prior)){quotes.push(x);changed++;}
    }
    runs.push({day:today,held:accepted.length,changed,older,excluded:list.length-accepted.length});
  }
  const active=()=>({quotes:quotes.filter(x=>held.some(h=>h.symbol===x.symbol)),versions:versions.filter(x=>held.some(h=>h.key===x.key)),runs});
  return {finish(rows){
    if(body.items||body.observations||body.refresh){
      for(const r of rows){
        if(!r.annual.length&&!r.quarters.length)continue;
        const {key,symbol,annual,quarters,asOf,source,pe,book,bank,sector}=r;
        const snapshot={key,symbol,annual,quarters,asOf,source,pe,book,bank,sector};
        const prior=versions.findLast(x=>x.key===key);
        if(JSON.stringify(prior?.snapshot)!==JSON.stringify(snapshot))versions.push({key,symbol,day:today,snapshot});
      }
      store.putDoc(kind,'local',{quotes,versions,runs});
    }
    return active();
  }};
}
