from pathlib import Path
from PIL import Image
import json,base64,io
r=Path(__file__).resolve().parents[1];d=json.loads((r/'data/content.json').read_text());urls={o['image'] for o in d['orders'] if o.get('image')};urls.update(v for v in d['settings'].values() if v);result={}
for url in urls:
 name=url.rsplit('/',1)[-1];p=r/'assets/uploads'/name
 if not p.is_file():continue
 with Image.open(p) as im:
  im=im.convert('RGB');im.thumbnail((128,128),Image.Resampling.LANCZOS);out=io.BytesIO();im.save(out,'WEBP',quality=40,method=4)
 result[url]={'preview':'data:image/webp;base64,'+base64.b64encode(out.getvalue()).decode(),'backup':'assets/uploads/'+name}
p=r/'image-previews.js';p.write_text('window.CLUB_IMAGE_PREVIEWS='+json.dumps(result,separators=(',',':'))+';\n');print('Previews',len(result),'bytes',p.stat().st_size)
