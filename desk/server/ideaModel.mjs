import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { metrics,units } from './ideaEvidence.mjs';

export const policy='it8-research-v2';
export const model='Qwen3 0.6B · Q8_0 · CPU';
export const modelHash='9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031';

export function requestFor(rows,context=false) {
  const eligible=rows.filter(x=>!x.blocks.length);
  const fields=['pe','profit','sales','op','change','cash'];
  const table=rows.map(r=>{
    const facts=fields.map(k=>r.data[k]==null?'-':r.data[k].toFixed(2)).join(' ');
    return r.symbol+' '+facts+' '+(r.blocks.length?'HOLD':
      'advantages='+r.edges.map(e=>e.key).join(',')+' risks='+r.risks.map(e=>e.key).join(','));
  });
  // All quoted grammar literals come from the fixed universe or internal enums.
  const literals=keys=>keys.map(k=>JSON.stringify(k)).join(' | ');
  const rules=eligible.map(r=>r.symbol+' ::= "'+r.symbol+' " ('+literals(r.edges.map(e=>e.key))+') " " ('+literals(r.risks.map(x=>x.key))+')'+
    (context?' " " ('+literals([r.research.caseKey,r.research.counter])+')':''));
  const branches=[];
  function options(pool,level,key) {
    const choices=pool.map((name,i)=>{
      if (level===3 || pool.length===1) return name;
      const next=key+'a'+i;
      options(pool.filter(s=>s!==name),level+1,next);
      return context?name+' "; " '+next:name+' ("; " '+next+')?';
    });
    if (!choices.length) choices.push('"NONE"');
    else if(context) choices.push('"PASS"');
    branches.push(key+' ::= '+choices.join(' | '));
  }
  options(eligible.map(r=>r.symbol),1,'root');
  const grammar=[...branches.reverse(),...rules].join('\n')+'\n';
  const prompt='<|im_start|>system\nYou are an equity research analyst. Use only the table. /no_think<|im_end|>\n<|im_start|>user\n'+
    'Choose up to three Indian IT stocks for deeper research, not trading. Compare each with the others on a 12-month horizon. Seek sustainable earnings growth, strong cash conversion and margins at a reasonable P/E. Lower P/E is cheaper. Avoid declining profit and costly weak cash. Prefer evidence over table order. HOLD names are excluded. Compare all eight.\n'+
    'Stock pe profitGrowth% salesGrowth% operatingMargin% marginChangePoints cashConversion% available reasons\n'+table.join('\n')+
    '\nWhich stocks merit investigation? Put the strongest first. For each select its most persuasive advantage and the most serious risk exactly as listed. Return SYMBOL advantage risk; SYMBOL advantage risk; SYMBOL advantage risk. Stop early if necessary.\n/no_think<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n';
  return {prompt:context?contextPrompt(rows,table):prompt,grammar};
}

export function interpret(rows,answer) {
  if (answer==='NONE') return [];
  const seen=new Set();
  return answer.split('; ').map(line=>{
    const [symbol,why,warning,...rest]=line.split(' ');
    const row=rows.find(r=>r.symbol===symbol && !r.blocks.length);
    const edge=row?.edges.find(e=>e.key===why);
    const risk=row?.risks.find(e=>e.key===warning);
    const peer=rows.find(r=>r.symbol===edge?.peer);
    if (!edge || !risk || !peer || rest.length || seen.has(symbol) || seen.size>=3 ||
      peer.latest!==row.latest || row.data[why]!==edge.value || peer.data[why]!==edge.other ||
      !(why==='pe'?edge.value<edge.other:edge.value>edge.other)) throw Error('Model decision failed evidence checks');
    seen.add(symbol);
    const show=n=>n.toFixed(2)+units(why);
    const rationale={
      pe:'Less of the case depends on future growth to justify the current price.',
      op:'A higher margin leaves more room to absorb a rise in operating costs.',
      cash:'More reported profit turned into operating cash in the same period.',
      sales:'Faster rupee revenue growth gives the business more scope to spread fixed costs.',
      profit:'Faster earnings growth gives more support to the valuation if it persists.',
      change:'A larger margin improvement suggests better cost absorption. Check whether it persists.',
    };
    return {symbol,decision:'research',peer:edge.peer,why,warning,comparison:metrics[why]+' '+show(edge.value)+' versus '+peer.symbol+' '+show(edge.other)+'.',
      rationale:rationale[why],risk:risk.text,review:risk.review,packet:row.packet,peerPacket:peer.packet};
  });
}

function contextPrompt(rows,table) {
  const panel=rows.map((r,i)=>{
    const a=r.research;
    if(r.blocks.length) return table[i]+' excluded '+a.caseKey+' vs '+a.counter+
      (a.mismatched?' identity mismatch':' weak fundamentals');
    const body=a.method==='Page-checked research notes'?a.sources.map(s=>s.text).join(' '):
      a.summary;
    const pending=a.flags.filter(f=>a.pending.includes(f.seq)).map(f=>f.type);
    return table[i]+' '+(a.watch?'WATCH only. ':'')+'focus='+a.caseKey+' (support) or '+a.counter+' (doubt). '+
      body+' '+(a.accounting??'')+' '+a.basis.join('. ')+' '+[...new Set(pending)].join(', ');
  });
  return '<|im_start|>system\nYou are an investment researcher. Use only supplied evidence. /no_think<|im_end|>\n<|im_start|>user\n'+
    'Compare eight IT providers over 12 months. Choose up to three research ideas. Weigh delivery, guidance and corporate risks against valuation and durable cash earnings. A booking is not revenue. Discount exceptional profit and unconfirmed claims. Favor resilient cash flow at a fair price over raw profit growth. Put the strongest first. WATCH is conditional. Exclude HOLD.\n'+
    'Stock PE profitGrowth% INRgrowth% margin% annualChangePoints cashConversion% evidence\n'+panel.join('\n')+
    '\nChoose the best financial advantage, financial risk and decisive qualitative focus for each. Pick the doubt if it outweighs support. Use exactly the listed labels. Return SYMBOL advantage risk focus; SYMBOL advantage risk focus; SYMBOL advantage risk focus. If no further idea has support, explicitly enter PASS in the next slot.\n/no_think<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n';
}
export function interpretResearch(rows,answer) {
  if (answer==='NONE' && rows.every(r=>r.blocks.length)) return [];
  if (answer==='PASS') return [];
  const passed=answer.endsWith('; PASS');
  const lines=(passed?answer.slice(0,-6):answer).split('; ').map(line=>line.split(' '));
  const limit=Math.min(3,rows.filter(r=>!r.blocks.length).length);
  if ((lines.length<limit)!==passed) throw Error('Incomplete shortlist or invalid pass');
  if (lines.some(line=>line.length!==4)) throw Error('Missing disclosure focus');
  const base=interpret(rows,lines.map(l=>l.slice(0,3).join(' ')).join('; '));
  const result=base.map((d,i)=>{
    const row=rows.find(r=>r.symbol===d.symbol), a=row.research, focus=lines[i][3];
    if (![a.caseKey,a.counter].includes(focus) || a.mismatched || !a.sources.length) throw Error('Unsupported disclosure focus');
    const cautious=focus===a.counter;
    const peer=rows.find(r=>r.symbol===d.peer);
    const context=a.basis.slice();
    if (cautious) context.push('Model gave more weight to the counterargument');
    return {...d,modelRank:i+1,focus,cautious,decision:a.watch||cautious?'conditional watch':'research',
      conditions:context,reasoning:a.caseText,invalidation:a.test,
      citations:a.sources.map(s=>s.seq),peerCitations:peer.research.sources.map(s=>s.seq)};
  });
  // Report both the raw rank and the research queue. Preserve model order within each tier.
  return result.sort((a,b)=>Number(b.decision==='research')-Number(a.decision==='research'));
}

export function localModel(file,{prompt,grammar},signal) {
  if (!file || !existsSync(file)) throw Error('Local model missing. Restore engine/model.gguf from the AI package.');
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./localModel.mjs',import.meta.url),{execArgv:[],workerData:{file,prompt,grammar,modelHash}});
    let done=false;
    const finish=(value,error)=>{
      if (done) return;
      done=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      worker.terminate().catch(()=>{});
      if (error) reject(Error(error)); else resolve(value);
    };
    const abort=()=>finish(null,'Analysis cancelled');
    const timer=setTimeout(()=>finish(null,'Local analysis timed out'),300000);
    signal.addEventListener('abort',abort,{once:true});
    worker.once('message',reply=>finish(reply));
    worker.once('error',e=>finish(null,e.message==='Model or runtime checksum mismatch'?e.message:'Local inference could not run. Verify the model files and available memory.'));
    worker.once('exit',()=>finish(null,'Local model stopped before answering'));
  });
}
