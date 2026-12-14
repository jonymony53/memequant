from alpha_market import context,FILE
import sqlite3,json
from research import CACHE
from collections import defaultdict

def overview(d,m,rows,name,src):
 cutoff=min(r[1] for r in rows);last=max(r[1] for r in rows)
 active={};sold=set();known={}
 for w,t,s,b,v,h in rows:
  if b:active.setdefault(w,t)
  else:sold.add(w)
 for w in set(r[0] for r in rows):
  past=d.execute('select m,first,exit from pos where w=? and first<? and m<>?',(w,cutoff,m)).fetchall()
  if not past:continue
  info=known[w]=dict(n=len(past))
  if w in sold or w not in active:continue
  age=last-active[w]
  info['age']=age
  info['samples']=[]
  for a,t,delay in past:
   if t+age+60>=cutoff or delay is not None and delay<=age:continue
   info['samples'].append((a,delay-age if delay!=None else None,t+age))
 # Sample each historical mint once, using the earliest eligible landmark.
 bymint={}
 for w in sorted(known):
  info=known[w]
  for a,delay,t in info.get('samples',[]):
   if a not in bymint or t<bymint[a][0]:bymint[a]=(t,delay,w)
 slots=bymint
 end={}
 if FILE.exists():
  idx=sqlite3.connect(FILE)
  try:end=dict(idx.execute('select m,t from ends'))
  finally:idx.close()
 for info in known.values():
  samples=info.pop('samples',None)
  if samples is None:continue
  info['rates']=[]
  for h in (30,60):
   observed=[v for a,v,t in samples if end.get(a,0)>=t+h]
   info['rates'].append([sum(v!=None and v<=h for v in observed),len(observed)])
 sales={}
 for h in (30,60):
  eligible=[delay for a,(t,delay,w) in slots.items() if end.get(a,0)>=t+h]
  sales[h]=[sum(v!=None and v<=h for v in eligible),len(eligible)]
 cap=CACHE/f'cap_{m}.json'
 circulating=json.loads(cap.read_text())['circulating'] if cap.exists() else None
 return dict(circulating=circulating,m=m,name=name,src=src,last=last,start=cutoff,known=known,sales=sales,market=context(rows,m,cutoff),
             ticks=[(w,t,s,b,v) for w,t,s,b,v,h in rows if v and v>0])
