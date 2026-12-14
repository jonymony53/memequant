"""Pump.fun CreateEvent and BondingCurve flags. Unknown is never eligible."""
from pathlib import Path
import base64,sqlite3,hashlib,time,sys
from functools import lru_cache
from check_launch import PROGRAM
from alpha_supply import P,D,encode,decode
ROOT=Path(__file__).parent
def flag(raw,pos):
 return raw[pos] if len(raw)>pos and raw[pos] in (0,1) else None
def curve(m):
 prefix=b'bonding-curve'+decode(m)
 for bump in range(255,-1,-1):
  b=hashlib.sha256(prefix+bytes([bump])+decode(PROGRAM)+b'ProgramDerivedAddress').digest()
  y=int.from_bytes(b,'little')%(2**255)
  if pow((y*y-1)*(D*y*y+1)%P,(P-1)//2,P)==P-1:return encode(b)
 raise ValueError()
def parse(a):
 if not a or a.get('owner')!=PROGRAM:return None
 raw=base64.b64decode(a['data'][0])
 if not raw.startswith(hashlib.sha256(b'account:BondingCurve').digest()[:8]):return None
 return flag(raw,81)
def db():
 d=sqlite3.connect(ROOT/'modes.sqlite',timeout=15)
 d.execute('create table if not exists modes(m text primary key,mode integer,source text,at integer)')
 return d
def store(d,m,v,source):
 if v in (0,1):
  d.execute('insert into modes values(?,?,?,?) on conflict(m) do update set mode=max(mode,excluded.mode),source=excluded.source,at=excluded.at where excluded.mode>=mode',(m,v,source,int(time.time())))
def allowed():
 d=db();a={r[0] for r in d.execute('select m from modes where mode=0')};d.close();return a
def resolve(ms):
 from evidence import rpc
 d=db()
 known=dict(d.execute('select m,mode from modes'))
 todo=list(dict.fromkeys(m for m in ms if m not in known))
 for i in range(0,len(todo),100):
  batch=todo[i:i+100]
  try:
   a=rpc('getMultipleAccounts',[[curve(m) for m in batch],{'encoding':'base64','commitment':'confirmed'}])['value']
   if len(a)!=len(batch):raise ValueError()
   with d:
    for m,r in zip(batch,a):store(d,m,parse(r),'curve')
   print(i,len(batch),d.execute('select mode,count(*) from modes group by mode').fetchall(),flush=True)
  except Exception as e:print(type(e).__name__,str(e)[:80],flush=True)
  time.sleep(1.1)
 d.close()
if __name__=='__main__':
 d=sqlite3.connect(ROOT/'training/stream.sqlite')
 ms=[r[0] for r in d.execute('select m from launches order by t desc')]
 ms=[m for m in ms if m.startswith(('6HaMimo','GPQLysu','ADKkP','ELQv3'))]+ms
 if '--all' in sys.argv:ms.extend(r[0] for r in sqlite3.connect(ROOT/'quant.sqlite').execute('select m from pools'))
 resolve(ms)

def status(m,refresh=False):
 with sqlite3.connect(ROOT/'modes.sqlite') as d:
  row=d.execute("select mode from modes where m=?",(m,)).fetchone()
 if row:return row[0]
 if refresh:
  resolve([m])
  return status(m)
 return None

def filtered(d):
 d.execute("attach database ? as filterdb",(str(ROOT/'modes.sqlite'),))
 for name in ('launches','fills','inputs','predictions','quality','regular_predictions','regular_inputs'):
  if d.execute("select 1 from main.sqlite_master where name=?",(name,)).fetchone():
   d.execute(f'create temp view {name} as select a.*,a.rowid as rowid from main.{name} a join filterdb.modes b on a.m=b.m where b.mode=0')
 return d

def resolve_watch(address):
 from evidence import rpc
 from ca_scan import valid
 if not valid(address) or encode(decode(address))!=address:raise ValueError()
 mode=status(address)
 if mode is not None:return dict(m=address,mode=mode)
 values=rpc('getMultipleAccounts',[[address,curve(address)],{'encoding':'base64','commitment':'confirmed'}])['value']
 a=values[0] or {}
 if a.get('owner')=='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA':
  data=base64.b64decode(a['data'][0])
  if len(data)<107 or data[:8]!=hashlib.sha256(b'account:Pool').digest()[:8]:raise ValueError()
  if encode(data[75:107])!='So11111111111111111111111111111111111111112':return dict(error='Nur SOL-Paare unterstützt')
  m=encode(data[43:75])
  return dict(m=m,mode=status(m,True))
 mode=parse(values[1])
 if mode is not None:
  d=db()
  with d:store(d,address,mode,'curve')
  d.close()
 return dict(m=address,mode=mode)
