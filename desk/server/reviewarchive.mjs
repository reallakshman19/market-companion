import {createHash} from 'node:crypto';

const kind='researchArchive';
function invalid(message){throw Object.assign(Error(message),{status:400});}
const digest=r=>createHash('sha256').update(JSON.stringify(r)).digest('hex');

export function archive(store){
  return {
    'POST /personal/age':({body:{days}})=>{
      if(days!==null&&(!Number.isSafeInteger(days)||days<=0))invalid('Specify positive whole days or clear the field');
      return store.putDoc('reviewSettings','age',{days});
    },
    'POST /personal/backup':({body:{id}})=>{
      const record=store.doc(kind,id);
      if(!record)invalid('Missing snapshot');
      return {format:'research-1',record,sha256:digest(record)};
    },
    'POST /personal/import':({body:{format,record,sha256}})=>{
      if(format!=='research-1'||!record||digest(record)!==sha256)invalid('Check file format and checksum');
      const {id,savedAt,packet,reply,second}=record;
      if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)||!Number.isSafeInteger(savedAt)||savedAt<=0||
        savedAt>8640000000000000||typeof packet?.run!=='string'||!packet.run||typeof packet.workflow!=='string'||
        !Array.isArray(packet.news)||!Array.isArray(packet.analysis?.metrics)||typeof reply!=='string'||typeof second!=='string')
        invalid('Invalid snapshot');
      const current=store.doc(kind,id);
      if(current){
        if(digest(current)!==sha256)invalid('Different record already uses this ID');
        return {id,status:'Already present'};
      }
      store.run('INSERT INTO docs (kind,id,json,t) VALUES (?,?,?,?)',kind,id,JSON.stringify({packet,reply,second}),savedAt);
      return {id,status:'Restored'};
    },
    'POST /personal/remove':({body:{id,run}})=>{
      const record=store.doc(kind,id);
      if(!record||record.packet.run!==run)invalid('Reselect the saved snapshot');
      if(store.get("SELECT id FROM docs WHERE kind='investmentMemo' AND json_extract(json,'$.snapshotId')=?",id))
        invalid('Keep this snapshot with its linked journal entry');
      return {removed:store.dropDoc(kind,id)};
    }
  };
}
