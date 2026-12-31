import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {model,validateResponse} from './thesis.mjs';
import {hash} from './ideaEvidence.mjs';
const filename=path=>fileURLToPath(new URL('../../'+path,import.meta.url));
export const identity=()=>hash(['engine/thesis/manifest.json','engine/thesis/inference.py','desk/server/thesis.mjs','desk/server/thesisWorker.mjs'].map(s=>fs.readFileSync(filename(s),'utf8')));
export async function openThesis(signal){
 signal.throwIfAborted();
 const child=spawn(filename('engine/thesis/venv/Scripts/python.exe'),['-I','-B','-u','-X','utf8',filename('engine/thesis/inference.py')],{stdio:['pipe','pipe','inherit'],windowsHide:true});
 const stream=createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]();
 const stop=()=>{if(child.exitCode===null)child.kill()};
 process.once('exit',stop);
 const close=()=>{signal.removeEventListener('abort',stop);process.off('exit',stop);child.stdin.end();stop()};
 child.once('error',stop);child.stdin.on('error',stop);
 signal.addEventListener('abort',stop,{once:true});
 async function line(){
  const timer=setTimeout(stop,1800000);timer.unref();
  try{
   const x=await stream.next();
   signal.throwIfAborted();
   if(x.done)throw Error('The local thesis worker stopped. Check runtime and model files.');
   return x.value;
  }finally{clearTimeout(timer)}
 }
 try{if(await line()!=='ready')throw Error('Thesis worker startup failed');}catch(e){close();throw e}
 return {close,async ask(task){
  signal.throwIfAborted();
  const {id,system,input,fields,budget}=task;
  child.stdin.write(JSON.stringify({id,system,input,fields,budget})+'\n');
  const result={...JSON.parse(await line()),model,at:new Date().toISOString()};
  validateResponse(task,result);
  return result;
 }};
}
