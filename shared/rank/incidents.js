import {validDay} from './facts.js';
import {events,signal} from './economicEvents.js';

// An incident family can have conflicting updates. Keep each underlying report.
const themes=[
 ['Flight disruption',/airline.*disrupt|flight.*(?:cancel|delay|disrupt)|(?:cancel|delay|disrupt).*flight|azure.*(?:outage|hit)|stranded passengers/i],
 ['Fugitive proceedings',/fugitive|economic offender/i],
 ['Pardon',/pardon|turns approver/i],
 ['Cyber incident',/cyber.?security incident|cyber.?attack|cyber.?fraud|cyber (?:incident|breach)|data (?:leak|breach)|siphon|unauthori[sz]ed (?:transaction|debit)|phishing|otp (?:system|fraud)|hacked|ransomware|money stolen/i],
 ['Service disruption',/outage|service interruption|payment failure|failed upi|net.?banking.*down|disruption.*banking|restores? .*banking|technical glitch/i],
 ['Tax dispute',/vat dispute|penalty.*commercial tax|tax penalty|tax demand|gst (?:demand|notice|penalty|relief|order|evasion)|income tax (?:notice|department)|tax dispute/i],
 ['Enforcement',/orders? probe|regulatory probe|sebi (?:bars|orders|fines|penalises)|show.cause|penalty order|ed raids|cbi (?:probe|arrest)/i],
 ['Governance',/resign|steps? down|quits? (?:as|board)|leaves? board|chief .*exits?/i],
 ['Product safety',/unsafe|recall[s]? (?:of |batch|vehicles|units|cars)|orders? .*recall/i],
 ['Facility incident',/factory fire|fire (?:incident|at|breaks)|plant (?:fire|blast)|building fire|explosion|supplier.*fire/i],
 ['Recovery case',/fugitive|loan fraud|bank fraud|fraud case|fraud.*court|court.*fraud/i],
 ['Capital return',/buy.?back|share repurchase/i],
 ['Distribution',/stock split|share split|bonus issue|bonus shares/i],
 ['Listing',/\bipo\b|initial public offer/i],
 ['Price revision',/price hike|hikes? prices|raise prices|price increase/i],
 ['Earnings',/quarterly results|net profit|profit (?:falls|jumps|drops)|revenue growth/i]
];
const selectors=[
 ['cfo',/\bcfo\b|chief financial officer/i],['ceo',/\bceo\b|chief executive/i],['director',/founder|board member|director/i],
 ['indirect tax',/\bgst|value added tax/i],['direct tax',/income.tax/i],['customer',/customer|client/i],
 ['supplier',/supplier|vendor/i],['flight',/flight|airline/i],['food',/rice|food|fssai/i]
];
const milestones=[['Mitigation',/restor|relief|reverse[sd]|recovery|recovered|contains|stays |resumes?|no loss|denies|appeal/i],
 ['Investigation',/investigat|arrest|police|detain|probe/i],['Market reaction',/shares?|stock price|plunge|crash/i]];
export function classify(text){
  const theme=themes.find(([,re])=>re.test(text))?.[0];
  const stage=milestones.find(([,re])=>re.test(text))?.[0]??'Report';
  const actor=selectors.find(([,re])=>re.test(text))?.[0];
  const person=text.match(/\b[A-Z][a-z]{2,} [A-Z][a-z]{2,}(?= (?:declared|granted|resigns|quits|case|fraud))/)?.[0];
  return {theme,stage,actor,person};
}
export function incidents(groups,window){
  const families=[];
  for(const g of groups){
    const symbol=g.id.split('|')[0],text=g.sources[0].title,info=classify(text);
    const {theme,actor,person}=info;
    const safe=theme&&!['Earnings','Enforcement','Listing'].includes(theme)&&g.role!=='unclear';
    const same=f=>f.symbol===symbol&&f.theme===theme&&f.role===g.role&&
      Math.abs(Date.parse(f.day)-Date.parse(g.day))<=window*86400000&&
      !(person&&f.person&&person!==f.person)&&
      !(actor&&f.actor&&actor!==f.actor&&['Governance','Tax dispute','Facility incident'].includes(theme));
    let family=safe&&families.find(same);
    if(!family){
      family={symbol,theme:theme??'Unclassified',day:g.day,role:g.role,actor,person,id:g.id,updates:[]};
      families.push(family);
    }
    family.actor??=actor;family.person??=person;
    family.updates.push({id:g.id,stage:info.stage,day:g.day,direction:g.direction,sources:g.sources});
  }
  return families.map(f=>({...f,conflict:new Set(f.updates.map(x=>x.direction)).size>1}));
}
export function evaluate(sample,window,grouping){
  if(!Array.isArray(sample)||!sample.length||new Set(sample.map(x=>x.url)).size!==sample.length||sample.some(x=>typeof x.symbol!=='string'||!x.symbol||!validDay(x.day)||
    typeof x.title!=='string'||!x.title||!/^https?:\/\//.test(x.url)||![-1,0,1].includes(x.label)||x.anchor==null))throw Error('Check issuer, date, headline, URL, label and anchor');
  const stories=sample.map(x=>({...x,direct:[x.symbol]}));
  const sets=new Map(),counts={hit:0,falseAlarm:0,miss:0,unclear:0,pairs:0,wrong:0,split:0};
  const labels=new Map(),pred=new Map(),both=new Map();
  const add=(map,k)=>{const n=map.get(k)??0;map.set(k,n+1);return n;};
  const rows=stories.map(x=>{
    if(!sets.has(x.symbol)){
      const groups=events(stories,x.symbol,x.symbol,'2099-12-31',grouping);
      sets.set(x.symbol,new Map(incidents(groups,window).flatMap(f=>f.updates.flatMap(u=>u.sources.map(s=>[s.url,f.id])))));
    }
    const id=sets.get(x.symbol).get(x.url),v=signal(x.symbol,x.title).direction;
    if(!id)throw Error('Unmatched report');
    if(v===-1)counts[x.label===-1?'hit':'falseAlarm']++;
    else if(x.label===-1)counts.miss++;
    if(v===0)counts.unclear++;
    const k=JSON.stringify([x.symbol,x.anchor]);
    const tp=add(both,JSON.stringify([id,k]));
    counts.pairs+=tp;counts.wrong+=add(pred,id)-tp;counts.split+=add(labels,k)-tp;
    return [x.symbol,x.title,x.label,v,x.anchor,id,x.url];
  });
  return {counts,rows};
}
