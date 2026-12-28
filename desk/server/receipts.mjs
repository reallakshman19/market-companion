import {istDate,addDays} from './clock.mjs';
import {snapshotOf} from './decisions.mjs';

export function recordFeed(store,now,total,mapped){
  const day=istDate(now),old=store.doc('progress','feedDays')?.days??{};
  const days=Object.fromEntries(Object.entries(old).filter(([d])=>d>=addDays(day,-89)&&d<=day));
  days[day]={at:now,total,mapped,reads:(days[day]?.reads??0)+1};
  store.putDoc('progress','feedDays',{days});
}
export function receipts(store,now){
  const today=istDate(now),start=addDays(today,-89);
  const first=Date.parse(start+'T00:00:00+05:30');
  const counts=store.all('SELECT isin,count(*) AS n,max(at) AS last FROM announcements WHERE at BETWEEN ? AND ? GROUP BY isin',first,now);
  const days=store.doc('progress','feedDays')?.days??{};
  const latest=store.doc('rankingHistory','latest');
  const out={days,counts,today,now,start,last:store.doc('progress','announcements')?.last};
  if(latest?.run){
    try{
      const snap=snapshotOf(store,latest.run);
      out.run={id:latest.run,day:snap.day,known:snap.known,after:snap.rows.map(({isin,data,ranked,missing})=>({isin,data,ranked,missing}))};
    }catch{out.warning='Could not verify the saved ranking. Use a separate export.';}
  }
  return out;
}
