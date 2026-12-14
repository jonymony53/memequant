from contextlib import closing
"""Clusters, copy traders and bots active in one token, with their current supply."""
import sqlite3,json
from ca_scan import valid,CACHE_CA,source
from clusters import OUT

def roles(ws):
 if not OUT.exists() or not ws:return {}
 with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
  q=','.join('?'*len(ws))
  out={w:dict(role=r,leader=l,score=s,shared=n) for w,r,l,s,n in c.execute(f'select * from roles where w in ({q})',ws)}
  for i,w,kind,score,joint in c.execute(f'select * from members where w in ({q})',ws):
   out.setdefault(w,{}).update(cluster=i,kind=kind,score=score,joint=joint)
 return out

def token_clusters(db,m,refresh=False):
 if not valid(m):raise ValueError()
 if not OUT.exists():return dict(missing=True)
 rows=CACHE_CA[m][1][0] if m in CACHE_CA else source(db,m,False)[0]
 buyers=sorted({r[0] for r in rows if r[3]});traders=sorted({r[0] for r in rows})
 if not traders:return dict(clusters=[],copy=[],bots=0,buyers=0)
 vol=dict(db.execute('select w,sum(u) from swaps where m=? and b=1 group by w',(m,)))
 info=roles(traders)
 with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
  ids=sorted({v['cluster'] for v in info.values() if 'cluster' in v})
  meta={r[0]:r[1:] for r in c.execute('select * from clusters where id in (%s)'%','.join('?'*len(ids)),ids)} if ids else {}
  sizes={i:c.execute("select count(*) from members where id=? and kind='core'",(i,)).fetchone()[0] for i in ids}
 clusters=[]
 for i in ids:
  core=[w for w in traders if info.get(w,{}).get('cluster')==i and info[w]['kind']=='core']
  likely=[[w,info[w]['score']] for w in traders if info.get(w,{}).get('cluster')==i and info[w]['kind']=='probable']
  size,probable,tokens,typical,entry=meta[i]
  clusters.append(dict(id=i,core=core,probable=likely,size=sizes[i],tokens=tokens,typical=typical,entry=entry,usd=sum(vol.get(w,0) for w in core+[w for w,_ in likely])))
 clusters.sort(key=lambda c:-(len(c['core'])+.5*len(c['probable'])))
 copy=[[w,v['leader'],v['score']] for w,v in info.items() if v.get('role')=='copy']
 bots=[w for w,v in info.items() if v.get('role')=='bot']
 balances=None
 wanted=[w for c in clusters for w in c['core']+[x for x,_ in c['probable']]]+[w for w,_,_ in copy]
 if wanted:
  from alpha_supply import supply
  balances=supply(m,sorted(set(wanted))[:300],refresh) or None
 return dict(clusters=clusters[:20],copy=copy,bots=len(bots),buyers=len(buyers),balances=balances)

def _card(d,cid,ws,meta=None):
 """Wallet-card shape for an operator cluster, built from per-position rows."""
 q=','.join('?'*len(ws))
 per={}
 for w,m,u,pnl,src,last in d.execute(f'select w,m,usd,pnl,source,last from pos where w in ({q})',ws):
  a=per.setdefault(m,dict(n=0,u=0,pnl=0,closed=True,last=0))
  a['n']+=1;a['u']+=u or 0;a['last']=max(a['last'],last or 0)
  if pnl is None:a['closed']=False
  else:a['pnl']+=pnl
 closed=sorted((a for a in per.values() if a['closed']),key=lambda a:a['last'])
 return dict(id='op-'+cid[1:],ws=ws,title='Cluster '+cid[1:7],multi=True,cluster=True,n=len(per),shared=sum(a['n']>=2 for a in per.values()),
  closed=[dict(pnl=a['pnl']) for a in closed[-24:]],closedN=len(closed),total=len(per),rank=sum(a['pnl'] for a in closed),
  volume=sum(a['u'] for a in per.values()),small=0,large=0,provider=None,check=None,testTotal=None,variants=None,probable=(meta or {}).get('probable',0))

def cluster_listing(d,q):
 if not OUT.exists():return dict(filtersEnabled=True,items=[],count=0,page=0,hidden=0)
 with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
  query=q.get('q','').strip()
  ids=[r[0] for r in c.execute("select distinct id from members where instr(lower(w),?) or instr(lower(id),?)",(query.lower(),query.lower()))] if query else None
  rows=c.execute('select id,size,probable,tokens from clusters order by size*1.0*tokens desc').fetchall()
  if ids is not None:rows=[r for r in rows if r[0] in ids]
  page=max(0,min(int(q.get('page',0)),max(0,(len(rows)-1)//24)))
  items=[]
  for cid,size,probable,tokens in rows[page*24:page*24+24]:
   ws=[w for w, in c.execute("select w from members where id=? and kind='core' order by w",(cid,))]
   items.append(_card(d,cid,ws,dict(probable=probable)))
 return dict(filtersEnabled=True,items=items,count=len(rows),page=page,hidden=0)

def cluster_detail(d,ident):
 cid='#'+ident[3:]
 with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
  ws=[w for w, in c.execute("select w from members where id=? and kind='core' order by w",(cid,))]
  likely=c.execute("select w,score,joint from members where id=? and kind='probable' order by score desc",(cid,)).fetchall()
  q=','.join('?'*len(ws))
  edges=c.execute(f'select a,b,llr,co,cx,shared from edges where a in ({q}) and b in ({q}) order by llr desc',ws+ws).fetchall()
 if not ws:raise ValueError()
 return _card(d,cid,ws),dict(likely=likely,edges=edges)

def card_roles(items):
 """Attach role summaries to listing cards."""
 ws=sorted({w for c in items for w in c['ws']})
 r=roles(ws)
 for c in items:
  if c.get('cluster'):continue
  if not c['multi']:c['role']=r.get(c['ws'][0])
  else:
   v=[r.get(w,{}) for w in c['ws']]
   c['roleCounts']=dict(bot=sum(x.get('role')=='bot' for x in v),copy=sum(x.get('role')=='copy' for x in v),cluster=len({x['cluster'] for x in v if 'cluster' in x}))
 return items

def rolemap():
 """Compact role and cluster map for every classified wallet, cached per clusters.sqlite version."""
 global _RM
 if not OUT.exists():return dict(roles={},members={},clusters={})
 stamp=OUT.stat().st_mtime_ns
 if _RM and _RM[0]==stamp:return _RM[1]
 with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
  roles={w:[r,l] for w,r,l,s,n in c.execute('select * from roles')}
  members={w:[i,k[0],round(s,2)] for i,w,k,s,j in c.execute('select * from members')}
  cores={}
  for i,w in c.execute("select id,w from members where kind='core' order by id,w"):cores.setdefault(i,[]).append(w)
 data=dict(roles=roles,members=members,clusters={i:[':'.join(ws),len(ws)] for i,ws in cores.items()})
 _RM=(stamp,data);return data
_RM=None

def membership(d,w):
 """Everything a single wallet belongs to: role, operator cluster, raw groups, closest wallets."""
 info=roles([w]).get(w,{})
 out=dict(w=w,role=info.get('role'),leader=info.get('leader'),score=info.get('score'),shared=info.get('shared'))
 if info.get('cluster'):
  with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
   cid=info['cluster']
   ws=[x for x, in c.execute("select w from members where id=? and kind='core' order by w",(cid,))]
   link=c.execute('select max(llr),sum(co) from edges where a=? or b=?',(w,w)).fetchone()
  out['cluster']=dict(id='op-'+cid[1:],key=':'.join(ws),size=len(ws),kind=info['kind'],score=info['score'],joint=info.get('joint'),ws=ws[:12],llr=link[0])
 if OUT.exists():
  with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
   out['followers']=[x for x, in c.execute("select w from roles where role='copy' and leader=? order by score desc limit 8",(w,))]
 out['groups']=[dict(id=i,title=json.loads(data)['title'],size=len(json.loads(data)['ws']),shared=s) for i,data,s in d.execute(
  "select c.id,c.data,c.shared from members m join cards c on c.id=m.id where m.w=? and c.kind=1 order by c.shared desc limit 5",(w,))]
 out['peers']=[dict(w=p,n=n,fast=f) for p,n,f in d.execute('select p,n,fast from peer where w=? order by n desc,fast desc limit 6',(w,))]
 return out

def crimed(d,q):
 """Tokens where most first-minute buy volume came from clusters, bots and copy traders."""
 if not OUT.exists():return dict(items=[])
 order='start desc' if q.get('sort')!='fake' else 'fake desc,usd desc'
 with closing(sqlite3.connect(OUT.as_uri()+'?mode=ro',uri=True)) as c:
  if not c.execute("select 1 from sqlite_master where name='tokens'").fetchone():return dict(items=[])
  rows=c.execute(f'select m,start,usd,fake,clusters,bots,copy,top,topshare,buyers from tokens where usd>=1000 and buyers>=10 and fake>=? order by {order} limit 40',(float(q.get('min',.6)),)).fetchall()
  total,crim=c.execute('select count(*),sum(fake>.5) from tokens where usd>=1000 and buyers>=10').fetchone()
  keys={}
  for t in {r[7] for r in rows if r[7]}:
   keys[t]=[w for w, in c.execute("select w from members where id=? and kind='core' order by w",(t,))]
 names=dict(d.execute('select m,name from token where m in (%s)'%','.join('?'*len(rows)),[r[0] for r in rows])) if rows else {}
 return dict(total=total,crimed=crim,items=[dict(m=m,name=names.get(m) or m[:6],start=s,usd=u,fake=f,clusters=cl,bots=b,copy=cp,top=t,topKey=':'.join(keys.get(t,[])),topShare=ts,buyers=n) for m,s,u,f,cl,b,cp,t,ts,n in rows])
