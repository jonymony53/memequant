from copy_collect import db
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageOps
import io,subprocess,re,sys
def fingerprint(blob):
 with Image.open(io.BytesIO(blob)) as im:
  if im.width*im.height>12000000:return
  g=ImageOps.exif_transpose(im).convert('L').resize((9,8))
  p=list(g.tobytes())
  if max(p)-min(p)<35:return
  h=sum((p[i]>p[i+1])<<i for i in range(72) if i%9!=8)
  if 8<=h.bit_count()<=56:return hex(h)
def fetch(item):
 m,url=item
 try:
  if not re.fullmatch(r'https://assets\.geckoterminal\.com/[a-zA-Z0-9_-]+',url):return
  r=subprocess.run(['curl','-fs','--max-time','10','--max-filesize','2000000',url],capture_output=True)
  if not r.returncode:return fingerprint(r.stdout)
 except (OSError,ValueError,Image.DecompressionBombError):pass
if __name__=='__main__':
 d=db()
 rows=d.execute("select m,url from meta where hash is null and url is not null order by count(*) over(partition by lower(symbol)) desc").fetchall()[:int(sys.argv[1])]
 with ThreadPoolExecutor(10) as ex:
  for i,((m,_),h) in enumerate(zip(rows,ex.map(fetch,rows))):
   if h:d.execute('update meta set hash=? where m=?',(h,m));d.commit()
   if i%50==0:
    d.commit();print(i,d.execute('select count(hash) from meta').fetchone(),flush=True)
 d.commit()
