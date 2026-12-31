"""Read just the text embedding matrix from the official pinned safetensors shard."""
from weights import *
revision='c202236235762e1c871ad0ccb60c8ee5ba337b9a'
name='model.language_model.embed_tokens.weight'
shard='model.safetensors-00001-of-00004.safetensors'
src='https://huggingface.co/Qwen/Qwen3.5-9B/resolve/'+revision+'/'+shard
def get(path,a,b):
 if path.is_file() and path.stat().st_size==b-a:return path
 for _ in range(4):
  if subprocess.run(['curl.exe','-fsSL','--connect-timeout','20','--max-time','240','--range',f'{a}-{b-1}',src,'-o',str(path)]).returncode==0 and path.stat().st_size==b-a:return path
 raise RuntimeError(str(path))
b=get(root/'embedding.header',0,1024**2).read_bytes()
offset=int.from_bytes(b[:8],'little')+8
x=json.loads(b[8:offset])[name]
print(x,flush=True)
assert x['shape']==[248320,4096] and x['dtype']=='BF16'
a,end=x['data_offsets']
assert end-a==248320*4096*2
block=32*1024**2
def part(i):
 return get(root/('embed-'+str(i)),offset+i,offset+min(end,i+block))
dst=root/'embedding.bf16'
if not dst.exists():
 tmp=dst.with_suffix('.part')
 start=a+(tmp.stat().st_size if tmp.exists() else 0)
 assert (start-a)%block==0 or start==end
 with ThreadPoolExecutor(3) as pool,tmp.open('ab') as out:
  for p in pool.map(part,range(start,end,block)):
   out.write(p.read_bytes());out.flush();p.unlink()
 assert tmp.stat().st_size==end-a
 tmp.rename(dst)
with dst.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
print('embedding digest',digest)
