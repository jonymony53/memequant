import fcntl,time,traceback,os,sys,sqlite3
from short_model import *
from mayhem import filtered
folder=D/'training'
def current():
 return json.loads((D/'watch.js').read_text().split('const shortWeights=')[-1].strip()[:-1])
def update():
 old=current()
 if 'head' not in old:
  data=list(examples({},old['report']['split'],True))
  x,y=zip(*[(r[3],r[5]) for r in data if not r[0]])
  assert len(x)==old['report']['train'],(len(x),old['report']['train'])
  add_head(old,np.array(x),np.array(y))
  publish(old)
 d=filtered(sqlite3.connect(STREAM_DB,timeout=30))
 split=d.execute('select t from launches order by t limit 1 offset (select count(*)*85/100 from launches)').fetchone()[0]
 latest=d.execute('select max(seen) from fills').fetchone()[0]
 d.close()
 split=max(split,old['report']['split']+1)
 if split>=latest-60 or latest<=old['report']['live']+60:return
 status=folder/'short_status.json'
 if status.exists() and json.loads(status.read_text()).get('latest')==latest:return
 net,x,y,paths=train(split,False)
 ref=metrics(old,x,y,paths);new=metrics(net,x,y,paths)
 promote=net['report']['tokens']>=30 and len(x)>=200 and new['brier']<ref['brier'] and new['closeMAE']<=ref['closeMAE']
 info=dict(at=int(time.time()),latest=latest,train=net['report']['train'],test=len(x),tokens=net['report']['tokens'],promoted=bool(promote),reference=ref,candidate=new)
 print(info,flush=True)
 (folder/'short_candidate.json').write_text(json.dumps(net))
 if promote:
  (folder/f"short_previous_{info['at']}.json").write_text(json.dumps(old))
  publish(net)
 tmp=status.with_suffix('.tmp');tmp.write_text(json.dumps(info));tmp.replace(status)
 with (folder/'short_history.jsonl').open('a') as f:f.write(json.dumps(info)+'\n')
if __name__=='__main__':
 lock=(folder/'short.lock').open('a')
 fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 while True:
  try:update()
  except Exception:traceback.print_exc()
  if '--loop' not in sys.argv:break
  if '--until' in sys.argv and time.time()+300>int((folder/'until').read_text()):break
  time.sleep(3600)
