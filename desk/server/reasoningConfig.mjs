import {configuration} from './reasoningApi.mjs';
import {identity,openThesis} from './thesisWorker.mjs';
import {model} from './thesis.mjs';
import {hash} from './ideaEvidence.mjs';
export function configuredResearch(env=process.env){
 const mode=env.MARKET_AI_MODE;
 if(!mode||mode==='phi')return 'verified';
 if(mode==='thesis')return {reasoningApi:{thesis:true,label:'Independent theses',model,effort:'local',identity:identity(),open:openThesis}};
 if(mode==='local'){
  return {reasoningApi:{label:'Local reasoning API',model:'qwen3-8b-thinking-int4',effort:'medium',
    identity:'eab7c5b1ac4637f6745e5e1d21ffa0bec4228186-v1',
    open:async signal=>{
      signal.throwIfAborted();
      const {local}=await import('./localReasoning.mjs');
      return local(signal);
    }}};
 }
 if(mode!=='api')throw Error('Unsupported MARKET_AI_MODE');
 const cfg=configuration(env);
 return {reasoningApi:{label:'Configured API',model:cfg.model,effort:cfg.effort,
   identity:hash(cfg.url),open:async()=>cfg}};
}
