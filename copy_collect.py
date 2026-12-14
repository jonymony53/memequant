from bulk import connect,jobs,request,ROOT
import sqlite3,sys,time
DB=ROOT/'copies.sqlite'
def db():
 d=sqlite3.connect(DB,timeout=20)
 d.execute('create table if not exists meta(m primary key,name,symbol,url,at,hash)')
 return d
if __name__=='__main__':
 orig=db()
 DB=ROOT/'copies_extra.sqlite'
 d=db()
 known=set(x[0] for source in (orig,d) for x in source.execute('select m from meta'))
 ms=[m for m, in connect().execute("select m from pools where start>0 order by lower(name),start") if m not in known]
 batches=[ms[i:i+30] for i in range(0,len(ms),30)]
 for i,(batch,data) in enumerate(jobs(batches[:int(sys.argv[1])],lambda b:request('tokens/multi/'+','.join(b)))):
  if data:
   with d:
    for row in data:
     a=row['attributes']
     if a['address'] in batch:
      d.execute('insert or ignore into meta values(?,?,?,?,?,null)',(a['address'],a['name'],a['symbol'],a.get('image_url'),int(time.time())))
  if i%20==0:print(i,d.execute('select count(*) from meta').fetchone(),flush=True)
