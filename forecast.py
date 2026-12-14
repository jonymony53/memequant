"""Chronological, mint-disjoint analogue study for Pump.fun. No trading actions."""
from patterns import cohort,outcomes
import json,math,time,sqlite3
from contextlib import closing
from collections import Counter,defaultdict
from itertools import combinations,groupby
from statistics import median
from pathlib import Path
from functools import lru_cache
ROOT=Path(__file__).parent
MODEL=ROOT/'pattern_model.json'
def features(rows,start,t,graph):
 # (time, actor, buy, USD price, token qty), known by t
 if len(rows)<5 or t-rows[-1][0]>4 or rows[0][0]>t-10:return
 short=[r for r in rows if r[0]>t-10]
 if len(short)<2:return
 p=rows[-1][3]
 def change(n):
  old=next((x for x in reversed(rows) if x[0]<=t-n),None)
  return math.log(p/old[3]) if old else 0
 def vol(rs):return sum(r[3]*r[4] for r in rs)
 def flow(rs):return sum((1 if r[2] else -1)*r[3]*r[4] for r in rs)/max(.001,vol(rs))
 actors={r[1] for r in rows if r[2]}
 edges={w:actors.intersection(graph[w]) for w in actors if w in graph}
 linked={w for w in edges if edges[w]}
 left=set(linked);groups=[]
 while left:
  g={left.pop()};todo=list(g)
  while todo:
   add=edges[todo.pop()]&left
   g.update(add);left-=add;todo.extend(add)
  groups.append(g)
 groups.sort(key=lambda g:(-len(g),min(g)))
 group=[r for r in short if r[1] in linked]
 sells=[r for r in rows if not r[2] and r[1] in linked]
 follow=0;first=None;rebuy=False;remaining=[]
 for g in groups:
  sales=[r for r in sells if r[1] in g]
  if sales and t-sales[0][0]<=10:
   first=sales[0]
   remaining=sorted(g-{r[1] for r in sales})
   follow=len(set(r[1] for r in sales))/len(g)
   rebuy=any(r[1] in g and r[2] and r[0]>first[0] for r in short)
   break
 net=sum((1 if r[2] else -1)*r[4] for r in rows if r[1] in linked)
 others={r[1] for r in short if r[1] not in linked}
 base=[math.log(t-start+1),math.log(p*1e9),change(5),change(10),change(30),math.log(len(short)),math.log(1+vol(short)),flow(short),math.log(len(actors)+1)]
 extra=[math.log(1+len(linked)),min(3,len(groups)),vol(group)/max(vol(short),.001),flow(group),max(0,min(1,net/1e9)),follow,int(first!=None and not rebuy),math.log(1+len(others)),flow([r for r in short if r[1] not in linked])]
 info=dict(remaining=remaining,clusters=[sorted(g) for g in groups],groups=len(groups),linked=len(linked),others=len(others),first=first[1] if first else None,rebuy=rebuy,share=extra[2],balance=extra[4],age=t-start)
 anon,info["early"],_=cohort(rows,start,t)
 return base+extra+anon,sorted(linked),info

def path(rows,t,p):
 result=[]
 for i in range(6):
  prices=[p]+[r[3] for r in rows if t+i*5<r[0]<=t+i*5+5]
  result.append([max(prices),min(prices),prices[-1]])
  p=prices[-1]
 return result

def build():
 import numpy as np
 from bulk import connect
 db=connect()
 starts=dict(db.execute("select m,start from pools where state in ('seed','ok') and start>0"))
 from mayhem import allowed
 clean=allowed();starts={m:t for m,t in starts.items() if m in clean}
 times=sorted(starts.values());cut=times[int(len(times)*.4)];test=times[int(len(times)*.8)]
 pair=Counter();counts=Counter();later=[]
 for m,rs in groupby(db.execute('select m,t,w,b,v,amount from swaps where v>0 and amount is not null order by m,slot,id'),lambda x:x[0]):
  if m not in starts:continue
  start=starts[m]
  rows=[(t,w,b,p,float(q)) for _,t,w,b,p,q in rs if start<=t<=start+340]
  if not rows or rows[0][0]>start+5:continue
  if start<cut:
   ws=sorted({w for t,w,b,p,q in rows if b and t<cut and t-start<=30})
   counts.update(ws);pair.update(combinations(ws,2))
  else:later.append((m,start,rows))
 graph=defaultdict(set)
 for (a,b),n in pair.items():
  if n>=3 and n/min(counts[a],counts[b])>=.25:
   graph[a].add(b);graph[b].add(a)
 print('graph',len(graph),len(later),cut,test,flush=True)
 train=[];checks=[];allcases=0;coverage=Counter()
 for m,start,rows in later:
  for age in range(10,301,10):
   t=start+age
   if t>rows[-1][0]:break
   before=[r for r in rows if r[0]<=t]
   f=features(before,start,t,graph)
   if not f:continue
   allcases+=1
   if t+30<test:coverage[age]+=1
   if t+30>rows[-1][0] or not any(t+25<r[0]<=t+30 for r in rows):continue
   x,ws,info=f
   price=before[-1][3]
   y=[[round(n/price,7) for n in candle] for candle in path(rows,t,price)]
   rem=info['remaining']
   later_sellers={r[1] for r in rows if t<r[0]<=t+30 and not r[2]}
   case=[m,t,[round(v,5) for v in x],ws,y, bool(set(rem)<=later_sellers) if rem else None]
   case.extend([age,outcomes(cohort(before,start,t)[2],rows,t) if info["early"]["valid"] else None])
   if t+30<test:train.append(case)
   elif start>=test:checks.append(case)
 print('cases',len(train),len(checks),allcases,flush=True)
 mat=np.asarray([c[2] for c in train])
 scale=np.maximum(mat.std(axis=0),[.4,.4,.06,.1,.15,.4,.7,.35,.4,.4,.5,.3,.45,.06,.3,.3,.4,.4]+[.5,.3,.3,.1,.35,.5,.5,.4,.3,.35,.5,.5,1,.25])
 scale[9:18]*=1.8
 scale[18:]*=1.45
 model=dict(regularOnly=True,coverage={str(k):[sum(c[6]==k for c in train),v] for k,v in coverage.items()},train=train,graph={w:sorted(v) for w,v in graph.items()},scale=scale.tolist(),test=test,cut=cut,allcases=allcases)
 # One pre-specified first eligible window per test mint.
 used=set();results=[];events=defaultdict(list)
 for m,t,x,ws,y,_,age,label in checks:
  if m in used:continue
  used.add(m)
  if 'example' not in model and x[15]>0:model['example']=[m,t,x,ws,y]
  pairpred=predict(model,x,ws,m,evaluate=True)
  if not pairpred:continue
  predictions,rates=pairpred
  results.append([y[-1][-1]>1,*predictions])
  actual=[max(c[0] for c in y)>=1.3,min(c[1] for c in y)<=.8]
  if label is not None:actual.extend([label[0] is not None,label[1]])
  for j,value in enumerate(actual):
   if all(row[j] is not None for row in rates):
    events[['rise','drop','exit','hold'][j]].append([value,*[row[j] for row in rates]])
 a=np.array(results,float)

 scores=[]
 for col in [1,2,3]:
  scores.append(dict(accuracy=float(((a[:,col]>.5)==a[:,0]).mean()),brier=float(((a[:,col]-a[:,0])**2).mean())))
 diff=(a[:,3]-a[:,0])**2-(a[:,1]-a[:,0])**2
 bounds=np.quantile(np.random.default_rng(42).choice(diff,(1000,len(diff))).mean(axis=1),[.025,.975])
 model['report']=dict(n=len(results),market=scores[0],pattern=scores[1],wallet=scores[2],bounds=bounds.tolist(),up=float(a[:,0].mean()),trainMints=len(set(r[0] for r in train)))
 model['report']['events']={}
 for name,values in events.items():
  z=np.asarray(values,float)
  model['report']['events'][name]=dict(n=len(z),hits=int(z[:,0].sum()),brier=((z[:,1:]-z[:,:1])**2).mean(axis=0).tolist())
 print(model['report'],flush=True)
 model.pop('_cache',None);tmp=MODEL.with_suffix('.tmp');tmp.write_text(json.dumps(model,separators=(',',':')));tmp.replace(MODEL)
def predict(model,x,ws,m,evaluate=False):
 import numpy as np
 train=model['train']
 if '_cache' not in model:
  ix=defaultdict(list)
  for i,r in enumerate(train):
   for w in r[3]:ix[w].append(i)
  cache=(np.array([r[2] for r in train]),ix)
 else:cache=model['_cache']
 mat,ix=cache
 dist=((mat-x)/model['scale'])**2
 base=dist[:,:9].sum(axis=1)
 anon=base+dist[:,18:].sum(axis=1)
 extra=dist[:,9:18].sum(axis=1)
 overlap=np.zeros(len(mat))
 for w in ws:overlap[ix.get(w,[])]+=1
 both=anon+extra+np.where(overlap>=2,0,2.0) if ws else anon
 age=max(10,round((math.exp(x[0])-1)/10)*10)
 ages=np.array([r[6] for r in train])
 mask=ages==age
 def matches(d):
  seen=set();indices=[]
  options=np.flatnonzero(mask)
  for i in options[np.argsort(d[options])]:
   r=train[i]
   if r[0]==m or r[0] in seen:continue
   seen.add(r[0]);indices.append(i)
   if len(indices)==40:break
  return indices
 ids=matches(both);plain=matches(base)
 if len(ids)<15:return None if evaluate else dict(reason="Weniger als 15 Vergleichstokens dieses Alters")
 def prob(ids):return sum(train[i][4][-1][-1]>1 for i in ids)/len(ids)
 if evaluate:
  model['_cache']=cache
  def rates(index):
   ys=[train[i][4] for i in index]
   labels=[train[i][7] for i in index if train[i][7] is not None]
   return [sum(max(c[0] for c in y)>=1.3 for y in ys)/len(ys),
           sum(min(c[1] for c in y)<=.8 for y in ys)/len(ys),
           sum(a is not None for a,b in labels)/len(labels) if len(labels)>=10 else None,
           sum(b for a,b in labels)/len(labels) if len(labels)>=10 else None]
  indexes=[plain,matches(anon),ids]
  return [prob(i) for i in indexes],[rates(i) for i in indexes]
 paths=np.array([train[i][4] for i in ids])
 triggered=[i for i in ids if train[i][5] is not None and train[i][2][15]>0]
 anonymous=matches(anon)
 labels=[train[i][7] for i in anonymous if train[i][7] is not None] if x[23] else []
 exits=[a for a,b in labels if a is not None]
 return dict(pattern=dict(age=age,coverage=model['coverage'][str(age)],eligible=len(labels),exits=len(exits),
  seconds=median(exits) if exits else None,held=sum(b for a,b in labels),
  rally=int((paths[:,:,0].max(axis=1)>=1.3).sum()),anon=prob(anonymous)),follows=[sum(train[i][5] for i in triggered),len(triggered)],n=len(ids),p=prob(ids),base=prob(plain),same=sum(int(overlap[i]>=2) for i in ids),
  dump=float((paths[:,:,1].min(axis=1)<=.8).mean()),band=np.quantile(paths[:,-1,2],[.1,.9]).tolist(),
  candles=np.median(paths,axis=0).tolist(),report=model['report'])
@lru_cache(1)
def load_model(stamp):
 return json.loads(MODEL.read_text())

def project(m,raw,start,fx,venue,now):
 from mayhem import status
 if status(m)!=0:return dict(reason='Mayhem oder ungeprüfter Modus')
 if venue=='PumpSwap':
  from swap_windows import project_swap
  return project_swap(m,raw,int(now))
 if venue!='Pump.fun':return dict(reason='Unbekannter Pool')
 if not start or not fx or not raw:return dict(reason='Warte auf Pooldaten')
 if now-raw[-1][1]>5:return dict(reason='Letzter Trade älter als 5 s')
 if raw[0][1]>start+5:return dict(reason='Launch im Ausschnitt nicht erfasst')
 t=int(now)
 if t-start>300:return dict(reason='Außerhalb der ersten 5 Minuten')
 if t-start<10:return dict(reason='Mindestens 10 s ab Launch erforderlich')
 if not MODEL.exists():return dict(reason='Vergleichsindex fehlt')
 model=load_model(MODEL.stat().st_mtime_ns)
 if start<model['test']:return dict(reason='Token liegt im Trainingszeitraum')
 rows=[(ts,w,b,p*fx,q) for w,ts,slot,b,p,h,q,*_ in raw if start<=ts<=t and p>0]
 f=features(rows,start,t,model['graph'])
 if not f:return dict(reason='Zu wenige aktuelle Trades')
 x,ws,info=f
 result=predict(model,[round(v,5) for v in x],ws,m)
 result.update(info=info,t=t)
 return result

if __name__=='__main__':build()

def replay(db):
 model=load_model(MODEL.stat().st_mtime_ns)
 m,t,x,ws,y=model['example']
 start,name=db.execute('select start,name from pools where m=?',(m,)).fetchone()
 raw=db.execute('select w,t,slot,b,v,h,amount from swaps where m=? and t between ? and ? and v>0 and amount is not null order by slot,id',(m,start,t)).fetchall()
 rows=[[w,ts,s,b,p,h,float(q),'Archiv'] for w,ts,s,b,p,h,q in raw]
 f=project(m,rows,start,1,'Pump.fun',t)
 f['actual']=y
 return dict(m=m,forecast=f,rows=rows,venue='Pump.fun',name=name,status='Replay',fx=1,total=1e9,cap=False,live=0,known={w:1 for w in ws},src='Historischer Test · USD · 1 Mrd. Token angenommen',at=0,gap=False,market=None)

def live_scenario(a,start):
 if not start or a['gap'] or a['status']!='Verbunden':
  return dict(reason='Kein lückenloser Launch-Stream')
 now=int(time.time())
 f=project(a['m'],a['rows'],start,a['fx'],a['venue'],now)
 if a['rows'] and a['venue']=='Pump.fun' and ('candles' in f or (ROOT/'forward.sqlite').exists()):
  journal(a,f,now)
 return f

def journal(a,f,now):
 # Keep first estimate per 5s bucket, including forecasts whose outcomes never arrive.
 with closing(sqlite3.connect(ROOT/'forward.sqlite',timeout=1)) as db,db:
  db.execute('create table if not exists forecasts(m text,bucket int,t int,price real,p real,market real,median real,linked int,observed real,primary key(m,bucket))')
  if 'candles' in f:db.execute('insert or ignore into forecasts values(?,?,?,?,?,?,?,?,NULL)',(a['m'],now//5,now,a['rows'][-1][4],f['p'],f['base'],f['candles'][-1][2],f['info']['linked']))
  for t,price in db.execute('select t,price from forecasts where m=? and observed is null and t<=?',(a['m'],now-30)):
   if a['rows'][-1][1]<t+30:continue
   end=next((x[4] for x in reversed(a['rows']) if t+25<x[1]<=t+30),None)
   if end:db.execute('update forecasts set observed=? where m=? and t=?',(end/price,a['m'],t))
