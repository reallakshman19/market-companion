import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

export const model='Phi-3.5 Mini Instruct · 3.8B · INT4 CPU';
export const modelHash='3351fe9cc669eba43e07fb3cec436078629d5145531a28bc36fe6d5ad7683eb8';
export const policy='it8-primary-v1';
const graph='phi/phi-3.5-mini-instruct-cpu-int4-awq-block-128-acc-level-4.onnx';
const expected={
  'python/python.exe':'4d6f5f81a4bca11191c4c7c6b43632694d0a4ce74e068619d8fdc161d469859a',
  'python/python312.dll':'9a0e3435aaa680d868150f87ab3e388ad2eebc22f87e036155c7b4eda8cd2120',
  'ort/onnxruntime_genai/onnxruntime_genai.cp312-win_amd64.pyd':'20ab02962d0048cface60aac20e501acfb8087e026f839d9a13097311f57dbc4',
  'ort/onnxruntime_genai/onnxruntime-genai.dll':'70b192131937f8656ab635ab20a1148e8ef05b381df08d4b27de2672cecac07a',
  'ort/onnxruntime/capi/onnxruntime.dll':'443c0065fcdba17618ddef05050308f4b471893c5c7da0337d6957c9073ad8a7',
  'analyze.py':'21e19c441d8247d390941fc4ba27df0eb7b359f3ce52a78f70cfbcdfd36cce3c',
  'phi/genai_config.json':'d1036a44e904c816c864931b961483eccf18e985dbd6797eecb33e01b626f580',
  'phi/config.json':'224de4f6a15b9d2a89695ec04b7f7ab2dd93a008a506979925e5a88cb5804974',
  'phi/tokenizer.json':'d0f067e1e15cd0a36ebef3668024882cb67a80b86fb4b7b4b128481f0d474db7',
  'phi/tokenizer_config.json':'a12badd3fb56adb29bc7cfe03cf6fa7e3e19dd3d7602b85ce6ed63d424f5f222',
  'phi/special_tokens_map.json':'474d699677e264edd3851559548cbbb61801ad8da6b249c81455007602313c34',
  [graph]:'c4f05e6ef52f2588df181e566afbf5e8eeba097fece2fc8246770473a10225fd',
  [graph+'.data']:modelHash,
};
const checked=new Map();
export async function verifyEngine(file,signal) {
  for(const [name,h] of Object.entries(expected)) {
    const path=join(dirname(file),name);
    signal.throwIfAborted();
    const meta=await stat(path).catch(()=>null);
    if(!meta || file!==join(dirname(file),'analyze.py')) throw Error('Restore the complete local engine folder.');
    const signature=[meta.size,meta.mtimeMs,meta.ctimeMs].join('/');
    if(checked.get(path)===signature) continue;
    const sha=createHash('sha256');
    for await(const block of createReadStream(path,{signal,highWaterMark:1048576})) sha.update(block);
    if(sha.digest('hex')!==h) throw Error('Engine checksum mismatch for '+name);
    checked.set(path,signature);
  }
}
export async function infer(file,request,signal,notify=()=>{}) {
  notify('Verifying local Phi model and tokenizer');
  await verifyEngine(file,signal);
  signal.throwIfAborted();
  notify('Loading Phi on CPU');
  return new Promise((resolve,reject)=>{
    let response,diagnostic='';
    const child=spawn(join(dirname(file),'python','python.exe'),['-I','-S','-u','-X','utf8',file],
      {windowsHide:true,shell:false,signal,timeout:3600000,stdio:['pipe','pipe','pipe']});
    child.once('error',()=>reject(Error(signal.aborted?'Analysis cancelled':'Check the bundled Python 3.12 x64 runtime.')));
    child.stdin.on('error',()=>{});
    child.stderr.on('data',data=>{diagnostic=(diagnostic+data.toString()).slice(-3000);});
    const reader=createInterface({input:child.stdout});
    reader.on('line',line=>{
      try {
        const value=JSON.parse(line);
        if(value.stage==='case') notify((value.symbol.endsWith('-challenge')?'Challenging the case for ':'Evaluating ')+value.symbol.split('-')[0]);
        if(value.stage==='pair') notify('Comparing peers · '+value.number+' of '+request.comparisons.length);
        if(value.complete) response=value.answer;
      } catch { child.kill(); }
    });
    child.once('close',code=>{
      if(code!==0 || !response || response.runtime!=='0.20.0') {
        const message=/ModuleNotFoundError|ImportError|DLL load/i.test(diagnostic)?
          'Check Python 3.12 x64 and the bundled ONNX libraries.':'Local inference failed. Check available memory and the local engine installation.';
        reject(Error(message));return;
      }
      resolve({answer:response});
    });
    child.stdin.end(JSON.stringify(request));
  });
}
