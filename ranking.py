"""Rebuild an atomic read-only snapshot. Memory bounded by positions, not tick history."""
from collections import defaultdict, Counter
from itertools import groupby
from statistics import median
import hashlib, json, time, sqlite3, fcntl
from bulk import connect,ROOT
from dashboard import closed_result,avg,read,CACHE
SNAP=ROOT/'analysis.sqlite'
def encode(x):
 return json.dumps(x,separators=(',',':'),allow_nan=False)
def rank():
 guard=open(ROOT/'rank.lock','a')
 fcntl.flock(guard,fcntl.LOCK_EX)
 db=connect()
 tmp=ROOT/'analysis.next'
 tmp.unlink(missing_ok=True)
 out=sqlite3.connect(tmp)
 out.executescript("""
 pragma journal_mode=off;
 pragma synchronous=off;
 create table pos(w text,m text,first int,entry int,exit int,usd real,buys int,share real,change real,pnl real,source text,last int,primary key(w,m)) without rowid;
 create table summary(w text primary key,data text);
 create table peer(w text,p text,n int,fast int,j real,lag real);
 create table cards(id text primary key,kind int,n int,shared int,rank real,volume real,provider real,large int,small int,mixed int,whales int,fresh int,fast int,data text);
 create table members(id text,w text,primary key(id,w)) without rowid;
 create table token(m text primary key,name text,fresh int);
 create table stats(data text);
 """)
 from signals import Evidence
 ev=Evidence(out)
 meta=dict(db.execute('select * from meta'))
 providers=json.loads(meta['providers'])
 pnl={(w,m):v for w,m,v in json.loads(meta['pnl'])}
 base=read(CACHE/'baseline.json')
 old=set(base['mints']);original=set(base['wallets'])
 pools=db.execute("select m,name,start,state from pools where state in ('seed','ok','empty','archive') order by rowid").fetchall()
 from mayhem import allowed
 clean=allowed();pools=[r for r in pools if r[0] in clean]
 buyers=defaultdict(list); seen=defaultdict(dict); new=set(); fresh=set()
 trades=0
 for m,name,start,state in pools:
  changes={}
  cache=db.execute('select data from charts where m=?',(m,)).fetchone()
  if cache:
   a=json.loads(cache[0]);step=a['step']
   changes={r[0]:100*(r[4]/r[1]-1) for r in a['bars'] if r[1]}
  rows=db.execute('select w,t,b,u,v,h,amount,slot from swaps where m=? order by w,t,slot,id',(m,)).fetchall()
  ev.swaps.update(r[5] for r in rows if r[5] in ev.hashes)
  trades+=len(rows)
  volume=sum(r[3] or 0 for r in rows)
  if state not in ('seed','ok'):continue
  out.execute('insert into token values(?,?,?)',(m,name,m not in old))
  if m not in old:new.add(m)
  for w,g in groupby(rows,key=lambda r:r[0]):
   r=[e[1:] for e in g]
   buys=[e for e in r if e[1]]
   if not buys:continue
   first=buys[0][0];vol=sum(b[2] or 0 for b in buys)
   sale=next((x[0]-first for x in r if not x[1] and (x[0],x[-1])>=(first,buys[0][-1])),None)
   ev.times[w][m]=(buys[0][-1],first,first+sale if sale is not None else None,start is not None and 0<=first-start<=5)
   result=closed_result(r);source='Saldo'
   if result is None:result=pnl.get((w,m));source='CG' if result is not None else None
   out.execute('insert into pos values(?,?,?,?,?,?,?,?,?,?,?,?)',(w,m,first,first-start if start and first>=start else None,sale,vol,len(buys),100*vol/volume if volume else None,changes.get(first-first%step) if changes else None,result,source,r[-1][0]))
   seen[w][m]=first;buyers[m].append(w)
   if m in new:fresh.add(w)
 print('Positionen',len(seen),len(buyers),trades,flush=True)
 ev.prepare()
 edges=defaultdict(set);strong=[];best=Counter();links=0
 for m in buyers:buyers[m]=[w for w in buyers[m] if len(seen[w])>=3]
 for w,ms in seen.items():
  if len(ms)<3:continue
  counts=Counter(p for m in ms for p in buyers[m] if p>w)
  for p,n in counts.items():
   if n<3:continue
   other=seen[p];shared=ms.keys()&other.keys()
   lag=[other[m]-ms[m] for m in shared]
   fast=sum(abs(t)<=5 for t in lag);j=n/(len(ms)+len(other)-n);l=median(lag)
   out.executemany('insert into peer values(?,?,?,?,?,?)',[(w,p,n,fast,j,l),(p,w,n,fast,j,-l)])
   ev.pair(w,p,shared,fast,j,seen)
   links+=1;best[w]=max(best[w],n);best[p]=max(best[p],n)
   if j>=.5 or fast>=3:
    edges[w].add(p);edges[p].add(w);strong.append((-n,w,p))
 out.execute('create index links on peer(w,n desc,fast desc)')
 print('Paare',links,len(strong),flush=True)
 sizes={};mixed=whales=groups=0
 totals={}
 def card(ws,id,kind,title,check=None,items=None):
  nonlocal mixed,whales,groups
  if not kind:
   closed=sorted((r[11],r[9]) for r in items if r[10]=='Saldo')
   value=sum(r[1] for r in closed) if closed else None
   count=len(closed);volume=sum(r[5] for r in items)
   if id in edges or id in original:
    totals[id]=(volume,value or 0,count,closed[-24:])
   ms=seen[id].keys();shared=best[id]
  else:
   ms=set().union(*(seen[w] for w in ws))
   smallest=min(ws,key=lambda w:len(seen[w]))
   shared=sum(all(m in seen[w] for w in ws) for m in seen[smallest])
   volume=sum(totals[w][0] for w in ws)
   count=sum(totals[w][2] for w in ws)
   value=sum(totals[w][1] for w in ws) if count else None
   closed=sorted(e for w in ws for e in totals[w][3])
  small=sum(sizes[w]<50 for w in ws);large=sum(sizes[w]>=250 for w in ws)
  if kind==1:
   mixed+=bool(small and large);whales+=large>=2;groups+=1
  data=dict(id=id,ws=ws,title=title,multi=bool(kind),n=len(ms),shared=shared,closed=[dict(pnl=v) for _,v in closed[-24:]],closedN=count,total=sum(len(seen[w]) for w in ws),rank=value,volume=volume,small=small,large=large,provider=providers.get(id),check=check,testTotal=len(ms&new) if check else None)
  out.execute('insert into cards values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(id,kind,len(ms),len(check['ms']) if check else shared,value,volume,providers.get(id),large,small==len(ws),bool(small and large),large>=2,id in fresh and id not in original,check['fast'] if check else 0,encode(data)))
  out.executemany('insert into members values(?,?)',[(id,w) for w in ws])
 for w,g in groupby(out.execute('select * from pos order by w'),key=lambda r:r[0]):
  items=list(g);sizes[w]=median(i[5]/i[6] for i in items)
  a=dict(n=len(items),typical=sizes[w],size=sum(i[5] for i in items)/sum(i[6] for i in items),provider=providers.get(w))
  for k,i in [('entry',3),('exit',4),('share',7),('change',8)]:a[k]=avg(r[i] for r in items)
  out.execute('insert into summary values(?,?)',(w,encode(a)))
  card([w],w,0,w[:6]+'…'+w[-4:],items=items)
 ev.finish(sizes)
 covered=set()
 for neg,w,p in sorted(strong):
  if (w,p) in covered:continue
  members=[w,p];common=seen[w].keys()&seen[p].keys();core=common
  for c in sorted(edges[w]&edges[p],key=lambda v:(-len(common&seen[v].keys()),v)):
   overlap=core&seen[c].keys()
   if len(overlap)>=max(3,-neg*.5) and all(t in edges[c] for t in members):
    members.append(c);core=overlap
  members.sort()
  for i,t in enumerate(members):
   covered.update((t,y) for y in members[i+1:])
  id='~'+hashlib.sha256(':'.join(members).encode()).hexdigest()[:16]
  card(members,id,1,'Gruppe '+str(groups+1))
 eligible=matches=three=0
 for i,ws in enumerate([],1):
  if not set(ws)<=fresh:continue
  eligible+=1
  joint=sorted(new.intersection(*(seen[w] for w in ws)))
  if not joint:continue
  fast=sum(max(t)-min(t)<=5 for t in ([seen[w][m] for w in ws] for m in joint))
  matches+=1;three+=len(joint)>=3
  card(ws,'!'+str(i),2,'Altgruppe '+str(i),dict(ms=joint,fast=fast))
 out.executescript('create index bywallet on members(w);create index byrank on cards(kind,rank desc);')
 stats=dict(n=len(buyers),trades=trades,wallets=len(seen),groups=groups,mixed=mixed,whales=whales,links=links,new=len(new),fresh=len(fresh-original),repeat=len(fresh&original),eligible=eligible,matches=matches,three=three,base=len(base['groups']),at=int(time.time()))
 out.execute('insert into stats values(?)',(encode(stats),));out.commit();out.close()
 tmp.replace(SNAP)
 with db:db.execute("insert or replace into meta values('indexed',?)",(str(len(buyers)),))
 print(stats,flush=True)
if __name__=='__main__':
 from bulk import total
 with connect() as db:
  if '--force' in __import__('sys').argv or not SNAP.exists() or total(db)!=int(dict(db.execute("select * from meta where k='indexed'")).get('indexed',0)):
   rank()
