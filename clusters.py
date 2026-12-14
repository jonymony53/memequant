"""MemeQuant wallet detection v2: likelihood-ratio clustering of Pump.fun wallets.

Reads analysis.sqlite (one row per wallet and token: first buy, first sale, size) and writes
clusters.sqlite. Model, per pair of wallets a, b with shared tokens S:

  Chance of a coincidence on token m (empirical, per token and moment):
      p_m = (c_m + 1) / (n_m + 1)
      c_m = other buyers of m whose first buy lies within ±Δ of a's first buy, n_m = buyers of m
  Evidence from entries (q = P(same operator enters within Δ | both bought m)):
      co-entry      ln(q / p_m)
      no co-entry   ln((1 - q) / (1 - p_m))
  Evidence from exits (first sales, same form with q_x and the sellers' density)
  Evidence from size (median buy, d = |ln(size_a / size_b)|):
      ln(σ0/σ1) − d²/(2σ1²) + d²/(2σ0²)
  Total LLR(a,b) = Σ entries + Σ exits + size
  Membership probability with prior π:  P = 1 / (1 + exp(−(LLR + ln(π/(1−π)))))

A busy launch second (snipers) makes p_m large, so coincidences there count for little; a
coincidence in a quiet minute counts a lot. Missing coincidences on shared tokens count against
the pair, so wallets that merely like the same tokens drift apart.

Roles before clustering:
  bot   wallet in more than BOT_TOKENS sampled tokens or linked to more than BOT_DEGREE wallets
  copy  enters after one leader on ≥80% of shared tokens, always later than Δ, and most of its
        tokens are the leader's. Directional consistency D = (ahead − behind) / |S|.
Clusters are the connected components of pairs with P ≥ 0.5; components larger than MAX_CLUSTER
are split again with a stricter threshold. Probable members are wallets outside any cluster
whose evidence against a whole cluster reaches P ≥ 0.5 (rotated or fresh wallets).

Temporal check: the model is also fitted on the earliest 70% of tokens and tested on the rest.
"""
import sqlite3,json,time,hashlib,math,os,bisect,random
from collections import defaultdict
from statistics import median
from pathlib import Path
ROOT=Path(__file__).resolve().parent
SNAP=ROOT/'analysis.sqlite'
OUT=Path(os.environ.get('MQ_CLUSTERS',ROOT/'clusters.sqlite'))

DELTA=2            # seconds
Q_ENTRY=.8         # P(co-entry | same operator, both bought)
Q_EXIT=.5          # P(co-exit | same operator, both sold)
SIGMA_SAME=.6      # spread of ln(size ratio) within an operator
SIGMA_ANY=1.6      # spread between unrelated wallets
PRIOR=1e-3         # prior probability that two candidate wallets share an operator
LOGIT_PRIOR=math.log(PRIOR/(1-PRIOR))
BOT_TOKENS=250
BOT_DEGREE=1500
COPY_WINDOW=60
MAX_CLUSTER=40
MIN_SHARED=3

def load():
 d=sqlite3.connect(SNAP.as_uri()+'?mode=ro&immutable=1',uri=True)
 buy=defaultdict(dict);sell=defaultdict(dict);size=defaultdict(list);usd={}
 for w,m,t,x,u in d.execute('select w,m,first,exit,usd from pos'):
  buy[w][m]=t
  if x is not None:sell[w][m]=t+x
  if u:size[w].append(u);usd[w,m]=u
 degree=dict(d.execute('select w,count(*) from peer group by w'))
 pairs=[(w,p) for w,p in d.execute('select w,p from peer where w<p and n>=?',(MIN_SHARED,))]
 d.close()
 return buy,sell,{w:median(v) for w,v in size.items()},usd,degree,pairs

class Density:
 """Sorted event times per token, to count how many others acted within ±Δ."""
 def __init__(self,events):
  self.t=defaultdict(list)
  for w,ms in events.items():
   for m,t in ms.items():self.t[m].append(t)
  for v in self.t.values():v.sort()
 def chance(self,m,t):
  v=self.t[m];n=len(v)
  c=bisect.bisect_right(v,t+DELTA)-bisect.bisect_left(v,t-DELTA)-1
  return (max(c,0)+1)/(n+1)

def size_llr(a,b,sz):
 if not sz.get(a) or not sz.get(b):return 0
 d=abs(math.log(sz[a]/sz[b]))
 return math.log(SIGMA_ANY/SIGMA_SAME)-d*d/(2*SIGMA_SAME**2)+d*d/(2*SIGMA_ANY**2)

def evidence(a,b,tokens,buy,sell,dbuy,dsell):
 llr=0;co=cx=0
 for m in tokens:
  ta,tb=buy[a][m],buy[b][m]
  p=max(dbuy.chance(m,ta),dbuy.chance(m,tb))
  if abs(ta-tb)<=DELTA:llr+=math.log(Q_ENTRY/p);co+=1
  else:llr+=math.log((1-Q_ENTRY)/(1-min(p,.95)))
  xa,xb=sell.get(a,{}),sell.get(b,{})
  if m in xa and m in xb:
   sa,sb=xa[m],xb[m];p=max(dsell.chance(m,sa),dsell.chance(m,sb))
   if abs(sa-sb)<=DELTA:llr+=math.log(Q_EXIT/p);cx+=1
   else:llr+=math.log((1-Q_EXIT)/(1-min(p,.95)))
 return llr,co,cx

def direction(a,b,tokens,buy):
 lags=[buy[b][m]-buy[a][m] for m in tokens]
 ahead=sum(DELTA<l<=COPY_WINDOW for l in lags);behind=sum(-COPY_WINDOW<=l<-DELTA for l in lags)
 return ahead,behind,len(lags)

def fit(buy,sell,sz,degree,pairs,keep=None):
 """keep: optional set of tokens (temporal split). Returns roles, edges, clusters, probable."""
 if keep is not None:
  buy={w:{m:t for m,t in ms.items() if m in keep} for w,ms in buy.items()}
  sell={w:{m:t for m,t in ms.items() if m in keep} for w,ms in sell.items()}
 dbuy,dsell=Density(buy),Density(sell)
 bots={w for w,ms in buy.items() if len(ms)>BOT_TOKENS or degree.get(w,0)>BOT_DEGREE}
 copy={};edges={}
 for a,b in pairs:
  if a in bots or b in bots:continue
  S=buy[a].keys()&buy[b].keys()
  if len(S)<MIN_SHARED:continue
  ahead,behind,k=direction(a,b,S,buy)
  for f,l,n,cov in ((b,a,ahead,k/len(buy[b])),(a,b,behind,k/len(buy[a]))):
   if n>=.8*k and cov>=.5:
    s=n/k*cov
    if s>copy.get(f,(0,))[0]:copy[f]=(s,l,k)
  llr,co,cx=evidence(a,b,S,buy,sell,dbuy,dsell)
  llr+=size_llr(a,b,sz)
  if co>=2 and llr+LOGIT_PRIOR>=0:edges[a,b]=(llr,co,cx,k)
 copy={w:v for w,v in copy.items() if v[0]>=.55}
 adj=defaultdict(dict)
 for (a,b),e in edges.items():
  if a in copy or b in copy:continue
  adj[a][b]=adj[b][a]=e[0]
 def components(level):
  parent={}
  def find(x):
   while parent.setdefault(x,x)!=x:parent[x]=parent[parent[x]];x=parent[x]
   return x
  for a in adj:
   for b,l in adj[a].items():
    if l+LOGIT_PRIOR>=level:parent[find(a)]=find(b)
  comps=defaultdict(list)
  for w in list(parent):comps[find(w)].append(w)
  return [sorted(c) for c in comps.values() if len(c)>=2]
 final=[];todo=[(c,0) for c in components(0)]
 while todo:
  c,level=todo.pop()
  if len(c)<=MAX_CLUSTER:final.append(c);continue
  if level>=12:continue
  inside=set(c);todo.extend((s,level+2) for s in components(level+2) if set(s)<=inside)
 clusters={'#'+hashlib.sha256(':'.join(c).encode()).hexdigest()[:12]:c for c in final}
 where={w:i for i,c in clusters.items() for w in c}
 # Probable members: score each remaining wallet against a whole cluster.
 by_mint=defaultdict(list)
 for i,c in clusters.items():
  for w in c:
   for m,t in buy[w].items():by_mint[m].append((t,i))
 probable={}
 for w,ms in buy.items():
  if w in where or w in bots or w in copy:continue
  touched=defaultdict(list)
  for m,t in ms.items():
   for t2,i in by_mint.get(m,()):touched[i].append((m,abs(t-t2)<=DELTA))
  best=None
  for i,hits in touched.items():
   per={}
   for m,hit in hits:per[m]=per.get(m,False) or hit
   co=sum(per.values())
   if co<1:continue
   llr=0
   for m,hit in per.items():
    p=dbuy.chance(m,ms[m])
    llr+=math.log(Q_ENTRY/p) if hit else math.log((1-Q_ENTRY)/(1-min(p,.95)))
   members=clusters[i];cs=median([sz[x] for x in members if sz.get(x)] or [0])
   if cs and sz.get(w):
    d=abs(math.log(sz[w]/cs));llr+=math.log(SIGMA_ANY/SIGMA_SAME)-d*d/(2*SIGMA_SAME**2)+d*d/(2*SIGMA_ANY**2)
   post=1/(1+math.exp(-(llr+LOGIT_PRIOR)))
   if post>=.5 and (not best or post>best[0]):best=(post,i,co,llr)
  if best:probable[w]=best
 return dict(bots=bots,copy=copy,edges=edges,clusters=clusters,probable=probable,buy=buy,sell=sell)

def validate(buy,sell,sz,degree,pairs,usd):
 """Fit on the earliest 70% of tokens, then measure on later tokens how often pairs that both
 bought a token entered within ±Δ of each other: clustered pairs vs. unrelated pairs."""
 start={}
 for ms in buy.values():
  for m,t in ms.items():start[m]=min(t,start.get(m,t))
 order=sorted(start,key=start.get);cut=int(len(order)*.7)
 train=set(order[:cut]);test=set(order[cut:])
 f=fit(buy,sell,sz,degree,pairs,train)
 def rate(pairs_):
  hit=tot=0
  for a,b in pairs_:
   S=[m for m in buy[a].keys()&buy[b].keys() if m in test]
   for m in S:
    tot+=1;hit+=abs(buy[a][m]-buy[b][m])<=DELTA
  return hit,tot
 pos=[(a,b) for c in f['clusters'].values() for i,a in enumerate(c) for b in c[i+1:]]
 cand=[(a,b) for a,b in pairs if a not in f['bots'] and b not in f['bots'] and (a,b) not in f['edges']]
 random.seed(7);base=random.sample(cand,min(len(cand),200000))
 # Raw-group rule of the first version (≥3 shared tokens and ≥50% overlap) on the same split.
 old=[]
 for a,b in pairs:
  A={m for m in buy[a] if m in train};B={m for m in buy[b] if m in train}
  if len(A&B)>=3 and len(A&B)/len(A|B)>=.5:old.append((a,b))
 h1,t1=rate(pos);h0,t0=rate(base);h2,t2=rate(old)
 return dict(trainTokens=len(train),testTokens=len(test),clusterPairs=len(pos),clusterHits=h1,clusterTrials=t1,
  baseHits=h0,baseTrials=t0,oldHits=h2,oldTrials=t2,
  clusterRate=h1/t1 if t1 else None,baseRate=h0/t0 if t0 else None,oldRate=h2/t2 if t2 else None)

def fake_share(buy,usd,res):
 """How much of the sampled buy volume comes from bots, copy traders and operator clusters,
 overall and in each token's first 60 seconds."""
 roles={w:'bot' for w in res['bots']}
 roles.update({w:'copy' for w in res['copy']})
 roles.update({w:'cluster' for c in res['clusters'].values() for w in c})
 roles.update({w:'likely' for w in res['probable']})
 start={}
 for ms in buy.values():
  for m,t in ms.items():start[m]=min(t,start.get(m,t))
 tot=defaultdict(float);early=defaultdict(float);early_tok=defaultdict(lambda:defaultdict(float))
 for (w,m),u in usd.items():
  r=roles.get(w,'other');tot[r]+=u
  if buy[w][m]-start[m]<=60:early[r]+=u;early_tok[m][r]+=u
 dominated=sum(1 for v in early_tok.values() if sum(x for k,x in v.items() if k!='other')>.5*sum(v.values()))
 share=lambda d:{k:v/sum(d.values()) for k,v in d.items()}
 # Per token: who bought in the first minute, and which cluster bought most.
 cid={w:i for i,c in res['clusters'].items() for w in c}
 cid.update({w:v[1] for w,v in res['probable'].items()})
 per_cluster=defaultdict(lambda:defaultdict(float));wallets=defaultdict(set)
 for (w,m),u in usd.items():
  if buy[w][m]-start[m]<=60:
   wallets[m].add(w)
   if w in cid:per_cluster[m][cid[w]]+=u
 rows=[]
 for m,v in early_tok.items():
  t=sum(v.values())
  if t<=0:continue
  top=max(per_cluster[m].items(),key=lambda x:x[1],default=(None,0))
  rows.append((m,start[m],t,1-v.get('other',0)/t,(v.get('cluster',0)+v.get('likely',0))/t,v.get('bot',0)/t,v.get('copy',0)/t,top[0],top[1]/t,len(wallets[m])))
 return dict(volume=share(tot),early=share(early),tokens=len(early_tok),dominated=dominated),rows

def build(check=True):
 t0=time.time()
 buy,sell,sz,usd,degree,pairs=load()
 res=fit(buy,sell,sz,degree,pairs)
 report=dict(at=int(time.time()),source=int(SNAP.stat().st_mtime),wallets=len(buy),candidatePairs=len(pairs),
  bots=len(res['bots']),copy=len(res['copy']),edges=len(res['edges']),clusters=len(res['clusters']),
  core=sum(map(len,res['clusters'].values())),probable=len(res['probable']),fake=None,
  model=dict(delta=DELTA,qEntry=Q_ENTRY,qExit=Q_EXIT,sigmaSame=SIGMA_SAME,sigmaAny=SIGMA_ANY,prior=PRIOR))
 report['fake'],token_rows=fake_share(buy,usd,res)
 if check:report['validation']=validate(buy,sell,sz,degree,pairs,usd)
 report['seconds']=round(time.time()-t0)
 out=OUT.with_suffix('.next');out.unlink(missing_ok=True)
 d=sqlite3.connect(out)
 d.executescript("""pragma journal_mode=off;
 create table roles(w text primary key,role text,leader text,score real,shared int);
 create table members(id text,w text,kind text,score real,joint int,primary key(id,w));
 create table clusters(id text primary key,size int,probable int,tokens int,typical real,entry real);
 create table edges(a text,b text,llr real,co int,cx int,shared int);
 create table info(data text);
 create table tokens(m text primary key,start int,usd real,fake real,clusters real,bots real,copy real,top text,topshare real,buyers int);""")
 d.executemany('insert into roles values(?,?,?,?,?)',[(w,'bot',None,None,len(buy[w])) for w in res['bots']]+[(w,'copy',l,round(s,3),k) for w,(s,l,k) in res['copy'].items()])
 clusters=res['clusters'];prob=res['probable']
 d.executemany('insert into members values(?,?,?,?,?)',[(i,w,'core',1,None) for i,c in clusters.items() for w in c]+[(i,w,'probable',round(p,3),co) for w,(p,i,co,l) in prob.items()])
 extra=defaultdict(int)
 for p,i,co,l in prob.values():extra[i]+=1
 rows=[]
 for i,c in clusters.items():
  toks=set().union(*(buy[w].keys() for w in c))
  sizes=[sz[w] for w in c if sz.get(w)]
  rows.append((i,len(c),extra[i],len(toks),median(sizes) if sizes else None,None))
 d.executemany('insert into clusters values(?,?,?,?,?,?)',rows)
 d.executemany('insert into edges values(?,?,?,?,?,?)',[(a,b,round(l,2),co,cx,k) for (a,b),(l,co,cx,k) in res['edges'].items()])
 d.executescript('create index bymember on members(w);create index ea on edges(a);create index eb on edges(b);')
 d.executemany('insert into tokens values(?,?,?,?,?,?,?,?,?,?)',token_rows)
 d.execute('insert into info values(?)',(json.dumps(report),));d.commit();d.close()
 out.replace(OUT)
 print(json.dumps(report,indent=1),flush=True)
 return report

if __name__=='__main__':build()
