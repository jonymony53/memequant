// Public demo: serve MemeQuant's API from a recorded snapshot instead of the local server.
(function(){
 const IDX=fetch('d/index.json').then(r=>r.json());
 const real=window.fetch.bind(window);
 const t0=Date.now();
 let replay=null;
 const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'Content-Type':'application/json'}});
 const file=f=>real('d/'+f).then(r=>r.json()).then(d=>json(d));
 async function monitor(){
  const i=await IDX;
  if(!replay)replay=await real('d/replay.json').then(r=>r.json());
  const rows=replay.rows,first=rows[0][1],last=rows.at(-1)[1];
  // Start where the chart already has history, then play the recording in real time.
  const start=rows[Math.min(160,rows.length-1)][1];
  const clock=Math.min(last,start+Math.floor((Date.now()-t0)/1000));
  const shift=Math.floor(Date.now()/1000)-clock;
  const shown=rows.filter(r=>r[1]<=clock).map(r=>[r[0],r[1]+shift,r[2],r[3],r[4],r[5],r[6],'Swap-User']);
  const present=new Set(shown.map(r=>r[0])),known=Object.fromEntries(Object.entries(replay.known).filter(([w])=>present.has(w)));
  return json({m:replay.m,pool:'replay',venue:'Pump.fun',name:replay.name,status:'Verbunden',src:'Recorded stream · public demo',at:Math.floor(Date.now()/1000),fx:57,total:1e9,cap:true,known,rows:shown,market:null,gap:false,live:shown.length,balance:{warning:'Balances are checked live in the local app'},forecast:{reason:'Replay'}});
 }
 async function roles(ws){
  const rm=await (await window.fetch('/rolemap')).json(),out={};
  for(const w of ws){const r=rm.roles[w],m=rm.members[w];if(!r&&!m)continue;out[w]={};if(r)Object.assign(out[w],{role:r[0],leader:r[1]});if(m)Object.assign(out[w],{cluster:m[0],kind:m[1]==='c'?'core':'probable',score:m[2]})}
  return json(out);
 }
 const SUP=real('d/supply_est.json').then(r=>r.json()).catch(()=>({}));
 window.MQ_DEMO=IDX;
 window.fetch=async function(input,init){
  const u=typeof input==='string'?input:input.url;
  if(!u.startsWith('/'))return real(input,init);
  const url=new URL(u,'http://demo'),p=url.pathname,q=Object.fromEntries(url.searchParams),i=(await IDX).index;
  let k=null;
  if(['/stats','/model','/rolemap'].includes(p))k=p;
  else if(p==='/cards')k='/cards?compact=1&page='+Math.min(1,+q.page||0)+'&type='+(q.type||0);
  else if(p==='/crimed')k='/crimed?sort='+(q.sort==='fake'?'fake':'recent');
  else if(p==='/detail')k='/detail?id='+q.id;
  else if(p==='/membership')k='/membership?w='+q.w;
  else if(['/alpha','/ca','/clusters'].includes(p))k=p+'?m='+q.m;
  if(p==='/clusters'&&k&&i[k]){const d=await real('d/'+i[k]).then(r=>r.json()),sp=(await SUP)[q.m];if(sp&&!d.balances)d.balances=sp;return json(d)}
  if(k&&i[k])return file(i[k]);
  if(p==='/monitor')return monitor();
  if(p==='/mode')return json({mode:0,m:q.m});
  if(p==='/roles')return roles((q.ws||'').split(','));
  if(p==='/supply'){const sp=(await SUP)[q.m];return json(sp||{})}
  if(p==='/alpha'||p==='/ca')return json({error:'Public demo: this token is not in the snapshot. Pick one from the list on the Token analysis page, or run MemeQuant locally.'});
  if(p==='/names')return json({});
  return json({error:'Not in the public demo snapshot'},404);
 };
 document.addEventListener('DOMContentLoaded',async()=>{
  const i=await IDX;
  if(location.pathname.endsWith('app.html')||document.getElementById('home')){
   const go=()=>{if(location.hash==='#watch')location.replace('#watch@'+i.replay.m)};
   window.addEventListener('hashchange',go,true);go();
   const bar=document.createElement('div');bar.className='demoBar';
   bar.innerHTML='Public demo · real data snapshot from '+new Date(i.at*1000).toUTCString().slice(5,22)+' UTC · Axiom Live replays a recorded token · <a href="https://github.com/jonymony53/memequant/tree/main/Brave-MemeQuant" target="_blank" rel="noopener" id="repoLink">run it live locally (see README)</a>';
   document.body.prepend(bar);
  }
 });
})();
