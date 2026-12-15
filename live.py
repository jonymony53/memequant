"""Loopback-only dashboard for the MemeQuant SQLite collector."""
from behavior import analyze
from ca_scan import scan as scan_ca
from bulk import connect,ROOT,ADDRESS,total,request
from ranking import SNAP,encode
from pairview import paircard,pairs
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qsl
from contextlib import closing
import math,sqlite3,json,time,threading,traceback
from functools import lru_cache

def summary(d,w):
 return json.loads(d.execute('select data from summary where w=?',(w,)).fetchone()[0])
@lru_cache(maxsize=2)
def core_groups(stamp):
 with closing(sqlite3.connect(SNAP.as_uri()+'?mode=ro&immutable=1',uri=True)) as d:
  sizes={}
  for i,w in d.execute("select id,w from members where id like '~%'"):
   sizes.setdefault(i,[]).append(w)
  scores={i:(-shared*len(sizes[i])/n,-shared,i) for i,shared,n in d.execute("select id,shared,n from cards where kind=1")}
  chosen=[];used=set()
  for i in sorted(scores,key=scores.get):
   if used.isdisjoint(sizes[i]):
    chosen.append(i);used.update(sizes[i])
  ids=encode(chosen)
  n,m,w=d.execute("select count(*),sum(mixed),sum(whales) from cards where id in (select value from json_each(?))",(ids,)).fetchone()
  return ids,dict(n=n,mixed=m,whales=w)

def highlight(c,summaries):
 # Preserve ws order for stable group names and directional pair metrics.
 ranked=sorted(c['ws'],key=lambda w:(-summaries[w]['typical'],w))
 c['leader']=ranked[0]
 c['topSize']=summaries[ranked[0]]['typical']
 c['largeWallets']=[w for w in ranked if summaries[w]['typical']>=250]

def labeltype(value):
 x=''.join(value.casefold().split())
 return {'rug':'rug','bundle0':'bundle0','bundler0':'bundle0','bundle1':'bundle1','bundler1':'bundle1','dev0':'dev0','offen':'open'}.get(x,'other')

def by_anchor(d,clause,args,labels):
 # Only the largest member determines the representative. Exact group annotations win.
 chosen={};counts={};sizes={}
 for data, in d.execute('select data'+clause+' order by shared desc,n,id',args):
  c=json.loads(data)
  for w in c['ws']:
   if w not in sizes:sizes[w]=summary(d,w)['typical']
  lead=min(c['ws'],key=lambda w:(-sizes[w],w))
  counts[lead]=counts.get(lead,0)+1
  tagged=':'.join(c['ws']) in labels
  if lead not in chosen or tagged and not chosen[lead][1]:
   chosen[lead]=(c['id'],tagged)
 return {v[0]:counts[w] for w,v in chosen.items()}

def listing(db,d,q):
 if q.get('type')=='3':
  from cluster_view import cluster_listing
  return cluster_listing(d,q)
 cohort=q.get('cohort','0');typ=q.get('type','0')
 where=['kind=2' if cohort=='2' else 'fresh=1 and kind=0' if cohort=='1' else {'1':'kind=0','2':'kind=1'}.get(typ,'kind<2')]
 size=q.get('size')
 if size in ('small','large','mixed','whales'):where.append(size+'>0')
 sort=q.get('sort','rank')
 if sort not in ('rank','volume','n','provider','fast','shared','members'):sort='rank'
 if sort=='provider':where.append('provider is not null')
 args=[];query=q.get('q','').strip().lower()[:100]
 if query:
  where.append("""(instr(lower(id),?) or instr(lower(json_extract(data,'$.title')),?) or
  id in (select id from members where instr(lower(w),?) or w in
   (select w from pos where m in (select m from token where instr(lower(m||' '||name),?)))))""")
  args=[query]*4
  hit=[k for k,n in db.execute('select * from labels') if query in n.lower()]
  if hit:
   where[-1]='('+where[-1]+" or id in (select id from members where w in (select value from json_each(?))) or json_extract(data,'$.ws') in (select value from json_each(?)))"
   args.extend([encode(hit),encode([encode(k.split(':')) for k in hit])])
 for key,expr in {'minBalance':'rank >=','maxBalance':'rank <=','minVolume':'volume >=','minTokens':'n >=','minShared':'shared >=','minMembers':"json_array_length(data,'$.ws') >=",'minRealized':'provider >='}.items():
  if q.get(key):
   try:value=float(q[key])
   except ValueError:continue
   if math.isfinite(value):
    where.append(expr+' ?')
    args.append(value)
 labels=dict(db.execute('select k,name from labels'))
 category=q.get('category','')
 if category:
  tagged=[k.split(':') for k,v in labels.items() if category=='named' or labeltype(v)==category]
  where.append("json_extract(data,'$.ws') in (select value from json_each(?))")
  args.append(encode([encode(sorted(ws)) for ws in tagged]))
 clause=' from cards where '+' and '.join(where)
 hidden=0; variants={}
 if size=='mixed' and q.get('compact')=='1' and not category:
  variants=by_anchor(d,clause,args,labels)
  hidden=sum(variants.values())-len(variants)
  clause+=' and id in (select value from json_each(?))'
  args.append(encode(list(variants)))
 elif not category and q.get('compact')=='1' and cohort!='1' and (typ!='1' or cohort=='2') and sort!='provider':
  before=d.execute('select count(*)'+clause,args).fetchone()[0]
  clause+=' and (kind=0 or id in (select value from json_each(?)))'
  args.append(core_groups(SNAP.stat().st_mtime_ns)[0])
  hidden=before-d.execute('select count(*)'+clause,args).fetchone()[0]
 if sort=='members':sort="json_array_length(data,'$.ws')"
 count=d.execute('select count(*)'+clause,args).fetchone()[0]
 page=max(0,min(int(q.get('page',0)),max(0,(count-1)//24)))
 items=[]
 for row, in d.execute('select data'+clause+' order by '+sort+' desc,shared desc,n desc,id limit 24 offset ?',args+[24*page]):
  c=json.loads(row);c['variants']=variants.get(c['id']);items.append(c)
  profiles={w:json.loads(a) for w,a in d.execute('select w,data from summary where w in (select value from json_each(?))',(encode(c['ws']),))}
  highlight(c,profiles)
  if not c['multi']:
   c['size']=profiles[c['id']]['size']
   c['peers']=[w for w, in d.execute('select p from peer where w=? order by n desc,fast desc limit 3',(c['id'],))]
   c['peerN']=d.execute('select count(*) from peer where w=?',(c['id'],)).fetchone()[0]
 from cluster_view import card_roles
 card_roles(items)
 return dict(filtersEnabled=True,items=items,count=count,page=page,hidden=hidden)
def detail(d,id):
 extra=None
 if id.startswith('op-'):
  from cluster_view import cluster_detail
  c,extra=cluster_detail(d,id)
 else:c=paircard(d,id) if id.startswith('+') else json.loads(d.execute('select data from cards where id=?',(id,)).fetchone()[0])
 ws=c['ws'];args=(encode(ws),)
 rel=d.execute("""select w,p,n,fast,j,lag from (select *,row_number() over(partition by p order by n desc,fast desc,w) rn from peer where w in (select value from json_each(?)) and p not in (select value from json_each(?))) where rn=1 order by n desc,fast desc,p limit 101""",args*2).fetchall()
 peers={w:[] for w in ws}
 for w,p,*r in rel[:100]:peers[w].append([p,*r])
 users=ws+[r[1] for r in rel[:100]]
 S={w:summary(d,w) for w in users}
 M={m:dict(name=name,fresh=fresh) for m,name,fresh in d.execute('select * from token where m in (select m from pos where w in (select value from json_each(?)))',args)}
 P={w:{} for w in users}
 for w,m,t,v,s,u,b,e,x in d.execute("""select w,m,first,pnl,source,usd,buys,entry,exit from pos where w in (select value from json_each(?)) and m in (select value from json_each(?))""",(encode(users),encode(list(M)))):
  P[w][m]=dict(first=t,pnl=v,source=s,usd=u,buys=b,entry=e,exit=x) if w in ws else dict(first=t,pnl=v,source=s)
 highlight(c,S)
 c['ms']=list(M)
 internal=d.execute('select w,p,n,fast,j,lag from peer where w<p and w in (select value from json_each(?)) and p in (select value from json_each(?)) order by n desc,fast desc limit 100',args*2).fetchall() if len(ws)>1 else []
 return dict(c=c,S=S,P=P,M=M,peers=peers,internal=internal,limited=len(rel)>100,cluster=extra)

chartlock=threading.Lock()
def chart(db,q):
 m=q['m']
 info=db.execute("select p,name from pools where m=? and state in ('seed','ok')",(m,)).fetchone()
 if not info:raise ValueError()
 p,name=info
 with chartlock:
  cached=db.execute('select data from charts where m=?',(m,)).fetchone()
  a=json.loads(cached[0]) if cached else dict(name=name,step=60,bars=[])
  if not a.get('supply') or not a['bars'] and p:
   try:
    if not a.get('supply'):
     token=request('tokens/'+m)['attributes']
     cap=float(token.get('market_cap_usd') or 0);price=float(token.get('price_usd') or 0)
     supply=cap/price if cap and price else float(token.get('normalized_total_supply') or 0)
     if supply:a.update(supply=supply,asof=int(time.time()),basis='Umlaufmenge' if cap and price else 'Gesamtmenge (FDV)')
    if not a['bars'] and p:
     end=db.execute('select max(t) from swaps where m=?',(m,)).fetchone()[0]+120
     bars=request('pools/'+p+'/ohlcv/minute?aggregate=1&limit=1000&currency=usd&token=base&before_timestamp='+str(end))['attributes']['ohlcv_list']
     a.update(bars=sorted(bars),step=60)
    with db:db.execute('insert or replace into charts values(?,?)',(m,encode(a)))
   except (RuntimeError,KeyError,ValueError):a['warning']='CoinGecko-Abruf unvollständig'
 rows={}
 for w in q['ws'].split(','):
  rows[w]=db.execute('select t,b,u,v,h from swaps where m=? and w=? order by t,slot,id',(m,w)).fetchall()
 return dict(market=a,rows=rows)

LOGO=b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 18"><path d="M5 0h4L4 18H0zM12 0h4l-5 18H7zM19 0h4l-5 18h-4z" fill="#f2f2f2"/></svg>'
def extension_zip():
 import io,zipfile
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as z:
  for f in sorted((ROOT/'Brave-MemeQuant').iterdir()):
   if f.is_file() and not f.name.startswith('.'):z.write(f,'MemeQuant/'+f.name)
 return buf.getvalue()
def html():
 template=(ROOT/'live.template').read_text()
 code='\n'.join((ROOT/f).read_text() for f in ('live.js','pairs.js','network.js','patterns.js','alpha.js','ca.js','footprint.js','scenario.js','watch.js','clusters_ui.js'))
 return template.replace('<!--PAIRS-->',(ROOT/'pairs.template').read_text()).replace('CHART_LIB',(ROOT/'lightweight-charts.js').read_text()).replace('APP_CODE',code)
class Handler(BaseHTTPRequestHandler):
 def send(self,b,mime='application/json',code=200):
  self.send_response(code);self.send_header('Content-Type',mime+'; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)));self.send_header('X-Frame-Options','DENY');self.send_header('Cross-Origin-Resource-Policy','same-origin');self.end_headers();self.wfile.write(b)
 def valid(self):
  port=self.server.server_port
  return self.headers.get('Host') in [f'localhost:{port}',f'127.0.0.1:{port}'] and self.headers.get('Sec-Fetch-Site') not in ('cross-site','same-site')
 def do_POST(self):
  if not self.valid() or self.path!='/names' or self.headers.get('Origin')!='http://'+self.headers['Host'] or self.headers.get('Content-Type')!='application/json':return self.send_error(403)
  try:
   n=int(self.headers.get('Content-Length',0))
   if not 0<n<=2000000:raise ValueError()
   data=json.loads(self.rfile.read(n))
   with closing(connect()) as db,db:
    for key,name in data:
     if not all(ADDRESS.fullmatch(w) for w in key.split(':')) or not isinstance(name,str) or len(name)>60:raise ValueError()
     if name:db.execute('insert or replace into labels values(?,?)',(key,name))
     else:db.execute('delete from labels where k=?',(key,))
   self.send(b'{}')
  except (TypeError,ValueError):self.send_error(400)
 def do_GET(self):
  if not self.valid():return self.send_error(403)
  url=urlsplit(self.path);q=dict(parse_qsl(url.query));path=url.path
  if path=='/':return self.send((ROOT/'landing.html').read_bytes(),'text/html')
  if path in ('/app','/app/','/index.html'):return self.send(html().encode(),'text/html')
  if path=='/model':
   from cluster_view import OUT
   try:
    with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:body=c.execute('select data from info').fetchone()[0].encode()
   except Exception:body=b'{}'
   return self.send(body)
  if path=='/logo.svg':return self.send(LOGO,'image/svg+xml')
  if path=='/extension.zip':
   self.send_response(200);self.send_header('Content-Type','application/zip');self.send_header('Content-Disposition','attachment; filename="MemeQuant-extension.zip"')
   body=extension_zip();self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body);return
  if path=='/short-net':
   from watch_training import current
   return self.send(json.dumps(current()).encode())
  if path=='/mode':
   from mayhem import resolve_watch
   from ca_scan import valid
   mint=q.get('m','')
   if not valid(mint):return self.send_error(400)
   try:result=resolve_watch(mint)
   except Exception as e:
    print('mode check failed',mint,repr(e)[:300],flush=True);result=dict(error='Solana-Prüfung fehlgeschlagen')
   return self.send(json.dumps(result).encode())
  if path=='/scanner.html':return self.send((ROOT/'scanner.html').read_bytes(),'text/html')
  try:
   with closing(connect()) as db,closing(sqlite3.connect(SNAP.as_uri()+'?mode=ro&immutable=1',uri=True)) as d:
    if path=='/stats':
     result=json.loads(d.execute('select data from stats').fetchone()[0]);result.update(core=core_groups(SNAP.stat().st_mtime_ns)[1],collected=total(db),labels=db.execute('select * from labels').fetchall());result['live']=json.loads((db.execute("select v from meta where k='live_ingest'").fetchone() or ['null'])[0]);result['indexedAt']=int(SNAP.stat().st_mtime)
    elif path=='/event-window':
     from wallet_context import history
     result=history(db,d,q)
    elif path=='/forecast-test':
     from forecast import replay
     result=replay(db)
    elif path=='/monitor' and self.headers.get('X-MemeQuant')=='watch':
     from monitor import monitor
     result=monitor(q['m'])
    elif path in ('/ca','/alpha','/supply'):
     quick=path!='/ca'
     result=scan_ca(db,d,q['m'],q.get('online')=='1' if path=='/supply' else self.headers.get('X-MemeQuant')=='refresh',q.get('focus',''),quick,path=='/alpha')
     if path=='/supply' and 'known' in result:
      from alpha_supply import supply
      result=supply(q['m'],sorted(result['known']),self.headers.get('X-MemeQuant')=='refresh')
    elif path=='/clusters':
     from cluster_view import token_clusters
     result=token_clusters(db,q['m'],self.headers.get('X-MemeQuant')=='refresh')
    elif path=='/crimed':
     from cluster_view import crimed
     result=crimed(d,q)
    elif path=='/rolemap':
     from cluster_view import rolemap
     result=rolemap()
    elif path=='/membership':
     from cluster_view import membership
     if not ADDRESS.fullmatch(q.get('w','')):raise ValueError()
     result=membership(d,q['w'])
    elif path=='/roles':
     from cluster_view import roles
     ws=[w for w in q.get('ws','').split(',') if ADDRESS.fullmatch(w)][:200]
     result=roles(ws)
    elif path=='/cards':result=listing(db,d,q)
    elif path=='/patterns':result=dict(profiles=json.loads((ROOT/'launch_profiles.json').read_text()) if (ROOT/'launch_profiles.json').exists() else [],replay=json.loads((ROOT/'anchor.json').read_text()),atomic=json.loads((ROOT/'atomic.json').read_text()))
    elif path=='/network':result=json.loads((ROOT/'network.json').read_text())
    elif path=='/exit':result=analyze(db,d,q['id'])
    elif path=='/pairs':result=pairs(d,q)
    elif path=='/detail':result=detail(d,q['id'])
    elif path=='/chart':result=chart(db,q)
    else:return self.send_error(404)
   self.send(encode(result).encode())
  except (ValueError,TypeError,KeyError):self.send_error(400)
  except BrokenPipeError:pass
  except Exception:traceback.print_exc();self.send_error(500)
if __name__=='__main__':
 print('http://127.0.0.1:8796',flush=True)
 ThreadingHTTPServer(('127.0.0.1',8796),Handler).serve_forever()
