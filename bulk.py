import sqlite3,time,json,threading,shutil,sys,fcntl
from concurrent.futures import ThreadPoolExecutor,as_completed
from research import ROOT,ADDRESS,IGNORED,fetch
from dashboard import ts
DB=ROOT/'quant.sqlite'
def connect():
 d=sqlite3.connect(DB,timeout=60)
 d.execute('pragma synchronous=normal')
 return d
def init(d):
 d.executescript("""
 pragma journal_mode=wal;
 create table if not exists pages(n integer primary key,size int);
 create table if not exists pools(m text primary key,p text,name text,start int,state text default 'pending',attempt int default 0);
 create table if not exists swaps(id text primary key,w text,m text,t int,b int,u real,v real,h text,amount text,slot int) without rowid;
 create index if not exists bymint on swaps(m,w,t);
 create table if not exists labels(k text primary key,name text);
 create table if not exists meta(k text primary key,v text);
 create table if not exists charts(m text primary key,data blob);
 """)
lock=threading.Lock()
next_call=0
def request(path):
 global next_call
 with lock:
  time.sleep(max(0,next_call-time.monotonic()))
  next_call=time.monotonic()+.16
 return fetch(path)
def jobs(items,fn):
 with ThreadPoolExecutor(28) as pool:
  todo={pool.submit(fn,i):i for i in items}
  for f in as_completed(todo):
   try: result=f.result()
   except Exception as e:
    print('Fehler',str(e)[:100],flush=True); result=None
   yield todo[f],result
def discover(d,target):
 done={r[0] for r in d.execute('select n from pages')}
 for start in range(1,1001,50):
  if d.execute("select count(*) from pools where state!='empty'").fetchone()[0]>=target+500:break
  ns=[n for n in range(start,start+50) if n not in done]
  if not ns:continue
  count=0
  for n,rows in jobs(ns,lambda n:request('dexes/pump-fun/pools?page='+str(n))):
   if rows is None:continue
   with d:
    for row in rows:
     a=row['attributes'];r=row['relationships'];m=r['base_token']['data']['id'].split('_',1)[1]
     if r['dex']['data']['id']!='pump-fun' or not ADDRESS.fullmatch(m) or not ADDRESS.fullmatch(a['address']):continue
     d.execute('insert or ignore into pools(m,p,name,start) values(?,?,?,?)',(m,a['address'],a['name'].split(' / ')[0],ts(a['pool_created_at']) if a.get('pool_created_at') else None))
    d.execute('insert or replace into pages values(?,?)',(n,len(rows)))
    count+=len(rows)
  print('Seiten bis',start+49,'Pools',d.execute('select count(*) from pools').fetchone()[0],flush=True)
  if not count and not d.execute('select 1 from pages where n between ? and ? and size>0',(start,start+49)).fetchone():break
if __name__=='__main__' and '--discover' in sys.argv:
 d=connect();init(d);discover(d,10000)

def seed(d):
 if d.execute("select 1 from meta where k='seed'").fetchone():return
 from dashboard import collect
 markets,trades,pnl,providers=collect()
 with d:
  d.executemany('insert or ignore into swaps values(?,?,?,?,?,?,?,?,?,?)',((i,*r) for i,r in trades.items()))
  for m,a in markets.items():
   d.execute("insert or ignore into pools(m,name,start,state) values(?,?,?,'archive')",(m,a['name'],a['start']))
   d.execute('insert or replace into charts values(?,?)',(m,json.dumps(a)))
  for k,v in [('providers',providers),('pnl',[(w,m,p) for (w,m),p in pnl.items()]),('seed',list(markets))]:
   d.execute('insert or replace into meta values(?,?)',(k,json.dumps(v)))
  d.execute("update pools set state='seed' where m in (select distinct m from swaps where b=1)")
 print('Archiv importiert',len(trades),flush=True)

def parse(m,rows):
 for row in rows:
  a=row['attributes'];w=a.get('tx_from_address')
  if not w or w in IGNORED or m not in (a['from_token_address'],a['to_token_address']):continue
  b=m==a['to_token_address'];s='to' if b else 'from'
  yield (row['id'],w,m,ts(a['block_timestamp']),b,a['volume_in_usd'],a['price_'+s+'_in_usd'],a['tx_hash'],a[s+'_token_amount'],a['block_number'])

def total(d):
 return d.execute("select count(*) from pools where state in ('seed','ok')").fetchone()[0]
def ingest(d,target):
 n=total(d);wait=0
 while n<target:
  if shutil.disk_usage(ROOT).free<2_000_000_000: print('Speicher knapp');break
  batch=d.execute("select m,p from pools where state in ('pending','retry') and attempt<3 order by attempt,rowid limit ?",(min(200,target-n),)).fetchall()
  if not batch:
   if wait>=12:break
   wait+=1;time.sleep(5);continue
  wait=0
  for (m,p),rows in jobs(batch,lambda item:list(parse(item[0],request('pools/'+item[1]+'/trades?trading_period=30d')))):
   state='retry' if rows is None else 'ok' if any(r[4] for r in rows) else 'empty'
   with d:
    if rows:d.executemany('insert or ignore into swaps values(?,?,?,?,?,?,?,?,?,?)',rows)
    d.execute('update pools set state=?,attempt=attempt+1 where m=?',(state,m))
   n+=state=='ok'
  print(time.strftime('%H:%M:%S'),n,'gekaufte Mints',flush=True)
  if (ROOT/'ranking.py').exists() and n//2000>int(dict(d.execute("select * from meta where k='indexed'")).get('indexed','0'))//2000:
   import subprocess
   subprocess.run([sys.executable,str(ROOT/'ranking.py')])
 print('Stand',total(d),flush=True)
if __name__=='__main__' and '--discover' not in sys.argv:
 d=connect();init(d)
 guard=open(ROOT/'collector.lock','a')
 fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
 seed(d)
 target=int(sys.argv[1]) if len(sys.argv)>1 else 10000
 if total(d)<target:
  with d:
   d.execute("update pools set attempt=0 where state='retry'")
  if '--resume' not in sys.argv:discover(d,target)
 ingest(d,target)
 if (ROOT/'ranking.py').exists():
  import subprocess
  subprocess.run([sys.executable,str(ROOT/'ranking.py')],check=True)
