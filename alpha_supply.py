"""Read associated token accounts and mint supply in the same Solana RPC batch."""
from hashlib import sha256
from functools import lru_cache
import time,threading,json
from evidence import rpc,CACHE,save
from ca_scan import valid
ABC='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
def decode(s):
 n=0
 for c in s:n=n*58+ABC.index(c)
 return n.to_bytes(32,'big')
def encode(b):
 n=int.from_bytes(b,'big');s=''
 while n:n,r=divmod(n,58);s=ABC[r]+s
 return '1'*(len(b)-len(b.lstrip(b'\0')))+s
P=2**255-19
D=-121665*pow(121666,-1,P)%P
@lru_cache(12000)
def ata(w,program,m):
 prefix=decode(w)+decode(program)+decode(m)
 suffix=decode('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')+b'ProgramDerivedAddress'
 for bump in range(255,-1,-1):
  b=sha256(prefix+bytes([bump])+suffix).digest()
  y=int.from_bytes(b,'little')%(2**255)
  if pow((y*y-1)*(D*y*y+1)%P,(P-1)//2,P)==P-1:return encode(b)
 raise ValueError()
lock=threading.Lock()
def supply(m,ws,refresh=False):
 if not valid(m) or not all(valid(w) for w in ws) or len(ws)>300:raise ValueError()
 path=CACHE/('balances_'+m+'.json')
 with lock:
  data=json.loads(path.read_text()) if path.exists() else None
  if data and set(ws)<=data['balances'].keys() and (not refresh or time.time()-data['asof']<15):return data
  if not refresh:return {}
  try:
   opt={'encoding':'jsonParsed','commitment':'confirmed'}
   program=rpc('getAccountInfo',[m,opt])['value']['owner']
   balances={};slots=[]
   for i in range(0,max(1,len(ws)),99):
    batch=ws[i:i+99]
    result=rpc('getMultipleAccounts',[[m]+[ata(w,program,m) for w in batch],opt])
    slots.append(result['context']['slot'])
    mint=result['value'][0]['data']['parsed']['info']
    factor=10**mint['decimals']
    total=int(mint['supply'])/factor
    for w,a in zip(batch,result['value'][1:]):
     if a is None:balances[w]=0;continue
     info=a['data']['parsed']['info']
     if info['owner']!=w or info['mint']!=m:raise ValueError()
     balances[w]=int(info['tokenAmount']['amount'])/factor
   out=dict(total=total,asof=int(time.time()),balances=balances,slots=slots)
   save(path,out);return out
  except Exception:
   return dict(data or {},warning='Solana-Abruf fehlgeschlagen')
