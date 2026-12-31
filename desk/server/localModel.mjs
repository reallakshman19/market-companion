/** CPU only. Both this worker and the WebAssembly worker exit after one decision. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { resolveObjectURL } from 'node:buffer';
import { Worker, parentPort, workerData } from 'node:worker_threads';

const folder=new URL('../../node_modules/@wllama/wllama/esm/',import.meta.url);
const js=new URL('index.js',folder), wasm=new URL('wasm/wllama.wasm',folder);
async function check(file,expected) {
  const hash=createHash('sha256');
  for await (const block of fs.createReadStream(file)) hash.update(block);
  if (hash.digest('hex')!==expected) throw Error('Model or runtime checksum mismatch');
}

// Browser Worker adapter for pinned Wllama. The only model is the verified local file.
// Pass offsets instead of cloning a 639 MB Blob for each inference.
async function adapter() {
  const fd=fs.openSync(workerData.file,'r');
  globalThis.FileReaderSync=class {
    readAsArrayBuffer([start,end]) {
      const buffer=new Uint8Array(end-start);
      const read=fs.readSync(fd,buffer,0,buffer.length,start);
      return read===buffer.length?buffer.buffer:buffer.buffer.slice(0,read);
    }
  };
  globalThis.self=globalThis;
  globalThis.location={href:import.meta.url};
  globalThis.process=undefined;
  globalThis.fetch=()=>{throw Error('Offline worker');};
  globalThis.onmessage=null;
  globalThis.addEventListener=(name,fn)=>{if(name==='message') globalThis.onmessage=fn;};
  globalThis.postMessage=(data,list)=>parentPort.postMessage(data,list);
  globalThis.close=()=>{};
  // Wllama constructs its own worker from the JS embedded in the pinned Wasm module.
  const url='data:text/javascript;base64,'+Buffer.from(await workerData.code.text()).toString('base64');
  await import(url);
  parentPort.on('message',data=>{
    if (data.verb==='fs.add') data.args[2]={slice:(a,b)=>[a,b]};
    globalThis.onmessage({data});
  });
}

async function infer() {
  const {file,modelHash,prompt,grammar}=workerData;
  await check(file,modelHash);
  await check(js,'39fe66c525981b00933f01f2d974cca051fd408cac27cf00720f8daf0421ac39');
  await check(wasm,'4479bbad00e1d88b434c846313ceac3e47b4fb96107e691546e78ea3d99f62f5');
  const { Wllama }=await import(js.href);
  globalThis.self=globalThis;
  globalThis.location={href:import.meta.url};
  globalThis.Worker=class {
    constructor(url) {
      this.thread=new Worker(new URL(import.meta.url),{workerData:{code:resolveObjectURL(url),file}});
      this.thread.on('message',data=>this.onmessage?.({data}));
      this.thread.on('error',error=>this.onerror?.(error));
    }
    postMessage(data,list) {
      this.thread.postMessage(data.verb==='fs.add'?{...data,args:[...data.args.slice(0,2),null,null]}:data,list);
    }
    terminate(){return this.thread.terminate();}
  };
  globalThis.fetch=async url=>{
    if (url!==wasm.href) throw Error('Only bundled WebAssembly is available');
    return new Response(fs.readFileSync(wasm),{headers:{'Content-Type':'application/wasm'}});
  };
  const silent=()=>{};
  const model=new Wllama({default:wasm.href},{cacheManager:{},modelManager:{},suppressNativeLog:true,
    logger:{debug:silent,log:silent,warn:silent,error:silent}});
  model.setCompat(null);
  await model.loadModel([await fs.openAsBlob(file)],{n_threads:1,n_ctx:3072,n_batch:128,n_gpu_layers:0});
  const reply=await model.createCompletion({prompt,grammar,temperature:0,seed:7,max_tokens:140});
  if (reply.choices[0]?.finish_reason!=='stop') throw Error('Incomplete model response');
  parentPort.postMessage({answer:reply.choices[0].text,usage:reply.usage});
  await model.exit();
}
if (workerData.code) await adapter();
else await infer();
