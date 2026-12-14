from copy_images import fingerprint
from copy_collect import ROOT
import sqlite3,json,subprocess,re,tempfile
from pathlib import Path
def hashes():
 return sqlite3.connect(ROOT/'image_index.sqlite',timeout=30)
def items():
 found={}
 for filename in ['copies.sqlite','copies_extra.sqlite']:
  for m,n,s,url,h in sqlite3.connect(ROOT/filename).execute('select * from (select m,name,symbol,url,hash from meta)'):
   found[m]=(n,s,url,h)
 for file in (ROOT/'holdout').glob('*.meta'):
  t,m,n,s,url=json.loads(file.read_text())
  found[m]=(n,s,url,None)
 return found
if __name__=='__main__':
 d=hashes();d.execute('create table if not exists images(url primary key,h)')
 known=dict(d.execute('select * from images'))
 urls={}
 for m,(n,s,url,h) in reversed(list(items().items())):
  if h:d.execute('insert or replace into images values(?,?)',(url,h))
  elif url and url not in known and re.fullmatch('https://assets.geckoterminal.com/[a-zA-Z0-9_-]+',url):urls[url]=1
 d.commit()
 import sys
 if "--new" in sys.argv:
  wanted={json.loads(p.read_text())[-1] for p in (ROOT/"holdout").glob("*.meta")}
  urls=[u for u in urls if u in wanted]
 urls=list(urls)
 for i in range(0,len(urls),80):
  with tempfile.TemporaryDirectory() as tmp:
   batch=urls[i:i+80]
   cmd=['curl','-fs','--parallel','--parallel-max','16','--max-time','15','--max-filesize','2000000']
   for j,url in enumerate(batch):cmd+=['-o',str(Path(tmp)/str(j)),url]
   subprocess.run(cmd,stdout=subprocess.DEVNULL)
   for j,url in enumerate(batch):
    try:h=fingerprint((Path(tmp)/str(j)).read_bytes())
    except (OSError,ValueError,SyntaxError):continue
    d.execute('insert or ignore into images values(?,?)',(url,h))
   d.commit()
   print(i,d.execute('select count(*),count(h) from images').fetchone(),flush=True)
