import { Archive } from './Archive.jsx';
import React,{useState} from 'react';
import {send} from '../client.js';
import {assess} from './packet.js';
import {Table} from './ReviewTable.jsx';

export function Restore({items=[],age,id}){
  const [record,show]=useState(null),[msg,say]=useState('');
  async function load(key){
    say('');show(null);
    if(!key)return;
    try{show(await send('/personal/restore',{id:key}));}catch(e){say(e.message);}
  }
  function download(){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
    a.download='snapshot-'+record.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }
  return <>
    {id?<button onClick={()=>load(id)}>Open linked evidence</button>:<label>Restore private snapshot <select value={record?.id??''} onChange={e=>load(e.target.value)}>
      <option value="">Choose saved evidence</option>{items.map(x=><option key={x.id} value={x.id}>{x.workflow} · {x.run} · {new Date(x.t).toISOString()}</option>)}
    </select></label>}
    {!id&&<Archive key={record?.id} record={record} days={age} items={items} clear={()=>show(null)}/>}
    {msg&&<p>{msg}</p>}
    {record&&<section>
      <p>Frozen evidence · {record.packet.run} <button onClick={download}>Download restored record</button></p>
      <textarea aria-label="Restored evidence" readOnly rows={6} value={JSON.stringify(record.packet,null,2)}/>
      {[record.reply,record.second].map((text,i)=>{
        if(!text)return null;
        let result;
        try{result=assess(record.packet,text);}catch(e){return <p key={i}>{e.message}</p>;}
        return <div key={i}><Table name={'restored claims '+(i+1)} columns={['Reference','Claim','Record','Status']} rows={result.rows}/>
          <textarea aria-label={'Restored answer '+(i+1)} readOnly rows={4} value={text}/></div>;
      })}
    </section>}
  </>;
}
