import json
from bulk import connect
from contextlib import closing
def pairs(d,q):
 filters={'slot':'abs(follow)>=3 and abs(follow)>=n*.8','large':'large=1','early':'wide=1','tight':'tight=1','both':'both>=3','launch':'dev>0','fund':'funding>0','all':'1'}
 k=q.get('filter','large');where=filters.get(k,'large=1')
 args=[]
 for name in ['a','b']:
  text=q.get(name,'').strip()
  if text:
   where+=' and (instr(w,?) or instr(p,?))';args.extend([text,text])
 n=d.execute('select count(*) from signals where '+where,args).fetchone()[0]
 page=max(0,min((n-1)//20,int(q.get('page',0))))
 order={'slot':'abs(follow) desc','large':'abs(follow) desc','early':'early desc','launch':'dev desc','tight':'buy desc'}.get(k,'both desc')
 r=d.execute('select * from signals where '+where+' order by '+order+',buy desc,n desc,w,p limit 20 offset ?',args+[20*page])
 names=[x[0] for x in r.description]
 return dict(page=page,n=n,items=[dict(zip(names,x)) for x in r],events=d.execute('select count(*) from launches').fetchone()[0],transfers=d.execute('select count(*) from transfers').fetchone()[0])
def paircard(d,id):
 w,p=id[1:].split(':')
 r=d.execute('select * from signals where w=? and p=?',(w,p))
 signal=dict(zip([x[0] for x in r.description],r.fetchone()))
 cs=[json.loads(d.execute('select data from cards where id=?',(i,)).fetchone()[0]) for i in [w,p]]
 c=dict(id=id,ws=[w,p],multi=True,title='Paar · '+w[:6]+' / '+p[:6],signal=signal,n=sum(v['n'] for v in cs)-signal['n'],shared=signal['n'])
 for k in ('volume','total','closedN','rank'):c[k]=sum(v[k] or 0 for v in cs)
 if not c['closedN']:c['rank']=None
 details={}
 rows=d.execute("""select a.m,a.first,b.first,a.exit,b.exit,l.data from pos a join pos b using(m) left join launches l using(m) where a.w=? and b.w=?""",(w,p)).fetchall()
 with closing(connect()) as db:
  for m,t,u,x,y,e in rows:
   details[m]=dict(lag=u-t,sale=None if x is None or y is None else u+y-t-x,event=json.loads(e) if e else None)
   if e or len(rows)<=60:
    a,b=[db.execute('select slot,h from swaps where m=? and w=? and b=1 order by t,slot,id limit 1',(m,i)).fetchone() for i in (w,p)]
    details[m].update(delta=b[0]-a[0],h=[a[1],b[1]])
 c['evidence']=details
 return c
