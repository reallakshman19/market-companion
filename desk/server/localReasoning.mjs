import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
const file=n=>fileURLToPath(new URL('../../engine/'+n,import.meta.url));
const seen=new Map();
async function verify(signal){
 const manifest=JSON.parse(await readFile(file('runtime.json'),'utf8'));
 for(const [name,expected] of Object.entries(manifest)){
   signal.throwIfAborted();
   const path=file(name),s=await stat(path),id=[s.size,s.mtimeMs,s.ctimeMs,expected].join(':');
   if(seen.get(path)===id)continue;
   const h=createHash('sha256');
   for await(const block of createReadStream(path,{signal,highWaterMark:1048576}))h.update(block);
   if(h.digest('hex')!==expected)throw Error('Local runtime checksum mismatch. Restore the engine folder.');
   seen.set(path,id);
 }
}
export async function local(signal){
 await verify(signal);
 signal.throwIfAborted();
 const child=spawn(file('python/python.exe'),['-I','-S','-B','-u','-X','utf8',file('local_api.py')],{
   stdio:['pipe','pipe','ignore'],windowsHide:true,signal,
   env:Object.fromEntries(['SystemRoot','TEMP','TMP','WINDIR','PROCESSOR_ARCHITECTURE'].map(x=>[x,process.env[x]]))});
 child.stdin.on('error',()=>{});
 const close=()=>child.stdin.end();
 process.once('exit',close);
 const startup=setTimeout(()=>child.kill(),15*60*1000);
 const line=await new Promise((resolve,reject)=>{
   createInterface({input:child.stdout}).once('line',resolve);
   child.on('error',()=>reject(Error('Could not start the local model.')));
   child.once('close',()=>{process.removeListener('exit',close);reject(Error('Local model stopped. Check the installation and free memory.'))});
 }).finally(()=>clearTimeout(startup));
 try{
  const cfg=JSON.parse(line);
  if(new URL(cfg.url).hostname!=='127.0.0.1'||cfg.model!=='qwen3-8b-thinking-int4')throw Error();
  return {...cfg,effort:'medium',close};
 }catch{close();throw Error('Invalid local model startup response.')}
}
