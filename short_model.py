"""Pump.fun multi-horizon classifier. Embeds weights for local Watch inference."""
import numpy as np
from pathlib import Path
import math,sqlite3,json,itertools
D=Path(__file__).parent
WINDOWS=[(2,3),(4,6),(7,10)]
# Live Pump.fun stream written by neural_live.py (same schema as the old training/stream.sqlite).
STREAM_DB=D/'neural_live.sqlite'
# Older recordings stay in the training set.
STREAMS=[p for p in (D/'training/stream.sqlite',STREAM_DB) if p.exists()]
def inputs(rows,t):
 rows=[r for r in rows if t-10<r[0]<=t]
 if len(rows)<3 or t-rows[-1][0]>2:return
 p=rows[-1][3];x=[t-rows[-1][0]]
 for lo,hi in [(0,2),(2,5),(5,10)]:
  chunk=[r for r in rows if lo<=t-r[0]<hi]
  for side in (1,0):
   a=[r for r in chunk if r[2]==side]
   x.extend([math.log1p(len(a)),math.log1p(len({r[1] for r in a})),math.log1p(sum(r[4] for r in a)),math.log1p(max((r[4] for r in a),default=0))])
  x.extend([math.log(chunk[0][3]/p) if chunk else 0,math.log(chunk[-1][3]/p) if chunk else 0])
 return x
def labels(rows,t,p):
 out=[]
 for lo,hi in WINDOWS:
  a=[r[3] for r in rows if t+lo<=r[0]<=t+hi]
  out.append(3 if not a else 0 if a[-1]>p*1.01 else 1 if a[-1]<p*.99 else 2)
 return out
def candle_targets(rows,t,p):
 out=[];last=p
 for offset in range(1,11):
  prices=[last]+[r[3] for r in rows if r[0]==t+offset]
  last=prices[-1]
  out.extend(math.log(v/p) for v in (max(prices),min(prices),last))
 return out

def examples(manifest=None,split_at=1797179014,with_path=False):
 seen=set()
 for path in STREAMS:
  part={} if manifest is not None else None
  for case in _examples(path,part,split_at,with_path):
   if (case[1],case[2]) in seen:continue
   seen.add((case[1],case[2]));yield case
  if manifest is not None:
   manifest.update(split=part['split'],stop=max(part['stop'],manifest.get('stop',0)),live=max(part['live'],manifest.get('live',0)))
def _examples(path,manifest,split_at,with_path):
 from mayhem import filtered
 db=sqlite3.connect(path,timeout=30)
 filtered(db)
 gaps=sorted(r[0] for r in db.execute('select t from gaps'))
 stop=db.execute('select max(seen)-30 from fills').fetchone()[0]
 split=split_at
 if manifest is not None:manifest.update(split=split,stop=stop,live=stop+30)
 starts=dict(db.execute('select m,t from launches'))
 sql='select m,t,w,b,sol/q,sol,seen from fills where q>0 order by m,slot,rowid'
 for m,g in itertools.groupby(db.execute(sql),lambda r:r[0]):
  rows=[r[1:] for r in g];start=starts[m]
  if len(rows)<3:continue
  moments=sorted({r[5]+i for r in rows for i in range(3) if r[5]+i-r[0]<=2})
  last=-1
  for t in moments:
   if t<start+10 or t>stop or t-last<3 or (start<split and t+30>=split):continue
   if any(t-14<=gap<=t+20 for gap in gaps):continue
   past=[r for r in rows if t-10<r[0]<=t and r[5]<=t]
   x=inputs(past,t)
   if x is None:continue
   last=t
   case=start>=split,m,t-start,x,labels(rows,t,past[-1][3])
   yield case+(candle_targets(rows,t,past[-1][3]),) if with_path else case
def softmax(z):
 z=z.reshape(-1,3,4);a=np.exp(z-z.max(2,keepdims=True));return a/a.sum(2,keepdims=True)
def train(split_at=1797179014,deploy=True):
 manifest={}
 test,m,age,x,y,paths=map(np.asarray,zip(*examples(manifest,split_at,True)))
 raw=x.copy()
 assert not set(m[test])&set(m[~test])
 mu=x[~test].mean(0);sd=x[~test].std(0).clip(.01)
 x=((x-mu)/sd).clip(-5,5)
 y=np.eye(4)[y]
 rng=np.random.default_rng(42)
 w=rng.normal(size=(31,24))*.15;b=np.zeros(24);v=rng.normal(size=(24,12))*.1;c=np.zeros(12)
 params=[w,b,v,c];mom=[0]*4;var=[0]*4;step=0
 for epoch in range(12):
  for ids in np.array_split(rng.permutation(np.flatnonzero(~test)),max(1,(~test).sum()//128)):
   step+=1;a=x[ids];h=np.tanh(a@w+b)
   e=(softmax(h@v+c)-y[ids]).reshape(-1,12)/len(ids)
   z=(e@v.T)*(1-h*h)
   for i,g in enumerate([a.T@z+.002*w,z.sum(0),h.T@e+.002*v,e.sum(0)]):
    mom[i]=.9*mom[i]+.1*g;var[i]=.999*var[i]+.001*g*g
    params[i]-=.003*mom[i]/(1-.9**step)/(np.sqrt(var[i]/(1-.999**step))+1e-8)
 scores=softmax(np.tanh(x[test]@w+b)@v+c)
 def loss(a):return ((a-y[test])**2).sum(2).mean(0).tolist()
 report=dict(**manifest,regularOnly=True,train=int(sum(~test)),test=int(sum(test)),tokens=len(set(m[test])),older=int(sum(age[test]>60)),loss=loss(scores),base=loss(y[~test].mean(0)))
 print(report,flush=True)
 net={k:a.round(8).tolist() for k,a in zip(['mu','sd','w','b','v','c'],[mu,sd,w,b,v,c])}
 net.update(report=report,windows=WINDOWS)
 add_head(net,raw[~test],paths[~test])
 if deploy:publish(net)
 return net,raw[test],y[test],paths[test]
def hidden(net,x):
 a=((x-net['mu'])/net['sd']).clip(-5,5)
 return np.tanh(a@net['w']+net['b'])
def add_head(net,x,paths):
 # Read out high/low/close for each second from the direction model's neurons.
 h=np.c_[hidden(net,x),np.ones(len(x))]
 target=paths.clip(-.7,.7)
 penalty=np.eye(h.shape[1])*10;penalty[-1,-1]=0
 head=np.linalg.solve(h.T@h+penalty,h.T@target)
 net['head']=head.round(8).tolist()
 net['headSamples']=len(x)
def metrics(net,x,y,paths):
 h=hidden(net,x)
 score=softmax(h@net['v']+net['c'])
 pred=np.c_[h,np.ones(len(x))]@net['head']
 return dict(brier=float(((score-y)**2).sum(2).mean()),closeMAE=float(np.abs(pred[:,2::3]-paths[:,2::3]).mean()),flatMAE=float(np.abs(paths[:,2::3]).mean()))

def publish(net):
 path=D/'watch.js'
 source=path.read_text().split('// GENERATED SHORT MODEL')[0]
 tmp=path.with_suffix('.tmp')
 tmp.write_text(source+'// GENERATED SHORT MODEL\n'+(D/'short_ui.js').read_text()+'\nconst shortWeights='+json.dumps(net,separators=(',',':'))+';\n')
 tmp.replace(path)
if __name__=='__main__':train()
