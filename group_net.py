"""Offline Pump.fun experiment. Train with python3 group_net.py."""
import json, math
from collections import Counter
from itertools import groupby
import numpy as np
from forecast import ROOT, MODEL, features
from bulk import connect

TASKS=['buy','sell','rise_with_buy','new_pair']
def volume(rows):
    return sum(r[3]*r[4] for r in rows)

def context(rows,t,graph):
    bought={w for _,w,b,*_ in rows if b}
    # Freeze the largest observed connected component at decision time.
    f=features(rows,rows[0][0],t,graph)
    if not f or not f[2]['clusters']:return
    groups=f[2]['clusters']
    g=set(groups[0])
    others=set(f[1])-g
    vals=[math.log1p(len(g)),math.log1p(len(others)),
          np.mean([math.log1p(len(graph[w])) for w in g])]
    for lo,hi in [(0,5),(5,10),(10,30)]:
        recent=[r for r in rows if lo<=t-r[0]<hi]
        for actors in (g,others,bought-g-others):
            for side in (True,False):
                a=[r for r in recent if r[1] in actors and r[2]==side]
                vals.extend([math.log1p(volume(a)),math.log1p(len({r[1] for r in a}))])
    return vals,g,bought

def targets(future,price,g,bought,graph):
    buys=[r for r in future if r[2] and r[1] in g]
    sold=any(not r[2] and r[1] in g for r in future)
    new={r[1] for r in future if r[2]}-bought
    pair=any(new.intersection(graph.get(w,())) for w in new)
    rise=max(r[3] for r in future)>=1.3*price and volume(buys)>=.25*volume(future)
    return [bool(buys),sold,rise,pair]

def dataset(model):
    graph=model['graph']
    db=connect()
    starts=dict(db.execute("select m,start from pools where state in ('seed','ok') and start>0"))
    from mayhem import allowed
    clean=allowed();starts={m:t for m,t in starts.items() if m in clean}
    sql='select m,t,w,b,v,amount from swaps where v>0 and amount is not null order by m,slot,id'
    for m,rs in groupby(db.execute(sql),lambda r:r[0]):
        start=starts.get(m,0)
        if start<model['cut']:continue
        rows=[(t,w,b,p,float(q)) for _,t,w,b,p,q in rs if start<=t<=start+340]
        if not rows or rows[0][0]>start+5:continue
        test=start>=model['test']
        for age in range(10,301,10):
            t=start+age
            if t+30>rows[-1][0] or (not test and t+30>=model['test']):break
            past=[r for r in rows if r[0]<=t]
            f=features(past,start,t,graph)
            if not f or not f[1]:continue
            future=[r for r in rows if t<r[0]<=t+30]
            if not future or future[-1][0]<=t+25:continue
            extra,g,bought=context(past,t,graph)
            x=f[0][:9]+f[0][18:]+f[0][9:18]+extra
            yield test,m,x,targets(future,past[-1][3],g,bought,graph)
            if test:break
    db.close()

def fit(x,y,weight,linear=False,seed=42):
    mu=x.mean(0);sd=x.std(0).clip(.01)
    x=((x-mu)/sd).clip(-5,5)
    rng=np.random.default_rng(seed)
    params=[rng.normal(size=(x.shape[1],24))/np.sqrt(x.shape[1]),np.zeros(24),
            rng.normal(size=(24,4))*.05,np.zeros(4)]
    if linear:params=[np.eye(x.shape[1]),np.zeros(x.shape[1]),np.zeros((x.shape[1],4)),np.zeros(4)]
    w,b,v,c=params
    moment=[np.zeros_like(p) for p in params]
    var=[np.zeros_like(p) for p in params]
    step=0
    for epoch in range(20):
        for ids in np.array_split(rng.permutation(len(x)),max(1,len(x)//128)):
            step+=1
            a=x[ids];h=a if linear else np.tanh(a@w+b)
            e=(1/(1+np.exp(-(h@v+c)))-y[ids])*weight[ids,None]/len(ids)
            z=(e@v.T)*(1-h*h)
            for i,grad in enumerate([a.T@z+.001*w,z.sum(0),h.T@e+.001*v,e.sum(0)]):
                if linear and i<2:continue
                moment[i]=.9*moment[i]+.1*grad
                var[i]=.999*var[i]+.001*grad**2
                params[i]-=.003*moment[i]/(1-.9**step)/(np.sqrt(var[i]/(1-.999**step))+1e-8)
    return dict(mu=mu,sd=sd,w=w,b=b,v=v,c=c,linear=linear)

def predict(x,net):
    a=((x-net['mu'])/net['sd']).clip(-5,5)
    return 1/(1+np.exp(-((a if net["linear"] else np.tanh(a@net['w']+net['b']))@net['v']+net['c'])))

if __name__=='__main__':
    model=json.loads(MODEL.read_text())
    data=list(dataset(model))
    test,m,x,y=map(np.asarray,zip(*data))
    assert not set(m[test])&set(m[~test])
    counts=Counter(m[~test])
    weight=np.array([1/counts[k] for k in m[~test]])
    weight/=weight.mean()
    print(len(counts),sum(~test),sum(test),y[test].sum(0),flush=True)
    scores={}
    for name,n in [('market',9),('patterns',23),('linear',x.shape[1]),('groups',x.shape[1])]:
        net=fit(x[~test,:n],y[~test],weight,name=="linear")
        error=(predict(x[test,:n],net)-y[test])**2
        scores[name]=error
        print(name,error.mean(0),flush=True)
        if name=='groups':np.savez(ROOT/'group_net.npz',**net,cut=model['cut'],test=model['test'],tasks=TASKS)
    diff=scores['groups']-scores['linear']
    rng=np.random.default_rng(22)
    print('paired 95%',np.quantile([diff[rng.integers(len(diff),size=len(diff))].mean(0) for _ in range(1000)],[.025,.975],axis=0))
