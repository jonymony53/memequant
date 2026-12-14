"""Historical similarity study. Current metadata is a retrospective proxy."""
from collections import defaultdict,Counter
from difflib import SequenceMatcher
from itertools import groupby
import json,unicodedata,math
from copy_collect import db,connect,ROOT
from group_net import fit,predict,np,features,MODEL,context

def norm(s):
 return ''.join(c for c in unicodedata.normalize('NFKC',s or '').casefold() if c.isalnum())
def similar(a,b):
 if not a or not b:return False
 if a==b:return True
 if min(len(a),len(b))<5 or min(len(a),len(b))<.72*max(len(a),len(b)):return False
 return SequenceMatcher(None,a,b,autojunk=False).ratio()>=.84

def index(items):
 byfield=defaultdict(set);edges=defaultdict(list);recent=[];meta={}
 for t,m,n,s,h in sorted(items):
  a=(norm(n),norm(s),int(h,16) if h else None)
  recent=[k for k in recent if t-meta[k][0]<=300]
  candidates=set(recent)
  for i,v in enumerate(a):
   if v:candidates.update(byfield[i,v])
  for k in sorted(candidates):
   u,b=meta[k]
   exact=sum(bool(x and x==y) for x,y in zip(a,b))
   image=bool(a[2] and b[2] and (a[2]^b[2]).bit_count()<=6)
   if exact>=2 or (t-u<=300 and (image or similar(a[0],b[0]) or similar(a[1],b[1]))):
    edges[m].append((u,k,exact>=2,image))
    edges[k].append((t,m,exact>=2,image))
  for i,v in enumerate(a):
   if v:byfield[i,v].add(m)
  recent.append(m);meta[m]=(t,a)
 return edges

def signals(edges,m,start,t,past,history):
 peers=[r for r in edges[m] if r[0]<t]
 near=[r for r in peers if abs(start-r[0])<=300]
 buyers={r[1] for r in past if r[2]}
 overlap=[];flow=[];moves=[]
 for u,k,_,_ in near:
  rows=[r for r in history.get(k,()) if t-30<r[0]<=t]
  if len(rows)<2:continue
  other={r[1] for r in rows if r[2]}
  overlap.append(len(other&buyers)/max(1,len(other|buyers)))
  flow.append(sum((1 if r[2] else -1)*r[3]*r[4] for r in rows))
  moves.append(math.log(rows[-1][3]/rows[0][3]))
 return [math.log1p(sum(r[2] for r in peers)),math.log1p(len(near)),sum(r[0]>start for r in near),
         sum(r[3] for r in near),len(overlap),max(overlap,default=0),math.asinh(sum(flow)),sum(moves)/max(1,len(moves))]

def outcomes(p,future):
 ratios=[r[3]/p for r in future]
 return [ratios[-1]>=1.3, min(ratios)<=.5,
         any(v<=.85 and max(ratios[i:])>=1.3 for i,v in enumerate(ratios)),max(ratios)>=1.3]

def comovement(edges,history,starts):
 # One synchronized interval per pair, only for retrospective analysis.
 points=[]
 for m,peers in edges.items():
  for u,k,_,_ in peers:
   if m>=k or abs(u-starts[m])>300:continue
   t=max(u,starts[m])
   def move(key):
    rows=[r for r in history.get(key,[]) if t<=r[0]<=t+30]
    if len(rows)<2 or rows[0][0]>t+5 or rows[-1][0]<t+25:return
    return math.log(rows[-1][3]/rows[0][3])
   a,b=move(m),move(k)
   if a is not None and b is not None:points.append((a,b) if starts[m]<=u else (b,a))
 if len(points)>2:print('paired returns',len(points),np.corrcoef(np.array(points).T)[0,1])

def run(export=None):
 model=json.loads(MODEL.read_text())
 d=connect()
 from image_index import hashes,items as metadata
 images=dict(hashes().execute("select * from images"))
 meta={m:(n,s,h or images.get(url)) for m,(n,s,url,h) in metadata().items()}
 starts={m:t for m,t in d.execute("select m,start from pools where start>0 and state in ('seed','ok')")}
 items=[(t,m,*meta[m]) for m,t in starts.items() if m in meta]
 from mayhem import allowed
 clean=allowed();starts={m:t for m,t in starts.items() if m in clean};items=[r for r in items if r[1] in clean]
 edges=index(items)
 pairs=[r for m,rs in edges.items() for r in rs if m<r[1]]
 print('tokens,images,pairs,2of3,visual',len(items),sum(bool(r[-1]) for r in items),len(pairs),sum(r[2] for r in pairs),sum(r[3] for r in pairs),flush=True)
 history={}
 for m,rs in groupby(d.execute('select m,t,w,b,v,amount from swaps where v>0 and amount is not null order by m,slot,id'),lambda r:r[0]):
  if m not in starts or m not in meta:continue
  history[m]=[(t,w,b,p,float(q)) for _,t,w,b,p,q in rs if starts[m]<=t<=starts[m]+600]
 comovement(edges,history,starts)
 data=[]
 for m,rows in history.items():
  start=starts[m]
  if start<model['cut'] or not rows or rows[0][0]>start+5:continue
  test=start>=model['test']
  for age in range(10,301,10):
   t=start+age
   if t+30>rows[-1][0] or (not test and t+30>=model['test']):break
   past=[r for r in rows if r[0]<=t]
   f=features(past,start,t,model['graph'])
   if not f:continue
   future=[r for r in rows if t<r[0]<=t+30]
   if not future or future[-1][0]<=t+25:continue
   extra=context(past,t,model['graph'])[0] if f[1] else [0]*39
   data.append((test,m,f[0]+extra+signals(edges,m,start,t,past,history),outcomes(past[-1][3],future)))
   if test:break
 test,m,x,y=map(np.asarray,zip(*data))
 if export:
  np.savez_compressed(export,m=m[~test],x=x[~test],y=y[~test]);return
 counts=Counter(m[~test])
 wt=np.array([1/counts[k] for k in m[~test]])
 print('train,test,hits',len(counts),sum(test),y[test].sum(0))
 for mask in [test & (x[:,-7]>0),test & (x[:,-7]==0),test & (x[:,-4]>0)]:
  print('subset',sum(mask),y[mask].sum(0))
 for name,z in [('base',x[:,:-8]),('copies',x)]:
  predictions=[]
  for seed in range(42,47):
   net=fit(z[~test],y[~test],wt/wt.mean(),seed=seed)
   predictions.append(predict(z[test],net))
   np.savez(ROOT/f'study_{name}_{seed}.npz',**net)
  pred=np.mean(predictions,axis=0)
  top=np.argsort(-pred[:,0])[:max(1,sum(test)//10)]
  print(name,'brier',((pred-y[test])**2).mean(0),'top',len(top),y[test][top].sum(0))
  if name=='base':baseline=pred
  else:
   diff=(pred[:,0]-y[test,0])**2-(baseline[:,0]-y[test,0])**2
   print('delta CI',np.quantile(np.random.default_rng(5).choice(diff,(2000,len(diff))).mean(1),[.025,.975]))
if __name__=='__main__':run()
