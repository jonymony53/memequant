"""Read-only CA analysis. Select co-buyers from trades before the target snapshot."""
from collections import defaultdict, Counter
from itertools import combinations
from functools import lru_cache
import json,time,threading
CACHE_CA={}
LOCK_CA=threading.Lock()
from bulk import request,parse,ADDRESS,ROOT

def valid(m):
 alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
 if not ADDRESS.fullmatch(m):return False
 n=0
 for c in m:n=n*58+alphabet.index(c)
 return (n.bit_length()+7)//8+len(m)-len(m.lstrip('1'))==32

def source(db,m,online):
 if not online:
  rows=db.execute('select w,t,slot,b,v,h from swaps where m=? order by slot',(m,)).fetchall()
  if rows:
   name=db.execute('select name from pools where m=?',(m,)).fetchone()
   return rows,name[0] if name else m,'Archiv'
  path=ROOT/'research_data'/('next_'+m+'.json')
  if path.exists():
   a=json.loads(path.read_text())
   if a['m']==m:return [(r[1],r[3],int(r[9]),r[4],float(r[6]) if r[6] else None,r[7]) for r in a['rows']],a.get('name',m),'CoinGecko · gespeicherter Ausschnitt' if a.get('source')=='CoinGecko' else 'Teststichprobe'
  return [],'','Kein lokaler Trade. Lade die Pump.fun-Swaps über CoinGecko.'
 for p in request('tokens/'+m+'/pools'):
  rel=p['relationships']
  if rel['dex']['data']['id']!='pump-fun' or rel['base_token']['data']['id']!='solana_'+m:continue
  pool=p['attributes']['address']
  if not valid(pool):continue
  attr=p['attributes']
  if attr.get('market_cap_usd') and float(attr.get('base_token_price_usd') or 0)>0:
   from research import save,CACHE
   save(CACHE/f'cap_{m}.json',dict(circulating=float(attr['market_cap_usd'])/float(attr['base_token_price_usd']),at=int(time.time())))
  raw=request('pools/'+pool+'/trades?trading_period=30d')
  rows=[(r[1],r[3],int(r[9]),r[4],float(r[6]) if r[6] else None,r[7]) for r in parse(m,raw)]
  return rows,p['attributes']['name'],'CoinGecko · Pump.fun' if rows else 'Keine Pump.fun-Swaps im abrufbaren Fenster.'
 return [],'','Kein Pump.fun-Pool in der CoinGecko-Antwort.'

def episode(rows,ws):
 buys={};sales={}
 for w,t,s,b,v,h in rows:
  if w in ws:(buys if b else sales).setdefault(w,(s,t,h,v))
 if len(buys)!=len(ws):return dict(reason='Kauf fehlt')
 if not sales:return dict(reason='Kein Verkauf')
 s,t,h,v=min(sales.values())
 leaders=[w for w in sales if sales[w][0]==s]
 if max(a[0] for a in buys.values())>=s:return dict(reason='Einstieg und Verkauf überlappen')
 if len(leaders)!=1:return dict(reason='Mehrere Erstverkäufer im selben Slot')
 complete=rows[-1][1]>=t+300
 follow=None;delay=None
 if len(sales)==len(ws):
  delay=max(a[1] for a in sales.values())-t
  follow=delay<=300
 elif complete:follow=False
 prices=[(slot,tm,p) for _,tm,slot,_,p,_ in rows if slot>s and t<=tm<=t+300 and p and p>0]
 end=peak=hit=None
 if v and v>0 and prices and len({p for w,_,slot,b,p,_ in rows if w==leaders[0] and slot==s and not b})==1:
  peak=round(100*(max(p for _,_,p in prices)/v-1),8)
  if peak>=20:hit=True
  elif complete:hit=False
  last=prices[-1]
  if complete and last[1]>=t+270:
   ps={p for slot,_,p in prices if slot==last[0]}
   if len(ps)==1:end=100*(last[2]/v-1)
 return dict(w=leaders[0],t=t,h=h,follow=follow,delay=delay,peak=peak,hit=hit,end=end,complete=complete)

def scan(db,d,m,online=False,focus="",quick=False,fresh=False):
 from mayhem import status
 if not valid(m) or status(m,True)!=0:raise ValueError('Mayhem oder Modus ungeklärt')
 if not valid(m):return dict(error='Ungültige Solana-Adresse. Bitte die vollständige Mint-Adresse einfügen.')
 try:
  if online:
   with LOCK_CA:
    if m not in CACHE_CA or time.monotonic()-CACHE_CA[m][0]>(5 if fresh else 60):
     result=source(db,m,True)
     if len(CACHE_CA)>=24:CACHE_CA.pop(next(iter(CACHE_CA)))
     CACHE_CA[m]=(time.monotonic(),result)
    rows,name,src=CACHE_CA[m][1]
  else:rows,name,src=source(db,m,False)
 except (RuntimeError,SystemExit,OSError,ValueError,KeyError,TypeError) as err:
  print("CA fetch",type(err).__name__,str(err)[:100] if isinstance(err,(OSError,RuntimeError,SystemExit)) else "",flush=True)
  msg=str(err)
  if '127.0.0.1' in msg and 'connect' in msg.lower():
   return dict(error='Lokaler Proxy nicht erreichbar. Starte MemeQuant.command im Finder und öffne die CA erneut.')
  if '429' in msg:return dict(error='CoinGecko-Anfragelimit erreicht. Bitte später erneut versuchen.')
  if '401' in msg or '403' in msg or isinstance(err,SystemExit):return dict(error='CoinGecko-Zugang abgelehnt. API-Key und Tarif prüfen.')
  return dict(error='CoinGecko-Abruf fehlgeschlagen. Details im lokalen Serverprotokoll.')
 if not rows:return dict(error=src,missing=not online)
 rows.sort(key=lambda r:r[2])
 if quick:
  from alpha import overview
  return overview(d,m,rows,name,src)
 cutoff=min(r[1] for r in rows)
 buyers={r[0] for r in rows if r[3]}
 hist={w:{a for a, in d.execute('select m from pos where w=? and first<? and m<>?',(w,cutoff,m))} for w in buyers}
 hist={w:p for w,p in hist.items() if len(p)>=3}
 labels=dict(db.execute('select * from labels'))
 groups={}
 for a,b in combinations(sorted(hist),2):
  shared=hist[a]&hist[b]
  if len(shared)>=3:groups[(a,b)]=shared
 # Derive recurring subsets from historical co-buyers, independent of future cards.
 recurring=Counter()
 by_mint=defaultdict(list)
 for w in sorted(hist):
  for a in hist[w]:by_mint[a].append(w)
 for members in by_mint.values():
  if len(members)>2:recurring[tuple(members)]+=1
 for key in labels:
  ws=tuple(sorted(key.split(':')))
  if len(ws)>2 and set(ws)<=hist.keys():recurring[ws]+=3
 for ws,n in recurring.items():
  if n>=3:
   shared=set.intersection(*(hist[w] for w in ws))
   if len(shared)>=3:groups[ws]=shared
 def rank(ws):
  n=len(groups[ws])
  return (':'.join(ws) in labels,any(w in labels for w in ws),n**1.5*(len(ws)-1)**.5/min(len(hist[w]) for w in ws),ws)
 available=sorted(set().union(*groups),key=lambda w:(w not in labels,w))
 chosen=[]
 for ws in sorted(groups,key=rank,reverse=True):
  if focus and focus not in ws:continue
  if ':'.join(ws) not in labels and any(len(set(ws)&set(old))>=.8*max(len(ws),len(old)) for old in chosen):continue
  chosen.append(ws)
  if len(chosen)>=12:break
 @lru_cache(None)
 def old(a):
  return db.execute('select w,t,slot,b,v,h from swaps where m=? and t<? order by slot',(a,cutoff)).fetchall()
 out=[]
 for ws in chosen:
  events=[];excluded=Counter()
  for a in sorted(groups[ws]):
   ev=episode(old(a),set(ws))
   if 'reason' in ev:excluded[ev['reason']]+=1
   else:events.append(dict(m=a,**ev))
  out.append(dict(ws=ws,shared=len(groups[ws]),excluded=excluded,events=sorted(events,key=lambda e:-e['t']),now=episode(rows,set(ws))))
 return dict(m=m,name=name,src=src,start=cutoff,last=max(r[1] for r in rows),buyers=len(buyers),n=len(rows),groups=out,total=len(groups),available=available)
