"""One historical observation per mint and matching ten-second state."""
from collections import defaultdict
from bisect import bisect_right
from itertools import groupby
from statistics import median
import sqlite3,os
from bulk import ROOT,connect
FILE=ROOT/'market_windows.sqlite'

def state(rows):
 # (time,slot,buy,usd price), ordered by slot
 t=rows[-1][0]
 p=median(x[3] for x in rows if x[1]==rows[-1][1])
 base=[x for x in rows if t-15<=x[0]<=t-10]
 if not base or not p:return
 b=median(x[3] for x in base if x[1]==base[-1][1])
 recent=[x for x in rows if x[0]>t-10]
 if not b or len(recent)<3:return
 move=p/b-1
 frac=sum(x[2] for x in recent)/len(recent)
 return (int(move>.05)-int(move<-.05),int(frac>.6)-int(frac<.4),int(len(recent)>=12)),p

def observations(rows):
 times=[x[0] for x in rows];seen=set()
 for i,(t,s,_,_) in enumerate(rows):
  if i+1<len(rows) and rows[i+1][0]==t:continue
  result=state(rows[bisect_right(times,t-16):i+1])
  if not result:continue
  key,p=result
  if key in seen:continue
  seen.add(key)
  for h in (30,60):
   j=bisect_right(times,t+h)
   future=rows[i+1:j]
   if not future or future[-1][0]<t+h-5 or times[-1]<t+h:continue
   end=median(x[3] for x in future if x[1]==future[-1][1])
   yield (*key,h,t+h,100*(end/p-1),int(min(x[3] for x in future)<=.8*p))

def build():
 from mayhem import allowed
 clean=allowed()
 db=connect()
 tmp=FILE.with_suffix('.tmp')
 with sqlite3.connect(tmp) as d:
  d.executescript('drop table if exists obs;create table obs(m text,mv int,flow int,busy int,h int,until int,ret real,dump int);')
  d.execute('create table ends(m text primary key,t int)')
  for m,g in groupby(db.execute('select m,t,slot,b,v from swaps where v>0 order by m,slot,t'),lambda r:r[0]):
   if m not in clean:continue
   rows=[r[1:] for r in g]
   d.execute("insert into ends values(?,?)",(m,rows[-1][0]))
   d.executemany('insert into obs values(?,?,?,?,?,?,?,?)',((m,*v) for v in observations(rows)))
  d.execute('create index idx on obs(mv,flow,busy,until)')
  print(d.execute('select count(*) from obs').fetchone())
 d.close();os.replace(tmp,FILE)

def context(rows,m,cutoff):
 r=state([(t,s,b,v) for w,t,s,b,v,h in rows if v and v>0]) if rows and rows[-1][4] else None
 if not r or not FILE.exists():return None
 d=sqlite3.connect(FILE)
 try:
  return dict(key=r[0],windows=d.execute('select h,count(*),sum(ret>0),sum(ret<0),sum(dump) from obs where mv=? and flow=? and busy=? and until<? and m<>? group by h',(*r[0],cutoff,m)).fetchall())
 finally:d.close()

if __name__=='__main__':build()
