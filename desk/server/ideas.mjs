import { makeInputs, signature, hash } from './ideaEvidence.mjs';
import { model as oldModel, modelHash as oldHash, localModel, policy as previous, requestFor, interpret, interpretResearch } from './ideaModel.mjs';

import * as phi from './phi.mjs';
import { primaryEvidence } from './primaryResearch.mjs';
import { researchRequest } from './researchPrompts.mjs';
import { assess } from './pairReview.mjs';
import { caseRequest } from './casePrompts.mjs';
import { analystRequest,analystReview } from './analystReview.mjs';
import { reasoningMemo } from './reasoningMemo.mjs';
import { apiReview,consult,newPlan,policy as apiPolicy } from './reasoningApi.mjs';
import {thesisPlan,thesisReview,policy as thesisPolicy} from './thesis.mjs';
import { investmentReview,method } from './investmentReview.mjs';

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const ID='current';
export function createIdeas({store,clock,evidence,file,fetchImpl,pace=wait,notify=()=>{},infer,log=()=>{},research=true}) {
  // Legacy adapters exist for replay tests. The production bundle has no notes dependency.
  const provider=research?.reasoningApi;
  const thesis=provider?.thesis;
  const verified=Boolean(provider)||research==='verified';
  const repair=verified || research===true;
  const current=repair || research==='legacy8';
  const primary=current || research==='legacy7';
  const {model,modelHash,policy}=provider?{model:provider.model+' · '+provider.label,modelHash:hash([thesis?thesisPolicy:apiPolicy,provider.model,provider.identity,provider.effort]),policy:thesis?thesisPolicy:apiPolicy}:primary?{...phi,policy:verified?'it8-verified-v1':repair?'it8-reconciled-v1':current?method:phi.policy}:{model:oldModel,modelHash:oldHash,policy:research?'it8-disclosures-v5':previous};
  const analyze=infer??(primary?phi.infer:localModel);
  let flight=null, queued=false, stopped=false, active=null, timer=null;
  let progress='', failures=0;
  const head=()=>store.doc('aiState',ID)??{};
  const read=id=>{
    if (!id || !/^[a-f0-9]{64}$/.test(id)) return null;
    const saved=store.doc('aiRun',id);
    if (!saved) return null;
    const {id:_,savedAt:__,...payload}=saved;
    return hash(payload)===id?saved:null;
  };
  const state=()=>{
    const current=head();
    const same=current.source && current.source===signature(evidence.list());
    const run=read(current.last);
    const ready=Boolean(run && same && !current.error && !flight && !evidence.busy() &&
      run.policy===policy && run.modelHash===modelHash && run.source===current.source && run.key===current.key);
    const history=store.all("SELECT id,t FROM docs WHERE kind='aiRun' ORDER BY t DESC LIMIT 20");
    return {enabled:true,model,ready,progress,working:Boolean(flight),error:current.error??null,retry:current.retry??null,
      checked:current.checked??null,history,run};
  };
  const announce=text=>{progress=text;notify();};
  const save=record=>store.putDoc('aiState',ID,{...record,checked:clock.now()});
  const unchanged=source=>!stopped && source===signature(evidence.list());
  async function generate(signal) {
    const evidenceRows=evidence.list(), source=signature(evidenceRows);
    if (!source) {
      save({last:head().last,error:'Waiting for eight current NSE packets from one completed refresh.'});
      return;
    }
    announce('Verifying eight sets of filings and corporate actions');
    const enrich=research?async(cards,ctx)=>{
      announce('Checking NSE announcements and PDF evidence for all eight companies');
      await (primary?primaryEvidence:research.attachDisclosures)(cards,ctx);
    }:null;
    const rows=await makeInputs({rows:evidenceRows,store,clock,signal,fetchImpl,pace,enrich,repair});
    if (!unchanged(source) || queued) return;
    const reviewKey=primary?r=>{const {indexHash:_,...stable}=r.primary;return stable;}:research?.reviewKey;
    const key=hash([policy,modelHash,source,rows.map(x=>x.action.items),...(repair?[rows.map(x=>x.reconciliation)]:[]),...(research?[rows.map(reviewKey)]:[])]);
    const cached=read(store.doc('aiIndex',key)?.run);
    if (cached?.key===key) {
      save({last:cached.id,key,source});
      return;
    }
    const request=thesis?thesisPlan(rows,evidenceRows[0].cutoff):provider?newPlan(rows,evidenceRows[0].cutoff):verified?analystRequest(rows,evidenceRows[0].cutoff):current?caseRequest(rows):primary?researchRequest(rows):requestFor(rows,research);
    const start=clock.now();
    const eligible=rows.filter(x=>!x.blocks.length).length;
    announce(thesis?'Preparing independent business theses':provider?'Comparing verified candidates in both orders':verified?'Checking demand and earnings risk in both answer orders':current?'Preparing separate cases and challenges for eight issuers':'Comparing '+eligible+' eligible stocks locally');
    let reply;
    if(provider){
      const records=[];
      if(thesis){
        if(request.tasks.length){
          const session=await provider.open(signal);
          try{
            for(const task of request.tasks){
              announce('Independent thesis · '+task.symbol+' · '+(records.length+1)+' of '+request.tasks.length);
              records.push(await session.ask(task));
            }
          }finally{session.close()}
        }
      }else if(request.pairs.length){
        const session=await provider.open(signal);
        try{
          for(const pair of request.pairs){
            signal.throwIfAborted();
            announce('Reviewing verified evidence · '+(records.length+1)+' of 2');
            records.push(await consult(session,pair,signal,provider.transport));
          }
        }finally{session.close?.()}
      }
      reply={records};
    }else reply=primary||eligible ? await analyze(file,request,signal,announce) : {answer:'NONE'};
    if (!unchanged(source) || queued) return;
    const result=thesis?thesisReview(rows,request,reply.records,{pilot:true}):provider?apiReview(rows,evidenceRows[0].cutoff,request,reply.records):verified?analystReview(rows,evidenceRows[0].cutoff,request,reply.answer):current?investmentReview(rows,request,reply.answer):primary?assess(rows,request,reply.answer):
      {decisions:research?interpretResearch(rows,reply.answer):interpret(rows,reply.answer)};
    if(result.api)result.api.memo=reasoningMemo(result.api,rows);
    const run={key,source,policy,model,modelHash,eligible,session:rows[0].quote.day,cutoff:evidenceRows[0].cutoff,
      started:start,finished:clock.now(),horizonMonths:12,rows,request,reply,...result,
      mode:provider?provider.label:eligible?'Local model':'No eligible peer comparisons',review:'Unreviewed research'};
    const id=hash(run);
    store.together(()=>{
      if(!store.doc('aiRun',id)) store.putDoc('aiRun',id,run);
      store.putDoc('aiIndex',key,{run:id});
      save({last:id,key,source});
    });
  }
  async function work() {
    do {
      queued=false;
      active=new AbortController();
      try {
        await generate(active.signal);
        failures=0;
      } catch(error) {
        if (stopped || queued) continue;
        const retryMs=provider?null:[5,15,60][failures++]*60000;
        const message=String(error.message).slice(0,160);
        save({last:head().last,error:message,retry:retryMs?clock.now()+retryMs:null});
        log('AI research failed: '+message);
        if (retryMs) { timer=setTimeout(()=>trigger(),retryMs); timer.unref?.(); }
      }
    } while (!stopped && queued);
  }
  function trigger() {
    if (stopped) return;
    clearTimeout(timer);
    if (flight) {
      queued=true;
      active?.abort();
      return flight;
    }
    flight=Promise.resolve().then(work).catch(e=>log('AI storage problem: '+e.message))
      .finally(()=>{flight=null;active=null;if(!stopped) announce('');});
    return flight;
  }
  return {
    state, read, trigger,
    retry(){if (!flight && !evidence.busy()) trigger(); return {started:Boolean(flight)};},
    wait:()=>flight,
    async stop(){stopped=true;clearTimeout(timer);active?.abort();await flight;},
  };
}
