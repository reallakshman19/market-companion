import {archive} from './reviewarchive.mjs';
import {randomUUID} from 'node:crypto';
import {preferences} from '../../shared/rank/exposure.js';

function invalid(message){throw Object.assign(Error(message),{status:400});}
export function savedReview(store){
  return {age:store.doc('reviewSettings','age')?.days,limits:store.doc('reviewSettings','limits')?.limits??{},
    snapshots:store.all("SELECT id,t,json_extract(json,'$.packet.run') run,json_extract(json,'$.packet.workflow') workflow FROM docs WHERE kind='researchArchive' ORDER BY t DESC")};
}
export function retention(store){
  return {
    ...archive(store),
    'POST /personal/limits':({body})=>{
      let limits;
      try{limits=preferences(body.limits);}catch(e){invalid(e.message);}
      return store.putDoc('reviewSettings','limits',{limits});
    },
    'POST /personal/retain':({body})=>{
      const {packet,reply='',second=''}=body;
      if(typeof packet?.run!=='string'||!packet.run||typeof packet.workflow!=='string'||!Array.isArray(packet.news)||
         !Array.isArray(packet.analysis?.metrics)||typeof reply!=='string'||typeof second!=='string')invalid('Invalid research snapshot');
      const data={packet,reply,second};
      const existing=store.get("SELECT id FROM docs WHERE kind='researchArchive' AND json=?",JSON.stringify(data));
      if(existing)return {id:existing.id};
      const id=randomUUID();
      store.putDoc('researchArchive',id,data);
      return {id};
    },
    'POST /personal/restore':({body})=>store.doc('researchArchive',String(body.id))??invalid('Saved snapshot not found')
  };
}
