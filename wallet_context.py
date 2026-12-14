"""One first trade per earlier mint, same side, using only observations before the selected event."""
from statistics import median
from ca_scan import valid

def event_window(rows,w,buy):
 # (slot, time, price, wallet, buy, signature) sorted by slot
 target=next((r for r in rows if r[3]==w and r[4]==buy),None)
 if not target:return
 s,t,p,_,_,h=target
 if not p or p<=0:return
 out=dict(t=t,h=h)
 for offset in (-60,-30,30,60):
  candidates=[r for r in rows if (r[0]<s if offset<0 else r[0]>s)
              and t+offset-5<=r[1]<=t+offset and r[2] and r[2]>0]
  if not candidates or offset>0 and rows[-1][1]<t+offset:continue
  slot=candidates[-1][0]
  ref=median(r[2] for r in candidates if r[0]==slot)
  out[str(offset)]=100*((p/ref if offset<0 else ref/p)-1)
 return out

def history(db,d,q):
 w=q['w'];m=q['m'];buy=int(q['b']);cut=int(q['t'])
 if not valid(w) or not valid(m) or buy not in (0,1) or not 0<cut<2**32:raise ValueError()
 tokens=d.execute('select m from pos where w=? and first<? and m<>? order by first desc limit 101',(w,cut,m)).fetchall()
 found=[]
 for (mint,) in tokens[:100]:
  rows=db.execute('select slot,t,v,w,b,h from swaps where m=? and t<? order by slot,id',(mint,cut)).fetchall()
  event=event_window(rows,w,buy)
  if event:found.append(dict(m=mint,**event))
 stats=[]
 for k in ('-60','-30','30','60'):
  changes=[e[k] for e in found if k in e]
  stats.append(dict(offset=int(k),n=len(changes),up=sum(x>0 for x in changes),median=median(changes) if changes else None))
 return dict(stats=stats,events=found,limited=len(tokens)>100)
