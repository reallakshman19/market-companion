"""Private stdin/stdout worker. One issuer per context, no network or shared KV state."""
from pathlib import Path
import sys,json,hashlib,time
base=Path(__file__).resolve().parent
root=base/'model'
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
def log(*args):print(*args,file=sys.stderr,flush=True)
def verify():
 manifest=json.loads((base/'manifest.json').read_text())
 if set(manifest)!={'cpu.onnx','cpu.f32','model.onnx.data','tokenizer.json','embedding.bf16'}:raise ValueError('Incomplete weights')
 for name,digest in manifest.items():
  with (root/name).open('rb') as f:
   if hashlib.file_digest(f,'sha256').hexdigest()!=digest:raise ValueError('Changed file '+name)
 if ort.__version__!='1.32.0':raise ValueError('Different ONNX runtime')
def initialize():
 global model,embedding,tok
 verify()
 tok=Tokenizer.from_file(str(root/'tokenizer.json')).compile()
 embedding=np.memmap(root/'embedding.bf16',mode='r',dtype='<u2',shape=(248320,4096))
 cfg=ort.SessionOptions()
 cfg.intra_op_num_threads=4;cfg.inter_op_num_threads=1
 cfg.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
 cfg.enable_cpu_mem_arena=False
 cfg.enable_mem_pattern=False
 cfg.add_session_config_entry('session.use_ort_model_bytes_directly','1')
 model=ort.InferenceSession(str(root/'cpu.onnx'),cfg,providers=['CPUExecutionProvider'])
def encode(s):return tok.encode(s).ids
class Context:
 def __init__(self):
  self.n=0;self.cache={}
  for x in model.get_inputs():
   if x.name.startswith('past_key_values.'):
    self.cache[x.name]=np.zeros([1 if k=='batch_size' else 0 if k=='past_sequence_length' else k for k in x.shape],np.float32)
 def feed(self,ids):
  if not ids or self.n+len(ids)>3400:raise ValueError('Invalid context size')
  for i in range(0,len(ids),128):
   batch=ids[i:i+128]
   length=self.n+len(batch)
   inputs=dict(inputs_embeds=(embedding[batch].astype(np.uint32)<<16).view(np.float32)[None,:,:],
    attention_mask=np.ones((1,length),np.int64),
    position_ids=np.tile(np.arange(self.n,length,dtype=np.int64),(3,1,1)),**self.cache)
   logits,*values=model.run(None,inputs)
   self.cache={x.name.replace('present.','past_key_values.'):v for x,v in zip(model.get_outputs()[1:],values)}
   self.logits=logits[0,-1]
   if not np.isfinite(self.logits).all():raise ValueError('Non-finite prediction')
   self.n=length
   if len(ids)>128:log('Input progress',self.n)
 def add(self,s):self.feed(encode(s))
 def one(self):return int(self.logits.argmax())
 def choose(self,options):
  table={ch:encode(ch) for ch in options}
  if not all(len(v)==1 for v in table.values()):raise ValueError('Non-atomic choice')
  return max(table,key=lambda ch:self.logits[table[ch][0]])
 def sentence(self,prefix):
  self.add(prefix)
  ids=[]
  for _ in range(48):
   t=self.one()
   if t>=248044:break
   ids.append(t)
   text=tok.decode(ids).strip()
   if text.endswith(('.','!','?')) or '\n' in text:break
   self.feed([t])
  else:return ''
  s=tok.decode(ids).strip().split('\n')[0].strip()
  if not s or len(s.split())<5 or s.endswith((',',':',';','-')):return ''
  return s if s.endswith(('.','!','?')) else s+'.'
def review(q):
 c=Context()
 c.add('<|im_start|>system\n'+q['system']+'<|im_end|>\n<|im_start|>user\n'+q['input']+'<|im_end|>\n<|im_start|>assistant\n<think>\n')
 log('Input evaluated',c.n,'tokens')
 for _ in range(q['budget']):
  t=c.one()
  if t in (248069,248044,248046):break
  c.feed([t])
 c.add('\n</think>\n\n')
 log('Preparing structured output')
 out={}
 # Only final labels and short public-facing hypotheses leave this worker.
 for field,choices in q['fields'].items():
  c.add(field+': ')
  value=c.choose(choices)
  out[field]=value
  c.add(value+'\n')
 # Fork the post-assessment context. A missing or clipped first clause
 # cannot change the second clause or force a malformed continuation.
 position=c.n
 state={k:v.copy() for k,v in c.cache.items()}
 for key,prefix in [('upside','Potential upside: If'),('downside','Potential downside: If')]:
  c.n=position
  c.cache={k:v.copy() for k,v in state.items()}
  s=c.sentence(prefix)
  out[key]='If '+s if s else ''
 return out
if __name__=='__main__':
 start=time.monotonic()
 initialize()
 log('Ready after',round(time.monotonic()-start,2),'s')
 def language_check():
  c=Context()
  c.add('<|im_start|>user\nWhat is the capital of France? Reply with the city only.<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n')
  log('Language check',tok.decode([c.one()]))
  if 'Paris' not in tok.decode([c.one()]):raise ValueError('Failed language test')
  c.feed([c.one()])
  del c
  if '--smoke' in sys.argv:sys.exit()
 language_check()
 print('ready',flush=True)
 for line in sys.stdin:
  message=json.loads(line)
  print(json.dumps(dict(id=message['id'],answer=review(message))),flush=True)
