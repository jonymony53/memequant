"""Address-invariant launch cohort. Positions are swap proxies only."""
import math
from collections import Counter

def cohort(rows,start,t):
    early={w for ts,w,b,p,q in rows if b and ts<start+3}
    net=Counter()
    gross=Counter()
    sizes=Counter()
    waves=Counter()
    outsiders=set()
    fresh=set()
    first=None
    rebuy=False
    ext_buy=ext_sell=internal=sold=0
    invalid=False
    for ts,w,b,p,q in rows:
        if w in early:
            net[w]+=q if b else -q
            if b:
                gross[w]+=q
                if first is not None:rebuy=True
                if ts<start+3:sizes[round(math.log(max(p*q,1e-8)),1)]+=1
            elif first is None:first=ts
            if net[w]<-1e-5:invalid=True
            if ts>t-10:
                internal+=p*q
                if not b:sold+=q
        else:
            if b and w not in outsiders:
                outsiders.add(w)
                waves[ts]+=1
                if ts>t-10:fresh.add(w)
            if ts>t-10:
                if b:ext_buy+=p*q
                else:ext_sell+=p*q
    total=sum(gross.values())
    live=sum(max(0,v) for v in net.values())
    eligible=len(early)>=2 and not invalid and live>total*.01
    info=dict(count=len(early),valid=eligible,retained=live/total if total and not invalid else None,
              first=t-first if first is not None else None,rebuy=rebuy,new=len(fresh))
    x=[math.log1p(len(early)),max(sizes.values(),default=0)/max(1,sum(sizes.values())),
       max(gross.values(),default=0)/max(1,total),min(1,total/1e9),
       info['retained'] if info['retained'] is not None else -1,
       int(eligible),int(first is not None and not rebuy),max(0,10-(t-first))/10 if first is not None else 0,
       min(1,sold/max(1,total)),internal/max(.001,internal+ext_buy+ext_sell),
       (ext_buy-ext_sell)/max(.001,ext_buy+ext_sell),math.log1p(len(fresh)),
       sum(n>=3 for n in waves.values()),rows[-1][3]/max(r[3] for r in rows)]
    return x,info,net

def outcomes(net,rows,t):
    # First simultaneous liquidation of >=99% of each open position.
    pos=net.copy()
    initial=sum(pos.values())
    exit_at=None
    minimum=initial
    for ts,w,b,p,q in rows:
        if not t<ts<=t+30 or w not in pos:continue
        pos[w]+=q if b else -q
        if pos[w]<-1e-5:return None
        minimum=min(minimum,sum(pos.values()))
        if exit_at is None and all(v<=.01*net[k] for k,v in pos.items()):
            exit_at=ts-t
    return [exit_at,minimum>=.8*initial]
