"""PumpSwap only. Store self-contained 10 s contexts with observed 30 s outcomes."""
import json,sqlite3,math
from contextlib import closing
from pathlib import Path
from statistics import median
from bisect import bisect_right
FILE=Path(__file__).with_name('swap_windows.sqlite')

def state(rows,t):
    recent=[r for r in rows if t-10<r[1]<=t]
    volume=sum(r[4]*r[6] for r in recent)
    buy=sum(r[4]*r[6] for r in recent if r[3])
    return dict(count=len(recent),actors=len({r[0] for r in recent}),buy=buy, sell=volume-buy,
                flow=buy/volume if volume else None)

def vector(rows,t):
    s=state(rows,t)
    base=next((r for r in reversed(rows) if t-15<=r[1]<=t-10),None)
    if not base or s['count']<3 or s['flow'] is None or t-rows[-1][1]>5:return
    return [math.log(rows[-1][4]/base[4])/.05,s['flow']/.25,math.log(s['count']),
            math.log(s['actors']),math.log(s['buy']+s['sell'])/2]

def record(db,m,rows):
    db.execute('create table if not exists windows(m text,t integer,x text,y text,primary key(m,t))')
    if not rows:return
    times=[r[1] for r in rows]
    prev=db.execute('select max(t) from windows where m=?',(m,)).fetchone()[0] or 0
    for t in sorted(set(times)):
        if t<prev+5 or t+30>times[-1]:continue
        i=bisect_right(times,t)
        if times[bisect_right(times,t+30)-1]<=t+25:continue
        x=vector(rows[bisect_right(times,t-16):i],t)
        if not x:continue
        p=origin=rows[i-1][4]
        y=[]
        for j in range(1,7):
            end=bisect_right(times,t+j*5)
            prices=[p]+[r[4] for r in rows[i:end]]
            p=prices[-1]
            y.append([max(prices)/origin,min(prices)/origin,p/origin])
            i=end
        db.execute('insert or ignore into windows values(?,?,?,?)',(m,t,json.dumps(x),json.dumps(y)))
        prev=t

def project_swap(m,raw,now):
    rows=sorted((r for r in raw if r[1]<=now and r[4] and r[4]>0 and r[6] and r[6]>0),key=lambda r:r[1])
    if not rows:return dict(reason='PumpSwap · warte auf Trades')
    result=dict(swap=state(rows,now),t=now)
    with closing(sqlite3.connect(FILE,timeout=2)) as db,db:
        record(db,m,rows)
        x=vector(rows,now)
        from mayhem import allowed
        clean=allowed()
        best={}
        if x:
            for mint,v,y in db.execute('select m,x,y from windows where m<>? and t+30<?',(m,now-15)):
                if mint not in clean:continue
                d=math.dist(x,json.loads(v))
                if d<=3 and (mint not in best or d<best[mint][0]):best[mint]=(d,y)
    cases=[json.loads(y) for d,y in sorted(best.values())[:40]]
    n=len(cases)
    result.update(n=n)
    if not x or n<15:
        result['reason']='PumpSwap · '+(f'{n}/15 Vergleichstokens' if x else 'zu wenig aktuelle Trades')
        return result
    result.update(candles=[[median(c[i][j] for c in cases) for j in range(3)] for i in range(6)],
                  p=sum(c[-1][2]>1 for c in cases)/n,dump=sum(min(v[1] for v in c)<=.8 for c in cases)/n)
    return result

if __name__=='__main__':
    from research import CACHE
    with closing(sqlite3.connect(FILE)) as db,db:
        for f in CACHE.glob('monitor_*.json'):
            d=json.loads(f.read_text())
            if d.get('dex')!='pumpswap':continue
            fx=float(d['attr']['quote_token_price_usd'])
            rows=[(r[1],r[3],r[9],r[4],float(r[6])/fx,r[7],float(r[8])) for r in reversed(d['rows']) if r[6] and r[8]]
            record(db,f.stem[8:],sorted(rows,key=lambda r:r[1]))
        print(db.execute('select count(*),count(distinct m) from windows').fetchone())
