"""Adapt the decoder's activation precision to ORT CPU. Preserve packed weights."""
from pathlib import Path
import sys,hashlib,json
base=Path(__file__).resolve().parent
root=base/'model'
sys.path.insert(0,str(base/'venv/Lib/site-packages/onnx'))
from onnx_ml_pb2 import ModelProto,NodeProto,TensorProto,AttributeProto
import numpy as np
m=ModelProto.FromString((root/'model.onnx').read_bytes())
g=m.graph
assert len(g.input)==67 and len(g.output)==65
assert g.node[-1].op_type=='MatMulNBits' and g.node[-1].output[0]=='logits'
for x in list(g.input)+list(g.output)+list(g.value_info):
 if x.type.tensor_type.elem_type==10:x.type.tensor_type.elem_type=1
for node in g.node:
 if node.op_type=='MatMulNBits':node.attribute.add(name='accuracy_level',type=2,i=4)
 for attr in node.attribute:
  if node.op_type=='Cast' and attr.name=='to' and attr.i==10:attr.i=1
# Materialize just the small half-precision tensors in float32.
with (root/'model.onnx.data').open('rb') as src,(root/'cpu.f32').open('wb') as dst:
 for x in g.initializer:
  fields={v.key:v for v in x.external_data}
  assert fields['location'].value=='model.onnx.data'
  if x.data_type!=10:continue
  pos=int(fields['offset'].value);size=int(fields['length'].value)
  src.seek(pos)
  arr=np.frombuffer(src.read(size),dtype='<f2')
  assert arr.size==np.prod(x.dims) and np.isfinite(arr).all()
  x.data_type=1
  fields['location'].value='cpu.f32'
  fields['offset'].value=str(dst.tell())
  fields['length'].value=str(2*size)
  dst.write(arr.astype('<f4').tobytes())
# Compute output vocabulary scores for only the latest position.
last=g.node[-1]
g.initializer.append(TensorProto(name='last_index',data_type=7,dims=[1],int64_data=[-1]))
select=NodeProto(op_type='Gather',name='select_final_position',input=[last.input[0],'last_index'],output=['last_hidden'],attribute=[AttributeProto(name='axis',type=2,i=1)])
last.input[0]='last_hidden'
g.node.insert(len(g.node)-1,select)
g.output[0].type.tensor_type.shape.dim[1].dim_value=1
(root/'cpu.onnx').write_bytes(m.SerializeToString())
files=['cpu.onnx','cpu.f32','model.onnx.data','tokenizer.json','embedding.bf16']
def digest(p):
 with (root/p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
manifest={p:digest(p) for p in files}
assert manifest['model.onnx.data']=='a94aca92bf4f759634274d710d331c05b27eba2e81797927c8d17fe343e4460b'
assert manifest['embedding.bf16']=='d87d444a38822588c6c1ed07dec4404ccd8d526f57d58565cbbbf60acc758afe'
print(manifest)
out=base/'manifest.json'
if out.exists():assert json.loads(out.read_text())==manifest
else:out.write_text(json.dumps(manifest,indent=2))
