from contextlib import closing
import sqlite3
from collections import defaultdict,Counter
from decimal import Decimal
from statistics import median
import json
from research import CACHE
from functools import lru_cache
@lru_cache(maxsize=256)
def order(slot):
 path=CACHE/f'order_{slot}.json'
 return json.loads(path.read_text()) if path.exists() else {}


def episode(rows,ws):
 # rows ordered by slot; events with equal slots are not ordered across wallets.
 own=[r for r in rows if r[0] in ws]
 sales=[r for r in own if not r[3]]
 vol=sum(r[4] or 0 for r in rows)
 share=100*sum(r[4] or 0 for r in own)/vol if vol else None
 a=dict(leader=None,delay=None,hit=None,first=None,share=share,cycles=0,reason='Kein Verkauf',external=None)
 if not sales:return a
 first=sales[0];t=first[1];slot=first[2]
 a['first']=t
 leaders=set(r[0] for r in sales if r[2]==slot)
 if len(leaders)==1:a['leader']=next(iter(leaders))
 starts={}
 for w,tm,s,b,u,amt,h in own:
  if b:starts.setdefault(w,(s,h))
 a['tx']=first[6]
 indices=order(slot)
 if len(leaders)>1 and all(r[6] in indices for r in sales if r[2]==slot):
  if len({r[6] for r in sales if r[2]==slot})==len([r for r in sales if r[2]==slot]):a['leader']=first[0]
 if set(starts)!=ws or max(starts.values())[0]>slot:
  a['reason']='Verkauf vor letztem Einstieg';return a
 for w,(s,h) in starts.items():
  if s==slot:
   if h not in indices or first[6] not in indices or h==first[6]:
    a['reason']='Reihenfolge offen';return a
   if indices[h]>indices[first[6]]:
    a.update(reason='Verkauf vor Einstieg',gap=indices[h]-indices[first[6]],after=w,afterTx=h);return a
 # First external trade after entry, censor when remaining coverage is too short.
 ex=next((r for r in rows if r[0] not in ws and r[3] and max(starts.values())[0]<r[2]<slot),None)
 if ex and (t-ex[1]<=30 or rows[-1][1]-ex[1]>=30):
  a['external']=dict(w=ex[0],t=ex[1],usd=ex[4],dt=t-ex[1])
 sides={}
 for w,tm,s,b,u,amt,h in own:
  if (w,s) in sides and sides[w,s]!=b and h not in order(s):
   a['reason']='Reihenfolge offen';return a
  sides[w,s]=b
 balances=defaultdict(Decimal);held=set();zero=None;cycles=0
 for w,tm,s,b,u,amt,h in own:
  if amt is None:a['reason']='Menge fehlt';return a
  balances[w]+=Decimal(amt)*(1 if b else -1)
  if balances[w]<0:a['reason']='Mehr verkauft als gekauft';return a
  if balances[w]:held.add(w)
  else:
   held.discard(w);cycles+=1
  if not held and zero is None:zero=tm
 a['cycles']=cycles
 if zero is not None:
  a.update(delay=zero-t,hit=zero-t<=300,reason='Saldo null')
 elif rows[-1][1]-t>=300:
  a.update(hit=False,reason='Nach 5 min offen')
 else:a['reason']='Fenster zu kurz'

 return a

def analyze(db,d,id):
 if id.startswith('+'):
  a,b=id[1:].split(':')
  if not d.execute('select 1 from signals where w=? and p=?',(a,b)).fetchone():raise ValueError()
  ws={a,b}
 elif id.startswith('op-'):
  from cluster_view import OUT
  with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:ws={w for w, in c.execute("select w from members where id=? and kind='core'",('#'+id[3:],))}
 else:ws={w for w, in d.execute('select w from members where id=?',(id,))}
 if len(ws)<2:raise ValueError()
 common=d.execute('select m,name from pos join token using(m) where w in (select value from json_each(?)) group by m having count(*)=? order by max(first) desc',(json.dumps(sorted(ws)),len(ws))).fetchall()
 episodes=[];leaders=defaultdict(list)
 for m,name in common:
  rows=db.execute('select w,t,slot,b,u,amount,h from swaps where m=? order by slot,t,id',(m,)).fetchall()
  rows.sort(key=lambda r:(r[2],order(r[2]).get(r[6],-1) if r[0] in ws else -1))
  a=episode(rows,ws);a.update(m=m,name=name)
  episodes.append(a)
  if a['leader']:leaders[a['leader']].append(a)
 def summary(items):
  observed=[e for e in items if e['hit'] is not None]
  closed=[e['delay'] for e in items if e['delay'] is not None]
  return dict(n=len(items),valid=len(observed),hits=sum(e['hit'] for e in observed),closed=len(closed),median=median(closed) if closed else None)
 return dict(total=summary(episodes),leaders=[dict(w=w,**summary(v)) for w,v in sorted(leaders.items(),key=lambda x:-len(x[1]))],episodes=episodes)
