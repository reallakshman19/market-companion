import {readTable} from '../book/windows.js';
import {refresh,windows} from './field.js';
import {reading} from './reading.js';
import {attribution} from './attribution.js';
import {validDay} from './facts.js';

export function sourceAudit(csv,feed){
  const rows=readTable(csv,['ISIN','Kind','Name','Date','Data there, %']).filter(r=>r.Kind==='share');
  const days=Array.from({length:90},(_,i)=>{
    const day=new Date(Date.parse(feed.start)+i*86400000).toISOString().slice(0,10);
    const v=feed.days[day];
    const valid=Number.isSafeInteger(v?.at)&&v.at>0&&v.at<=feed.now&&new Date(v.at+19800000).toISOString().slice(0,10)===day&&v.mapped>0&&v.total>=v.mapped;
    return [day,valid?'Read':v?'Check mapping':'No receipt',v?.reads,v?.total,v?.mapped];
  });
  const n=days.filter(d=>d[1]==='Read').length;
  const fresh=feed.last<=feed.now&&feed.last>=feed.now-7*86400000;
  const counts=new Map(feed.counts.map(x=>[x.isin,x]));
  const seen=new Set();
  const issuers=rows.map(r=>{
    const id=r.ISIN;
    if(!id||seen.has(id))throw Error('Check missing or duplicate share ISIN');
    seen.add(id);
    const entry=counts.get(id);
    const state=!fresh?'Unavailable or stale':n<90?'Partial history':entry?.n?'Notices recorded':'No notices observed';
    return [id,r.Name,n,90-n,entry?.n??(fresh&&n===90?0:null),state,entry?.last?new Date(entry.last).toISOString():null];
  });
  return {days,issuers};
}

export function reconcile(csv,facts,d){
  const sources=sourceAudit(csv,d.receipts);
  const run=d.receipts.run;
  const audit=refresh(csv,facts,run??csv,d.today,d.rankWeights);
  const map=new Map(run?.after.map(r=>[r.isin,r]));
  const rows=audit.result.map(([id,name,prior,count,estimate,actual,gap],i)=>{
    const item=map.get(id),feed=sources.issuers[i];
    return [id,name,prior,count,estimate,item?actual:null,item?gap:null,item?(item.ranked?'Ranked locally':'Unranked locally'):'No saved run',
      item?.missing?.includes('Announcements, 90 days')?'Missing':item?'Counted':'Unknown',feed[5]];
  });
  return {...sources,rows};
}

// Economic effect is separate from the headline price signal used elsewhere.
export function effect(symbol,title){
  const t=title.toLowerCase();
  if(attribution(symbol,title).startsWith('Review'))return [0,'Check issuer'];
  if(/\b(relief|quashes|overturns|withdrawn)\b/.test(t)&&/tax|gst|penalty|fine/.test(t))return [1,'Relief reported. Verify residual liability'];
  if(/weak demand|early delinquency|supply (?:cut|to .* by a third)|cyber(?:security| security| fraud)|ransomware|outage|technical glitch|services down|prosecution|orders probe|tax (?:penalty|arrears|notices)|tax & penalty|fraud probe|issues crl|receives claim|sample unsafe/.test(t))return [-1,'Operational, collection or regulatory risk'];
  if(/study may proceed/.test(t))return [1,'Study authorised. Approval for sale remains uncertain'];
  if(/\b(l1|bidder|may|could|seeks|mou|term sheet|eyes|plans|targets)\b|\?/.test(t))return [0,'Conditional outcome'];
  if(/\b(order|contract|contracts|orders) (?:from|with)\b/.test(t)&&/\bfrom\b/.test(t)){
    const buyer=t.split(/\bfrom\b/).at(-1).replace(/[^a-z]/g,'');
    if(buyer.includes(symbol.toLowerCase().replace(/[^a-z]/g,'')))return [0,'Possible customer rather than supplier'];
  }
  if(/\breceives?\b.*\b(orders?|contracts?)\b.*\b(?:from|at)\b/.test(t))return [0,'Confirm which party won the order'];
  if(/\b(wins?|bags?|secures?|receives?|securing)\b.*\b(orders?|projects?|contracts?|rights|approval|deal)\b|contract win|supply pact|power purchase pacts|usfda .*clearance|study may proceed|solar sales|commissions? .*capacity|commissioning .*project/.test(t))return [1,'Reported commercial or operating progress. Check margin'];
  return [0,'No demonstrated operating effect'];
}
export function challenge(list){
  const seen=new Set(),urls=new Set();
  return list.map(r=>{
    const ref=r.expected??r.direction;
    if(!r.id||!r.title||!r.symbol||!/^https:\/\//.test(r.source)||seen.has(r.id)||urls.has(r.source)||![-1,0,1].includes(ref))throw Error('Check IDs, source URLs and direction labels');
    seen.add(r.id);urls.add(r.source);
    const old=reading(r.title).signal,[value,reason]=effect(r.symbol,r.title);
    return [r.id,r.symbol,ref,old,value,ref===old?'Agree':'Review',ref===value?'Agree':'Review',reason,r.title,r.source];
  });
}
export function documents(list){
  const seen=new Set();
  return list.flatMap(r=>{
    const id=r.symbol+'/'+r.period;
    if(!r.symbol||!r.period||seen.has(id))throw Error('Check issuer and quarter');
    seen.add(id);
    const m=r.archive?.match(/^https:\/\/nsearchives\.nseindia\.(?:com|in)\/corporate\/(?:ixbrl\/)?[^?#]*?_(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(\d{2})[_.]/);
    const day=m&&m[3]+'-'+m[2]+'-'+m[1];
    const [month,year]=r.period.split(' ');
    const end={Mar:'31-03',Jun:'30-06',Sep:'30-09',Dec:'31-12'}[month]+'-'+year;
    const valid=m&&validDay(day)&&+m[4]<24&&+m[5]<60&&+m[6]<60;
    const stamp=valid?day+' '+m.slice(4).join(':'):null;
    return ['sales','profit','eps'].map(field=>{
      const a=r[field],b=r.reported?.[field],digits=field==='eps'?2:0;
      const ok=valid&&r.sym===r.symbol&&r.end===end&&validDay(end.split('-').reverse().join('-'))&&
        day>end.split('-').reverse().join('-')&&validDay(r.published)&&r.published>end.split('-').reverse().join('-')&&r.scope==='Consolidated'&&Number.isFinite(a)&&Number.isFinite(b);
      const diff=ok?+(a-b).toFixed(6):null;
      const state=!ok?'Unverified':Math.abs(diff)<=0.5*10**-digits?'Within rounding':'Check basis';
      let basis='',candidate=null;
      if(ok&&field==='sales'&&Number.isFinite(r.excise)&&r.excise>=0&&r.excise<=b){
        basis='Sales less excise';candidate=+(b-r.excise).toFixed(6);
      }
      if(ok&&field==='eps'&&Number.isFinite(r.diluted)){
        basis='Diluted EPS';candidate=r.diluted;
      }
      if(ok&&field==='eps'&&Number.isFinite(r.shareFactor)&&r.shareFactor>0&&/^https:\/\//.test(r.actionLink)){
        basis='Basic EPS / '+r.shareFactor;candidate=+(b/r.shareFactor).toFixed(6);
      }
      const agreement=candidate==null?null:Math.abs(+(candidate-a).toFixed(6))<=0.5*10**-digits?'Consistent':'Review';
      return [id,field,a,b,diff,state,r.published,stamp,valid&&day!==r.published?'Different day':'',r.archive,r.source,basis,candidate,agreement,field==='eps'?r.actionLink:null];
    });
  });
}
export function checkpoints(csv,start,today){
  const days=windows(csv,start,today);
  return [7,14].map(n=>{
    const group=days.slice(0,n),recorded=group.filter(r=>r[3].startsWith('Recorded'));
    const gap=recorded.filter(r=>r[3]==='Recorded with gap').length;
    const missing=group.filter(r=>['Missing','Duplicate','Invalid'].includes(r[3])).length;
    return [n,group.at(-1)[1],recorded.length,gap,missing,n-recorded.length-missing,
      group.at(-1)[1]>today?'Pending':recorded.length<n||gap?'Review gaps':'Recorded'];
  });
}
