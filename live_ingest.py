"""Keep the wallet database growing from the live Pump.fun stream.

neural_live.py records every Pump.fun fill in neural_live.sqlite. This job copies settled
launches (quiet for 10 minutes, regular mode, enough activity) into quant.sqlite in the
archive's swap format and rebuilds analysis.sqlite, so new wallets, positions and groups
show up in MemeQuant without a manual run.

  python3 live_ingest.py          one pass
  python3 live_ingest.py --loop   pass every 10 minutes, re-rank every 30 minutes if new data
"""
import sqlite3,time,sys,json,fcntl,traceback
from pathlib import Path
ROOT=Path(__file__).resolve().parent
STREAM=ROOT/'neural_live.sqlite'
QUIET=600          # seconds without trades before a launch counts as settled
MIN_TRADES=30
MIN_BUY_SOL=5.0
MAX_SWAPS=2000     # per mint, earliest first
RANK_EVERY=1800
SOL_MINT='So11111111111111111111111111111111111111112'

def sol_usd(db):
 meta=dict(db.execute("select k,v from meta where k in ('solusd','solusd_at')"))
 if meta.get('solusd') and time.time()-float(meta.get('solusd_at',0))<900:return float(meta['solusd'])
 try:
  from bulk import request
  price=float(request('tokens/'+SOL_MINT)['attributes']['price_usd'])
  if not 10<price<10000:raise ValueError(price)
  with db:db.executemany('insert or replace into meta values(?,?)',[('solusd',str(price)),('solusd_at',str(int(time.time())))])
  return price
 except Exception as e:
  print('SOL price unavailable',type(e).__name__,str(e)[:80],flush=True)
  return float(meta['solusd']) if meta.get('solusd') else None

def candidates(stream,known):
 now=stream.execute('select max(seen) from fills').fetchone()[0] or 0
 rows=stream.execute("""select m,count(*),sum(case when b then sol else 0 end),max(t) from fills
  group by m having count(*)>=? and sum(case when b then sol else 0 end)>=? and max(t)<?""",(MIN_TRADES,MIN_BUY_SOL,now-QUIET)).fetchall()
 return [r[0] for r in rows if r[0] not in known]

def run():
 from bulk import connect,init
 from mayhem import resolve,allowed,curve
 import shutil
 if shutil.disk_usage(ROOT).free<512*1024**2:print('ingest skipped · disk almost full',flush=True);return 0
 db=connect();init(db)
 stream=sqlite3.connect(f'file:{STREAM}?mode=ro',uri=True,timeout=30)
 known={r[0] for r in db.execute('select m from pools')}
 todo=candidates(stream,known)
 if not todo:print('live ingest · nothing new',flush=True);return 0
 resolve(todo)
 regular=allowed()
 todo=[m for m in todo if m in regular]
 price=sol_usd(db)
 if not todo or not price:print('live ingest · no eligible mints',flush=True);return 0
 launches={m:(t,s or n) for m,t,n,s in stream.execute('select m,t,n,s from launches')}
 added=swaps=0
 for m in todo:
  fills=stream.execute('select id,w,t,b,sol,q,slot from fills where m=? and q>0 order by slot,rowid limit ?',(m,MAX_SWAPS)).fetchall()
  if not fills:continue
  start,name=launches.get(m,(fills[0][2],None))
  try:pool=curve(m)
  except Exception:pool=None
  rows=[('live_'+i,w,m,t,int(bool(b)),sol*price,sol/q*price,i.split(':')[0],repr(q),slot) for i,w,t,b,sol,q,slot in fills]
  with db:
   db.execute("insert or ignore into pools(m,p,name,start,state) values(?,?,?,?,'ok')",(m,pool,(name or m[:6])[:40],start))
   db.executemany('insert or ignore into swaps values(?,?,?,?,?,?,?,?,?,?)',rows)
  added+=1;swaps+=len(rows)
 with db:db.execute("insert or replace into meta values('live_ingest',?)",(json.dumps(dict(at=int(time.time()),mints=added,swaps=swaps)),))
 print(f'live ingest · {added} mints · {swaps} swaps · SOL ${price:.2f}',flush=True)
 db.close();stream.close()
 return added

def cluster_build():
 # Separate process so code updates to clusters.py apply without restarting this loop.
 import subprocess
 subprocess.run([sys.executable,'-u',str(ROOT/'clusters.py')],cwd=ROOT,check=False)

MIN_FREE=3*1024**3   # a rebuild writes a second copy of analysis.sqlite next to the old one

def free_ok():
 import shutil
 free=shutil.disk_usage(ROOT).free
 if free<MIN_FREE:print(f'rebuild skipped · only {free/1024**3:.1f} GB free on disk, need 3 GB',flush=True)
 return free>=MIN_FREE

def rerank():
 from ranking import rank
 if not free_ok():return False
 t=time.time()
 try:rank()
 finally:(ROOT/'analysis.next').unlink(missing_ok=True)
 print(f'analysis rebuilt in {time.time()-t:.0f}s',flush=True)
 return True
 cluster_build()

if __name__=='__main__':
 lock=open(ROOT/'live_ingest.lock','a')
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:raise SystemExit('live_ingest already running')
 pending=0;last_rank=0
 if not (ROOT/'clusters.sqlite').exists():
  cluster_build()
 while True:
  try:
   pending+=run()
   if pending and ('--loop' not in sys.argv or time.time()-last_rank>=RANK_EVERY):
    if rerank():pending=0
    last_rank=time.time()
  except Exception:traceback.print_exc()
  if '--loop' not in sys.argv:break
  time.sleep(600)
