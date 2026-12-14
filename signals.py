"""Pairwise evidence, restricted to first observed trades per mint."""
from collections import defaultdict
from research import CACHE
from dashboard import read
import json
class Evidence:
 def __init__(self,out):
  self.db=out
  out.executescript("""
  create table signals(w text,p text,n int,buy int,sameSlot int,sellN int,sell int,both int,j real,early int,dev int,coverage int,funding int,wide int,tight int,large int,follow int, primary key(w,p)) without rowid;
  create table launches(m text primary key,data text);
  create table transfers(w text primary key,data text);
  """)
  self.times=defaultdict(dict);self.launch={};self.transfers={};self.senders=defaultdict(set)
  self.hashes=set()
  from mayhem import allowed
  clean=allowed()
  for f in CACHE.glob('event_*.json'):
   a=read(f);m=a['mint']
   if m not in clean:continue
   self.launch[m]={a['creator'],a['launch_user']}
   out.execute('insert into launches values(?,?)',(m,json.dumps(a)))
  for f in CACHE.glob('incoming_*.json'):
   w=f.stem[9:];a=read(f);self.transfers[w]=a
   self.hashes.update(r[3] for r in a['incoming'])
  self.swaps=set()
 def prepare(self):
  for w,a in self.transfers.items():
   inc=[r for r in a['incoming'] if r[3] not in self.swaps and r[2]>=.01 and w!=r[0]]
   self.transfers[w]=inc
   for sender,*_ in inc:self.senders[sender].add(w)
   self.db.execute('insert into transfers values(?,?)',(w,json.dumps(dict(count=a['count'],incoming=inc))))
 def pair(self,w,p,common,fast,j,seen):
  a,b=self.times[w],self.times[p]
  after=before=same=exits=sold=both=early=dev=coverage=0
  for m in common:
   slot,t,exit1,e1=a[m];slot2,u,exit2,e2=b[m]
   same+=slot==slot2;after+=slot2==slot+1;before+=slot==slot2+1
   early+=e1 and e2
   if exit1!=None and exit2!=None:
    exits+=1
    if abs(exit1-exit2)<=5:
     sold+=1;both+=abs(t-u)<=5
   if m in self.launch:
    coverage+=1;dev+=w in self.launch[m] or p in self.launch[m]
  funding=None
  if w in self.transfers and p in self.transfers:
   funding=len(self.sources(w,p,common,seen))
  n=len(common)
  wide=min(len(a),len(b))>=30 and j<=.2 and early>=3 and fast>=3
  tight=n>=5 and j>=.6 and fast>=.8*n
  self.db.execute('insert into signals values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)',(w,p,n,fast,same,exits,sold,both,j,early,dev,coverage,funding,wide,tight,after if after>=before else -before))
 def sources(self,w,p,common,seen):
  return {s for s,t,_,h in self.transfers[w] for r,u,_,g in self.transfers[p] if s==r and s not in (w,p) and len(self.senders[s])<=5 and any(0<seen[w][m]-t<=86400 and 0<seen[p][m]-u<=86400 for m in common)}
 def finish(self,sizes):
  self.db.execute('create temp table big(w text primary key)')
  self.db.executemany('insert into big values(?)',[(w,) for w,x in sizes.items() if x>=250])
  self.db.execute('update signals set large=1 where w in big and p in big')
  self.db.execute('create index syncorder on signals(both desc,buy desc,n desc)')
  self.db.execute('create index secondwallet on signals(p)')
