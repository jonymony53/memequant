from bulk import connect,ROOT,request,ADDRESS,ts
from research import CACHE,save,parallel
from check_launch import creation
import subprocess
import os
RPCS=[u for u in (os.environ.get("SOLANA_RPC_URL"),"https://api.mainnet-beta.solana.com","https://solana-rpc.publicnode.com") if u]
def rpc(method,params):
 data=json.dumps(dict(jsonrpc="2.0",id=1,method=method,params=params))
 last="no RPC"
 for url in RPCS:
  r=subprocess.run(["curl","-fsS","--max-time","6","-H","Content-Type: application/json","--data-binary","@-",url],input=data,text=True,capture_output=True)
  if r.returncode:last=url+" "+r.stderr[:100];continue
  try:payload=json.loads(r.stdout)
  except ValueError:last=url+" bad response";continue
  if "error" in payload:last=url+" "+str(payload["error"])[:100];continue
  return payload["result"]
 raise RuntimeError(last)
import sqlite3,json,time,sys
def candidates():
 d=sqlite3.connect(ROOT/'analysis.sqlite')
 seen=[]
 for r in d.execute('select data from cards where whales=1 and kind=1'):
  seen.extend(json.loads(r[0])['ws'])
 for r in d.execute("select w from summary where substr(w,1,6) in ('C2N2Ac','8FGs5e','GMK2Ap','FZjkSe','3vKC1m','DWHVyE')"):seen.append(r[0])
 for r in d.execute("select w,p from peer where w<p and fast>=3 order by fast desc limit 25"):seen.extend(r)
 for r in d.execute('select data from cards where kind=2 order by fast desc limit 24'):
  seen.extend(json.loads(r[0])['ws'])
 return list(dict.fromkeys(seen))[:100]
def transfers(w):
 path=CACHE/f'incoming_{w}.json'
 if path.exists():return
 rows=request('wallets/'+w+'/transfers')
 inc=[]
 for r in rows:
  a=r['attributes']
  if a['direction']=='in' and a['to_address']==w and a['token_address']=='1'*32 and ADDRESS.fullmatch(a['from_address']) and float(a['amount'])>0:
   inc.append([a['from_address'],ts(a['block_timestamp']),float(a['amount']),a['tx_hash']])
 save(path,dict(count=len(rows),incoming=inc))
def launches():
 d=connect()
 mints=d.execute("""select distinct m from swaps join pools using(m) where t=start and b=1 and substr(w,1,6) in ('766TDM','Hek28M','C2N2Ac','3vKC1m','DWHVyE') order by case when substr(w,1,6) in ('766TDM','Hek28M') then 0 else 1 end limit 40""").fetchall()
 def one(pair):
  m=pair[0];d=connect()
  dest=CACHE/f'event_{m}.json'
  if dest.exists():return
  rows=d.execute("select distinct h from swaps join pools using(m) where m=? and t=start and b=1 order by slot,case when substr(w,1,6) in ('766TDM','Hek28M','C2N2Ac') then 0 else 1 end limit 3",(m,)).fetchall()
  for h, in rows:
   tx=rpc('getTransaction',[h,{'encoding':'json','maxSupportedTransactionVersion':1}])
   if tx and tx.get('meta') and tx['meta']['err'] is None:
    a=creation(tx['meta'].get('logMessages') or [],m)
    if a:
     a.update(mint=m,signature=h)
     save(dest,a);print(m[:6],a['creator'][:6],flush=True);break
   time.sleep(1)
 from concurrent.futures import ThreadPoolExecutor
 with ThreadPoolExecutor(3) as pool:
  for f in [pool.submit(one,r) for r in mints]:
   try:f.result()
   except RuntimeError as err:print(err,flush=True)
if __name__=='__main__':
 if 'launch' in sys.argv:launches()
 else:parallel(candidates(),transfers)
