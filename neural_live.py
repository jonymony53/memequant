import base64,json,sqlite3,ssl,time,threading,subprocess,traceback
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from websockets.sync.client import connect
import mayhem
from check_launch import PROGRAM,EVENT,address
from monitor import DISC
from copies import features,context,signals,index,predict,MODEL,ROOT,np,outcomes
from datetime import datetime
import os
PORT=int(os.getenv('MQ_PORT','8798'))
FILE=ROOT/('neural_live.sqlite' if PORT==8798 else 'training/stream.sqlite')
state=dict(feed='Start',last=0,fx=0,fxAt=0,gaps=0,engine='Lade Gewichte',packets=0)
def database():
 d=sqlite3.connect(FILE,timeout=10)
 d.execute('pragma synchronous=normal')
 return d
def init():
 d=database()
 d.executescript('''pragma journal_mode=wal;
 create table if not exists launches(m primary key,t,n,s,creator,uri,seen);
 create table if not exists fills(id primary key,m,t,w,b,sol,q,slot,seen);
 create index if not exists ft on fills(m,t);
 create table if not exists regular_predictions(m primary key,t,p,score,base,peers,linked,result);
 create table if not exists gaps(t);
 create table if not exists regular_inputs(m primary key,x,version);''')
 d.close()
def decode(v):
 if v.get('err'):return
 stack=[]
 for i,line in enumerate(v.get('logs') or []):
  parts=line.split()
  if len(parts)>=3 and parts[0]=='Program':
   if parts[2]=='invoke':stack.append(parts[1])
   if parts[2] in ('success','failed:') and stack:stack.pop()
  if not stack or stack[-1]!=PROGRAM or not line.startswith('Program data: '):continue
  r=base64.b64decode(line[14:])
  def u(i):return int.from_bytes(r[i:i+8],'little')
  if r.startswith(EVENT):
   j=8;fields=[]
   for _ in range(3):
    size=int.from_bytes(r[j:j+4],'little');j+=4
    fields.append(r[j:j+size].decode(errors='replace'));j+=size
   if len(r)<j+136:continue
   mode=mayhem.flag(r,j+200)
   if mode==1:
    yield 'excluded',(address(r[j:j+32]),)
   if mode!=0:continue
   yield 'launch',(address(r[j:j+32]),u(j+128),fields[0],fields[1],address(r[j+96:j+128]),fields[2])
  elif r.startswith(DISC) and len(r)>=113 and u(40) and u(48):
   yield 'trade',(v['signature']+':'+str(i),address(r[8:40]),u(89),address(r[57:89]),int(r[56]),u(40)/1e9,u(48)/1e6)
def stream():
 modes=mayhem.db()
 d=database();ctx=ssl.create_default_context(cafile='/etc/ssl/cert.pem')
 while True:
  try:
   with connect('wss://api.mainnet-beta.solana.com',ssl=ctx,open_timeout=12,close_timeout=2,max_size=2000000,ping_interval=15) as ws:
    ws.send(json.dumps(dict(jsonrpc='2.0',id=1,method='logsSubscribe',params=[{'mentions':[PROGRAM]},{'commitment':'confirmed'}])))
    if 'result' not in json.loads(ws.recv(timeout=15)):raise RuntimeError('RPC')
    state['feed']='Verbunden'
    while True:
     x=json.loads(ws.recv(timeout=20))['params']['result'];now=int(time.time())
     state.update(last=now,packets=state['packets']+1)
     with d:
      for kind,row in decode(x['value']):
       if kind=='excluded':
        with modes:mayhem.store(modes,row[0],1,'CreateEvent')
        continue
       if kind=='launch':
        with modes:mayhem.store(modes,row[0],0,'CreateEvent')
        d.execute('insert or ignore into launches values(?,?,?,?,?,?,?)',(*row,now))
       else:d.execute('insert or ignore into fills select ?,?,?,?,?,?,?,?,? where exists(select 1 from launches where m=?)',(*row,x['context']['slot'],now,row[1]))
  except Exception as e:
   state.update(feed='Neuverbinden · '+type(e).__name__,gaps=state['gaps']+1)
   with d:d.execute('insert into gaps values(?)',(int(time.time()),))
   time.sleep(4)
def rate():
 while True:
  try:
   a=json.loads(subprocess.check_output(['curl','-fs','--max-time','10','https://api.exchange.coinbase.com/products/SOL-USD/ticker']))
   state.update(fx=float(a['price']),fxAt=int(datetime.fromisoformat(a['time'].replace('Z','+00:00')).timestamp()))
  except Exception:pass
  time.sleep(60)
def analyze():
 d=database();graph=json.loads(MODEL.read_text())['graph']
 nets=[[dict(np.load(ROOT/f'study_{kind}_{i}.npz')) for i in range(42,47)] for kind in ('copies','base')]
 original=graph;version=0;state['engine']='Bereit'
 while True:
  try:
   active=ROOT/'training/regular_current.json'
   if active.exists():
    info=json.loads(active.read_text())
    if info['version']!=version:
     graph=json.loads((ROOT/'training'/info['graph']).read_text())
     version=info['version']
   now=int(time.time());fx=state['fx']
   for m,t,p in d.execute('select m,t,p from regular_predictions where result is null and t<=?',(now-36,)).fetchall():
    future=d.execute('select t,w,b,sol/q,q from fills where m=? and t>? and t<=? and seen<=? order by slot,rowid',(m,t,t+30,t+36)).fetchall()
    gap=d.execute('select 1 from gaps where t between ? and ?',(t,t+36)).fetchone()
    result=outcomes(p,future) if not gap and future and future[-1][0]>t+25 else []
    with d:d.execute('update regular_predictions set result=? where m=?',(json.dumps(result),m))
   if state['feed']!='Verbunden' or now-state['last']>5 or not fx or abs(now-state['fxAt'])>180:
    state['engine']='Warte auf aktuellen Stream oder SOL-Kurs';time.sleep(1);continue
   state['engine']='Auswertung aktiv'
   launches=d.execute('select t,m,n,s,null from launches where t between ? and ?',(now-610,now)).fetchall()
   clean=mayhem.allowed();launches=[r for r in launches if r[1] in clean]
   done={m for m, in d.execute('select m from regular_predictions where t>?',(now-610,))}
   edges=index(launches);history={}
   for t,m,*_ in launches:
    history[m]=d.execute('select t,w,b,sol/q*?,q from fills where m=? and t between ? and ? and seen<=? order by slot,rowid',(fx,m,t,now,now)).fetchall()
   for start,m,*_ in launches:
    if m in done or not 10<=now-start<=300 or (now-start)%10>1:continue
    if d.execute('select 1 from gaps where t between ? and ?',(start,now)).fetchone():continue
    past=history[m]
    if not past or past[0][0]>start+5:continue
    f=features(past,start,now,graph)
    if not f:continue
    extra=context(past,now,graph)[0] if f[1] else [0]*39
    x=np.array(f[0]+extra+signals(edges,m,start,now,past,history))
    scores=[json.dumps(np.mean([predict(z,n) for n in group],axis=0).tolist()) for z,group in zip((x,x[:-8]),nets)]
    with d:
     if d.execute('insert or ignore into regular_predictions values(?,?,?,?,?,?,?,null)',(m,now,past[-1][3]/fx,*scores,len([r for r in edges[m] if r[0]<now and abs(r[0]-start)<=300]),len(f[1]))).rowcount:
      d.execute('insert into regular_inputs values(?,?,?)',(m,json.dumps(x.tolist()),version))
  except Exception:traceback.print_exc();state['engine']='Analysefehler'
  time.sleep(.8)
def snapshot():
 d=mayhem.filtered(database())
 try:
  rows=d.execute('select l.m,l.t,l.n,l.s,p.t,p.score,p.base,p.peers,p.linked,p.result,(select count(*) from fills where m=l.m) from launches l left join regular_predictions p using(m) order by l.t desc limit 120').fetchall()
  counts=[d.execute('select count(*) from '+k).fetchone()[0] for k in ('launches','fills','regular_predictions')]
  results=[(json.loads(a),json.loads(b),json.loads(c)) for a,b,c in d.execute("select score,base,result from regular_predictions where result is not null and result!='[]'")]
  errors=[np.mean([(np.array(y)-r[j])**2 for r in results for y in [r[2]]],axis=0).tolist() for j in (0,1)] if results else []
  status=ROOT/'training/regular_status.json'
  night=ROOT/'training/night.json'
  return dict(state,overnight=json.loads(night.read_text()) if night.exists() else None,regularOnly=True,training=json.loads(status.read_text()) if status.exists() else None,now=int(time.time()),rows=rows,counts=counts,errors=errors,valid=len(results),missing=d.execute("select count(*) from regular_predictions where result='[]'").fetchone()[0])
 finally:d.close()
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.headers.get('Host') not in (f'127.0.0.1:{PORT}',f'localhost:{PORT}'):return self.send_error(403)
  if self.path=='/data':data=json.dumps(snapshot()).encode();mime='application/json'
  elif self.path=='/':data=(ROOT/'neural.html').read_bytes();mime='text/html'
  else:return self.send_error(404)
  self.send_response(200);self.send_header('Content-Type',mime+'; charset=utf-8');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
 def log_message(self,*a):pass
if __name__=='__main__':
 try:server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
 except OSError:
  time.sleep(120);raise SystemExit()
 init()
 if PORT==8800 and not os.getenv('MQ_NIGHT'):
  def retrain():
   import subprocess,sys
   while True:
    with (ROOT/'training/short.log').open('ab') as out:
     subprocess.run([sys.executable,'-u',str(ROOT/'watch_training.py')],stdout=out,stderr=out)
    time.sleep(300)
  threading.Thread(target=retrain,daemon=True).start()
 for fn in (stream,rate,analyze):threading.Thread(target=fn,daemon=True).start()
 server.serve_forever()
