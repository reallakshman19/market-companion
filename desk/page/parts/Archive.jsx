import React,{useState} from 'react';
import {reload,send} from '../client.js';

export function Archive({days,record,clear,items}){
  const [now]=useState(()=>Date.now());
  const [message,say]=useState(''),[confirm,ask]=useState(false);
  async function action(path,data){
    say('');
    try{
      const result=await send('/personal/'+path,data);
      if(path==='backup'){
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(result)],{type:'application/json'}));
        a.download='research-'+record.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
        say('Private backup prepared');return;
      }
      if(path==='remove')ask(false);
      await reload('/personal');if(path==='remove')clear();say(result.status??(path==='age'?'Retention saved':'Snapshot removed'));
    }catch(e){say(e.message);}
  }
  return <details><summary>Manage private archive</summary>
    <p>Back up one selected record at a time, including replies and any private figures. The checksum detects changes and does not verify authorship. Import only your own backups.</p>
    <form onSubmit={e=>{
      e.preventDefault();
      const value=e.currentTarget.elements.days.value;
      action('age',{days:value?Number(value):null});
    }}>
      <label>Review after days <input name="days" type="number" min="1" defaultValue={days??''}/></label>
      <button>Save retention</button>
      <p>{days?items.filter(r=>now-r.t>=days*86400000).length+' due for review':'Review age off'} · manual removal only. Journal links are preserved.</p>
    </form>
    <label>Import research backup <input type="file" accept=".json" onChange={async e=>{
      const f=e.target.files[0];e.target.value='';
      if(f)try{await action('import',JSON.parse(await f.text()));}catch(err){say(err.message);}
    }}/></label>
    {record&&<>
      <button onClick={()=>action('backup',{id:record.id})}>Back up selected</button>
      {confirm?<><button onClick={()=>action('remove',{id:record.id,run:record.packet.run})}>Confirm removal</button>
        <button onClick={()=>ask(false)}>Cancel removal</button></>:<button onClick={()=>ask(true)}>Remove selected</button>}
    </>}
    <p role="status">{message}</p>
  </details>;
}
