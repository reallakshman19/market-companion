"""Prepare Qwen3.5-9B INT4 for the previously verified CPU GenAI runtime."""
import hashlib,subprocess,json,time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
base=Path(__file__).resolve().parent
root=base/'model'
root.mkdir(exist_ok=True)
info=json.loads((base/'qwen.json').read_text())
assert info['sha']=='41b03913ae36528c37e9a28b24bc9976f19aba6d'
url='https://huggingface.co/luiszx21/Qwen3.5-9B-ONNX-int4-cpu/resolve/'+info['sha']+'/'
def validate(f,x):
    if not f.exists() or f.stat().st_size!=x['size']:return False
    if 'lfs' in x:
        with f.open('rb') as file:return hashlib.file_digest(file,'sha256').hexdigest()==x['lfs']['sha256']
    b=f.read_bytes()
    return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\x00'+b).hexdigest()==x['blobId']
def fetch(x):
    name=x['rfilename']
    target=root/Path(name).name
    if validate(target,x):return
    size=x['size']
    tmp=target.with_suffix(target.suffix+'.part')
    def pull(p,start=0,end=size):
        for retry in range(4):
            args=['curl.exe','--connect-timeout','20','--max-time','240','-fsSL','--range',f'{start}-{end-1}','-o',str(p),url+name]
            if subprocess.run(args).returncode==0 and p.stat().st_size==end-start:return
            time.sleep(retry+1)
        raise ValueError((name,start,end))
    if size<100000000:
        pull(tmp)
    else:
        assert x['lfs']['sha256']=='a94aca92bf4f759634274d710d331c05b27eba2e81797927c8d17fe343e4460b'
        block=32*1024**2
        def chunk(i):
            p=root/('block-'+str(i))
            pull(p,i,min(i+block,size))
            return p
        start=tmp.stat().st_size if tmp.exists() else 0
        assert start%block==0 or start==size
        with ThreadPoolExecutor(5) as pool,tmp.open('ab') as out:
            for p in pool.map(chunk,range(start,size,block)):
                with p.open('rb') as f:
                    while buf:=f.read(1024**2):out.write(buf)
                out.flush()
                p.unlink()
                with (base/'model.log').open('a') as f:f.write(str(out.tell())+'\n')
    assert validate(tmp,x),name
    tmp.replace(target)
    print('verified',name)
files=[x for x in info['siblings'] if x['rfilename'] in ('config.json','genai_config.json','model.onnx','model.onnx.data','tokenizer.json','tokenizer_config.json','chat_template.jinja')]
if __name__=='__main__':
    assert len(files)==7
    small=[x for x in files if x['size']<100000000]
    with ThreadPoolExecutor(4) as pool:list(pool.map(fetch,small))
    fetch(max(files,key=lambda x:x['size']))
