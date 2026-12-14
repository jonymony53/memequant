"""Export a read-only snapshot of MemeQuant for a static public demo.

Runs against a local live.py (127.0.0.1:8796) and writes JSON responses plus the app and landing
HTML into OUT. A small fetch shim in the HTML maps the app's API calls onto these files.
"""
import json,os,sys,sqlite3,time,urllib.request,urllib.parse,hashlib,zipfile,io
from pathlib import Path
ROOT=Path(__file__).resolve().parent
OUT=Path(sys.argv[1]);(OUT/'d').mkdir(parents=True,exist_ok=True)
BASE='http://127.0.0.1:8796'
def get(path,raw=False):
 req=urllib.request.Request(BASE+path,headers={'Host':'127.0.0.1:8796'})
 with urllib.request.urlopen(req,timeout=170) as r:
  b=r.read()
 return b if raw else json.loads(b)
index={}
def key(path,**q):return path+('?'+urllib.parse.urlencode(sorted(q.items())) if q else '')
def save(k,data):
 name=hashlib.sha1(k.encode()).hexdigest()[:16]+'.json'
 (OUT/'d'/name).write_text(json.dumps(data,separators=(',',':')))
 index[k]=name
def grab(path,**q):
 try:
  data=get(key(path,**q));save(key(path,**q),data);return data
 except Exception as e:print('skip',key(path,**q)[:80],e,flush=True)

stats=grab('/stats')
if stats:stats['labels']=[];save('/stats',stats)       # private wallet names stay local
grab('/model');grab('/rolemap')
for s in ('recent','fake'):grab('/crimed',sort=s)
cards={}
for typ in ('0','1','2','3'):
 for page in (0,1):
  r=grab('/cards',type=typ,page=str(page),compact='1')
  if r:cards[typ,page]=r['items']
# details: clusters, top wallets, a few groups
detail_ids=[c['id'] for c in cards.get(('3',0),[])][:16]+[c['id'] for c in cards.get(('1',0),[])][:16]+[c['id'] for c in cards.get(('0',0),[])][:24]+[c['id'] for c in cards.get(('2',0),[])][:6]
for i in dict.fromkeys(detail_ids):
 d=grab('/detail',id=i)
 if d and len(d['c']['ws'])==1:grab('/membership',w=d['c']['ws'][0])
# token analysis for manipulated tokens that are in the archive
q=sqlite3.connect(f'file:{ROOT}/quant.sqlite?mode=ro',uri=True)
tokens=[]
for sort in ('fake','recent'):
 for t in (json.loads((OUT/'d'/index[key('/crimed',sort=sort)]).read_text())['items'] if key('/crimed',sort=sort) in index else []):
  n=q.execute('select count(*) from swaps where m=?',(t['m'],)).fetchone()[0]
  if n>=80 and t['m'] not in tokens:tokens.append(t['m'])
  if len(tokens)>=8:break
for m in tokens[:8]:
 for p in ('/alpha','/ca','/clusters'):grab(p,m=m)
json.dump(dict(index=index,tokens=tokens[:8],at=int(time.time())),open(OUT/'d'/'index.json','w'))
(OUT/'app.html').write_bytes(get('/app',raw=True))
(OUT/'extension.zip').write_bytes(get('/extension.zip',raw=True))
print('files',len(index),'tokens',tokens[:8],flush=True)
