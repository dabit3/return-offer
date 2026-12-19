from pathlib import Path
from PIL import Image
import struct,json,io,numpy as np
root=Path(__file__).resolve().parent.parent/'public'
def unpack(p):
 raw=p.read_bytes()
 fmt,version,length,n,typ=struct.unpack_from('<5I',raw)
 assert fmt==0x46546C67 and version==2 and length==len(raw) and n%4==0 and typ==0x4e4f534a
 meta=json.loads(raw[20:20+n])
 size,bt=struct.unpack_from('<II',raw,n+20)
 data=raw[28+n:]
 assert bt==0x004E4942 and size==len(data) and size%4==0
 images={im['bufferView'] for im in meta['images']}
 meta['buffers'][0].pop('byteLength')
 image_sizes=[]
 parts=[]
 for i,v in enumerate(meta['bufferViews']):
  e=v.get('extensions',{}).get('EXT_meshopt_compression')
  for item in [v,e]:
   if item and item.get('buffer')==0:
    start=item.pop('byteOffset',0)
    end=start+item['byteLength']
    assert start%4==0 and end<=size
    if i in images:
      item.pop('byteLength')
      with Image.open(io.BytesIO(data[start:end])) as im:
       im.load()
       image_sizes.append(im.size)
    else: parts.append(data[start:end])
 return meta,parts,image_sizes
count=0;total=0
for p in sorted((root/'models').glob('*.glb')):
 ma,pa,isa=unpack(p)
 mb,pb,isb=unpack(root/'mobile'/'models'/p.name)
 assert ma==mb and pa==pb and len(isa)==len(isb),p
 count+=1
 total+=len(isa)
print('mesh, node, animation and camera data verified',count,'models',total,'images')
for asset in ['blocks','shops','foundations','offices']:
 a=Image.open(root/'art'/(asset+'.webp'))
 b=Image.open(root/'mobile'/'art'/(asset+'.webp'))
 alpha=np.asarray(b.getchannel('A'),dtype=float)
 ideal=np.asarray(a.getchannel('A').resize(b.size,Image.Resampling.LANCZOS),dtype=float)
 c=np.asarray(a.convert('RGB').resize(b.size,Image.Resampling.LANCZOS),dtype=float)
 print(asset,b.size,b.mode,float(abs(ideal-alpha).mean()),float(abs(c-np.asarray(b.convert('RGB'))).mean()))
 assert abs(ideal-alpha).mean()<3
