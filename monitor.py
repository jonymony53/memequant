"""One subscription per mint, shared by local dashboard tabs."""
import base64,hashlib,json,time,ssl,threading,sqlite3
from pathlib import Path

from contextlib import closing
from check_launch import PROGRAM
from alpha_supply import encode as b58
from bulk import request,parse,IGNORED
from ca_scan import valid
from ranking import SNAP
from research import CACHE,save
from alpha_market import context
DISC=hashlib.sha256(b'event:TradeEvent').digest()[:8]
AMM='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
AMM_SIDE={hashlib.sha256(b'event:BuyEvent').digest()[:8]:1,hashlib.sha256(b'event:SellEvent').digest()[:8]:0}
def trades(value,slot,m,pool=None):
 if value.get('err') is not None:return
 stack=[]
 for line in value.get('logs') or []:
  parts=line.split()
  if len(parts)>=3 and parts[0]=='Program':
   if parts[2]=='invoke':stack.append(parts[1])
   if parts[2] in ('success','failed:') and stack:stack.pop()
  if not stack or stack[-1]!=(AMM if pool else PROGRAM) or not line.startswith('Program data: '):continue
  raw=base64.b64decode(line[14:])
  if pool:
   if len(raw)<184 or raw[:8] not in AMM_SIDE or b58(raw[120:152])!=pool:continue
   w=b58(raw[152:184])
   def amt(i):return int.from_bytes(raw[i:i+8],'little')
   if w not in IGNORED and amt(16) and amt(64):
    yield [w,amt(8),slot,AMM_SIDE[raw[:8]],amt(64)/amt(16)/1000,value['signature'],amt(16)/1e6]
   continue
  if len(raw)<113 or raw[:8]!=DISC or b58(raw[8:40])!=m:continue
  def u(i):return int.from_bytes(raw[i:i+8],'little')
  w=b58(raw[57:89])
  if w in IGNORED or not u(48) or not u(40):continue
  yield [w,u(89),slot,int(raw[56]),u(40)/u(48)/1000,value['signature'],u(48)/1e6]

def seed(m,on_pool=None):
 path=CACHE/f'monitor_{m}.json'
 if path.exists():
  data=json.loads(path.read_text())
  if time.time()-data['at']<5:
   if on_pool:on_pool(data['attr']['address'] if data.get('dex')=='pumpswap' else None)
   return data
 pools=request('tokens/'+m+'/pools')
 def score(p):
  a=p['attributes'];activity=a.get('transactions',{}).get('m5',{})
  return (p['relationships']['dex']['data']['id']=='pumpswap',sum(int(activity.get(k) or 0) for k in ('buys','sells')),float(a.get('reserve_in_usd') or 0))
 for pool in sorted(pools,key=score,reverse=True):
  rel=pool['relationships'];a=pool['attributes'];dex=rel['dex']['data']['id']
  if dex not in ('pump-fun','pumpswap') or rel['base_token']['data']['id']!='solana_'+m:continue
  if not valid(a['address']):continue
  if rel['quote_token']['data']['id']!='solana_So11111111111111111111111111111111111111112':continue
  if not a.get('quote_token_price_usd'):continue
  if on_pool:on_pool(a['address'] if dex=='pumpswap' else None)
  rows=list(parse(m,request('pools/'+a['address']+'/trades?trading_period=30d')))
  data=dict(rows=rows,attr=a,dex=dex,at=int(time.time()));save(path,data);return data
 return {}

class Watch:
 def __init__(self,m):
  self.m=m;self.lock=threading.Lock();self.touch=time.monotonic()
  self.base=[];self.stream=[];self.status='Verbinde';self.info='Lade Startdaten'
  self.name=m;self.fx=0;self.total=0;self.cap=False;self.known={};self.gap=False;self.at=0
  self.unsupported=False;self.seen=set()
  self.pool=None;self.loaded=False;self.venue='Pump.fun';self.lastRefresh=0
  self.start=None;self.balance={};self.next_check=0
  cached=CACHE/f'monitor_{m}.json'
  if cached.exists():
   try:
    data=json.loads(cached.read_text())
    if data.get('dex')=='pumpswap' and valid(data['attr']['address']):
     self.pool=data['attr']['address'];self.venue='PumpSwap'
   except (ValueError,KeyError,OSError):pass
 def switch(self,pool):
  with self.lock:
   if pool==self.pool:return
   self.pool=pool;self.venue='PumpSwap' if pool else 'Pump.fun'
   self.base=[];self.stream=[];self.seen.clear();self.status='Poolwechsel'
   self.fx=0;self.total=0;self.cap=False;self.known.clear()

 def holdings(self,ws):
  from alpha_supply import supply
  try:
   a=supply(self.m,ws,True)
   with self.lock:
    self.balance=dict(total=a.get('total'),asof=a.get('asof'),warning=a.get('warning'),balances={w:a.get('balances',{}).get(w) for w in ws})
  finally:
   self.next_check=time.monotonic()+30
 def active(self):return time.monotonic()-self.touch<12 and not self.unsupported
 def load(self):
  self.lastRefresh=time.monotonic()
  try:self._load()
  except Exception:self.info='Startdaten unvollständig'
  finally:self.loaded=True
 def _load(self):
  try:
   data=seed(self.m,self.switch);msg='Kein Pump.fun-Pool gefunden'
  except (Exception,SystemExit):
   p=CACHE/f'monitor_{self.m}.json'
   self.info='CoinGecko offline · nur Stream';return
  if data.get('unsupported'):
   self.unsupported=True;self.status='Pausiert';self.info='Nur SOL-Paare unterstützt';return
  if not data:self.info=msg;return
  a=data['attr']
  pool=a['address'] if data.get('dex')=='pumpswap' else None
  fx=float(a.get('quote_token_price_usd') or 0)
  price=float(a.get('base_token_price_usd') or 0)
  cap=float(a.get('market_cap_usd') or 0)
  with self.lock:
   if pool!=self.pool:return
   self.venue='PumpSwap' if pool else 'Pump.fun'
   from dashboard import ts
   self.start=ts(a['pool_created_at']) if a.get('pool_created_at') else None
   self.fx=fx;self.at=data['at'];self.name=a['name']
   self.total=(cap or float(a.get('fdv_usd') or 0))/price if price else 0
   self.cap=bool(cap)
   self.base=[[r[1],r[3],int(r[9]),int(r[4]),float(r[6])/fx,r[7],float(r[8])] for r in reversed(data['rows']) if fx and r[6] and r[8]]
   self.known.clear()
   if self.base and time.time()-max(x[1] for x in self.base)>90 and not self.stream:
    self.info='Letzte Trades · kein aktueller Umsatz'
    return
   self.info=('Archiv' if time.time()-self.at>60 else 'CoinGecko')+' · '+str(len(self.base))+' Swaps'
 def run(self):
  try:
   from websockets.sync.client import connect
  except ImportError:self.status='Python-Paket websockets fehlt';return
  retry=1
  while self.active():
   try:
    ctx=ssl.create_default_context()
    if Path('/etc/ssl/cert.pem').exists():ctx.load_verify_locations('/etc/ssl/cert.pem')
    pool=self.pool
    with connect('wss://api.mainnet-beta.solana.com',ssl=ctx,open_timeout=9,close_timeout=2,ping_interval=15,ping_timeout=12,max_size=2000000) as ws:
     ws.send(json.dumps(dict(jsonrpc='2.0',id=1,method='logsSubscribe',params=[{'mentions':[pool or self.m]},{'commitment':'confirmed'}])))
     reply=json.loads(ws.recv(timeout=10))
     if 'result' not in reply:raise RuntimeError('RPC')
     if pool!=self.pool:continue
     self.status='Verbunden';retry=1;connected=time.monotonic()
     while self.active() and pool==self.pool:
      if self.gap and time.monotonic()-connected>=10:self.gap=False
      try:packet=json.loads(ws.recv(timeout=2))
      except TimeoutError:continue
      r=packet['params']['result'];v=r['value'];h=v['signature']
      if h in self.seen:continue
      batch=list(trades(v,r['context']['slot'],self.m,pool))
      if batch:
       with self.lock:
        if pool!=self.pool:break
        self.stream=(self.stream+batch)[-1800:];self.seen={x[5] for x in self.stream}
   except Exception as e:
    self.status='Neuverbinden · '+type(e).__name__;self.gap=True
    time.sleep(retry);retry=min(20,retry*2)
 def report(self):
  with self.lock:
   if self.loaded and time.monotonic()-self.lastRefresh>60 and (not self.stream or time.time()-self.stream[-1][1]>25 or self.gap):
    self.loaded=False
    threading.Thread(target=self.load,daemon=True).start()
   rows=sorted([x for x in self.base if x[5] not in self.seen]+self.stream,key=lambda x:x[2])[-900:]
   if rows:
    cutoff=rows[0][1]
    with closing(sqlite3.connect(SNAP.as_uri()+'?mode=ro&immutable=1',uri=True)) as d:
     for w in set(x[0] for x in rows)-self.known.keys():
      self.known[w]=d.execute('select count(*) from pos where w=? and first<? and m<>?',(w,cutoff,self.m)).fetchone()[0]
   known={w:self.known[w] for w in {r[0] for r in rows} if self.known[w]}
   if known and time.monotonic()>=self.next_check and (self.base or len(rows)>=10):
    self.next_check=float('inf')
    selected=list(dict.fromkeys(r[0] for r in reversed(rows) if r[0] in known))[:300]
    threading.Thread(target=self.holdings,args=(selected,),daemon=True).start()
   market=context([r[:6] for r in rows[-300:]],self.m,rows[0][1]) if rows else None
   rows=[r+['Swap-User' if r[5] in self.seen else 'CoinGecko-Absender'] for r in rows]
   return dict(m=self.m,pool=self.pool,venue=self.venue,name=self.name,status=self.status,src=self.info,at=self.at,fx=self.fx,total=self.total,cap=self.cap,known=known,rows=rows,market=market,gap=self.gap,live=len(self.stream),balance=self.balance)
watches={};guard=threading.Lock()
def monitor(m):
 if not valid(m):raise ValueError()
 from mayhem import status
 mode=status(m,True)
 if mode!=0:return dict(error='Mayhem ausgeschlossen' if mode==1 else 'Modus ungeklärt · Analyse gesperrt')
 with guard:
  for key in list(watches):
   if time.monotonic()-watches[key].touch>12:del watches[key]
  if m not in watches:
   if len(watches)>=6:return {'error':'Zu viele Chartwechsel. Kurz warten.'}
   w=watches[m]=Watch(m)
   for fn in (w.run,w.load):threading.Thread(target=fn,daemon=True).start()
  w=watches[m];w.touch=time.monotonic()
 a=w.report()
 try:
  from forecast import live_scenario
  a['forecast']=live_scenario(a,w.start)
 except Exception as exc:
  print('Forecast',type(exc).__name__,flush=True)
  a['forecast']=dict(reason='Szenario nicht verfügbar')
 return a
