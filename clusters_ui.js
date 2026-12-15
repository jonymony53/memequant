// Operator clusters in the token analysis and role badges on wallet pages.
function roleBadge(r){
 if(!r)return '';
 if(r.role==='bot')return '<span class="badge bot" title="Bought '+r.shared+' sampled tokens. Excluded from clusters.">Bot</span>';
 if(r.role==='copy')return '<span class="badge copy" title="Enters after this wallet on '+r.shared+' shared tokens">Copy trader of '+esc(label(r.leader))+'</span>';
 if(r.kind==='core')return '<span class="badge core">Cluster '+esc(r.cluster.slice(1,7))+'</span>';
 if(r.kind==='probable')return '<span class="badge likely" title="Pattern match: same-second entries on '+r.joint+' tokens and similar buy size. Not confirmed.">Likely cluster '+esc(r.cluster.slice(1,7))+' · '+Math.round(100*r.score)+'%</span>';
 return '';
}
async function loadClusters(m,ticket,online){
 const box=$('caClusters');if(!box)return;
 box.innerHTML='<section class="pad"><h2>Operators in this token</h2><p class="dim">Matching wallets against clusters…</p></section>';
 let r;
 try{const res=await fetch('/clusters?'+new URLSearchParams({m}),{headers:{'X-MemeQuant':'refresh'}});if(!res.ok)throw Error();r=await res.json()}
 catch{r={error:true}}
 if(ticket!==nav)return;
 if(r.error||r.missing){box.innerHTML='<section class="pad"><h2>Operators in this token</h2><p class="dim">'+(r.missing?'Clusters are being built. Restart MemeQuant.command once.':'Cluster data unavailable.')+'</p></section>';return}
 const b=r.balances,total=b?.total,held=ws=>total?sum(ws.map(w=>b.balances[w]||0))*100/total:null;
 const pctOr=v=>v==null?'–':pct(v);
 const all=r.clusters.flatMap(c=>c.core.concat(c.probable.map(x=>x[0])));
 if($('kpiGroups')){$('kpiGroups').textContent=r.clusters.length?pctOr(held(all)):'–';$('kpiGroupsSub').textContent=r.clusters.length?r.clusters.length+' operator clusters · '+all.length+' wallets':'no operator cluster found'}
 const rows=r.clusters.map(c=>{
  const ws=c.core.concat(c.probable.map(x=>x[0]));
  const list=c.core.map(w=>'<tr><td>'+link(w)+'</td><td><span class="badge core">core</span></td><td>'+pctOr(held([w]))+'</td></tr>').join('')+
   c.probable.map(([w,s])=>'<tr><td>'+link(w)+'</td><td><span class="badge likely">likely · '+Math.round(100*s)+'%</span></td><td>'+pctOr(held([w]))+'</td></tr>').join('');
  return '<details class="cluster"><summary><b>Cluster '+esc(c.id.slice(1,7))+'</b><span>'+c.core.length+' of '+c.size+' core wallets'+(c.probable.length?' · +'+c.probable.length+' likely':'')+'</span><span>holds <b>'+pctOr(held(ws))+'</b></span><span class="dim">bought '+usd(c.usd)+' here · usual buy '+usd(c.typical)+' · '+c.tokens+' tokens together</span></summary>'+
   '<table><thead><tr><th>Wallet</th><th>Link</th><th>Supply</th></tr></thead><tbody>'+list+'</tbody></table></details>';
 }).join('');
 const copy=r.copy.length?'<p><b>'+r.copy.length+' copy traders</b> <span class="dim">· they follow other wallets and are not counted as operators</span> · '+r.copy.slice(0,6).map(([w,l])=>link(w)+' → '+esc(label(l))).join(' · ')+'</p>':'';
 box.innerHTML='<section class="pad"><div class="row"><h2>Operators in this token</h2><small class="dim">'+r.buyers+' buyers · '+r.bots+' bots filtered · Data by CoinGecko API</small></div>'+
  '<p class="dim">Clusters are wallets that repeatedly enter the same tokens within two seconds and buy similar sizes. Likely members are new or low-history wallets that match a cluster’s pattern. Not proof of common ownership.</p>'+
  (rows||'<p>No known operator cluster is trading this token.</p>')+copy+'</section>';
}
async function detailRoles(ws){
 try{
  const r=await (await fetch('/roles?ws='+ws.join(','))).json();
  const html=ws.map(w=>roleBadge(r[w])).filter(Boolean);
  if(html.length&&$('leaderInfo'))$('leaderInfo').insertAdjacentHTML('afterbegin','<div class="labels" style="margin:6px 0 10px">'+[...new Set(html)].join(' ')+'</div>');
 }catch{}
}
function clusterEvidence(x){
 const prob=l=>1/(1+Math.exp(-(l+Math.log(1e-3/(1-1e-3)))));
 const rows=x.edges.slice(0,30).map(([a,b,l,co,cx,k])=>'<tr><td>'+link(a)+'</td><td>'+link(b)+'</td><td>'+num(l)+'</td><td>'+(prob(l)>.9999?'&gt;99.99':(100*prob(l)).toFixed(1))+'%</td><td>'+co+' / '+k+'</td><td>'+cx+'</td></tr>').join('');
 const likely=x.likely.map(([w,s,j])=>'<span class="badge likely">'+esc(label(w))+' · '+Math.round(100*s)+'% · '+j+' co-entries</span>').join(' ');
 $('details').insertAdjacentHTML('afterend','<section id="clusterEvidence" class="pad evidence cluster"><h2>Why these wallets are one cluster</h2><p class="dim">Each link adds up evidence: entering within ±2 s on a shared token counts ln(0.8 / p), where p is the chance that a random buyer of that token lands in the same window. Missing coincidences count against the link. Exits and similar buy sizes add more. Probability uses a prior of 1 in 1,000.</p>'+
  '<table><thead><tr><th>Wallet</th><th>Wallet</th><th>Evidence (LLR)</th><th>Probability</th><th>Same-time entries</th><th>Same-time exits</th></tr></thead><tbody>'+rows+'</tbody></table>'+
  (likely?'<h2 style="margin-top:18px">Likely new members</h2><p class="dim">Wallets with little history whose entries match this cluster. Not confirmed.</p><div class="labels">'+likely+'</div>':'')+'</section>');
}

// ---- Global wallet identity: every address shows its cluster / role wherever it appears.
const RM={roles:{},members:{},clusters:{}};
function hue(id){let h=0;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;return h%360}
function clusterName(cid){const c=RM.clusters[cid];return (c&&names.get(c[0]))||'Cluster '+cid.slice(1,7)}
function identity(w){
 const m=RM.members[w],r=RM.roles[w];
 if(m)return {kind:m[1]==='c'?'cluster':'likely',id:m[0],text:clusterName(m[0]),score:m[2],hue:hue(m[0])};
 if(r&&r[0]==='copy')return {kind:'copy',leader:r[1],text:'copies '+label(r[1])};
 if(r&&r[0]==='bot')return {kind:'bot',text:'bot'};
 return null;
}
function walletTag(w){
 const i=identity(w);if(!i)return '';
 if(i.id&&typeof current!=='undefined'&&current?.id==='op-'+i.id.slice(1))return '';
 if(i.kind==='cluster'||i.kind==='likely')return ' <a class="wtag" style="--h:'+i.hue+'" href="#op-'+i.id.slice(1)+'" title="'+(i.kind==='likely'?'Likely member · '+Math.round(100*i.score)+'% · pattern match':'Core member · proven by same-second entries')+'">'+(i.kind==='likely'?'~ ':'')+esc(i.text)+'</a>';
 if(i.kind==='copy')return ' <span class="wtag copy" title="Copy trader">copies '+esc(label(i.leader))+'</span>';
 return ' <span class="wtag bot">bot</span>';
}
function shortIdentity(w){const i=identity(w);return i?(i.kind==='bot'?'bot':i.kind==='copy'?'copy':i.text):''}
fetch('/rolemap').then(r=>r.ok?r.json():null).then(x=>{
 if(!x)return;Object.assign(RM,x);
 if(!$('home').hidden&&typeof render==='function')render(false);
 document.dispatchEvent(new Event('mq-roles'));
}).catch(()=>{});

async function walletMembership(w){
 let r;try{r=await (await fetch('/membership?w='+w)).json()}catch{return}
 if(!$('leaderInfo'))return;
 const parts=[];
 if(r.cluster){const c=r.cluster,cid='#'+c.id.slice(3);
  parts.push('<div class="mem"><small>Operator cluster</small><a class="wtag big" style="--h:'+hue(cid)+'" href="#'+c.id+'">'+esc(names.get(c.key)||'Cluster '+cid.slice(1,7))+'</a><span>'+(c.kind==='probable'?'likely member · '+Math.round(100*c.score)+'% · '+c.joint+' same-second entries':'core member · '+c.size+' wallets')+'</span></div>');}
 if(r.role==='copy')parts.push('<div class="mem"><small>Copy trader</small>'+link(r.leader)+'<span>enters after it on '+r.shared+' shared tokens</span></div>');
 if(r.role==='bot')parts.push('<div class="mem"><small>Role</small><span class="wtag bot">bot</span><span>'+r.shared+' tokens · excluded from clusters</span></div>');
 if(r.followers?.length)parts.push('<div class="mem"><small>Copied by</small><span class="labels">'+r.followers.map(w=>'<a href="#'+w+'">'+esc(label(w))+'</a>').join(' · ')+'</span></div>');
 if(r.groups?.length)parts.push('<div class="mem"><small>Raw groups</small><span class="labels">'+r.groups.map(g=>'<a class="pill" href="#'+encodeURIComponent(g.id)+'">'+esc(names.get(g.id)||g.title.replace(/^Gruppe /,'Group '))+' · '+g.size+'</a>').join(' ')+'</span></div>');
 if(r.peers?.length)parts.push('<div class="mem"><small>Trades most with</small><span class="labels">'+r.peers.slice().sort((a,b)=>(RM.roles[a.w]?.[0]==='bot')-(RM.roles[b.w]?.[0]==='bot')||b.n-a.n).slice(0,5).map(p=>link(p.w)+'<i class="dim"> '+p.n+'</i>').join(' ')+'</span></div>');
 $('leaderInfo').insertAdjacentHTML('afterbegin','<div class="belongs"><b>Belongs to</b>'+(parts.join('')||'<span class="dim">No cluster, group or copy relation found yet.</span>')+'</div>');
}

// Who is behind the volume of the live token: clusters, copy traders, bots, independent wallets.
// Per-token cluster numbering shared by chart markers, tape and composition bar.
const MK_COLORS=['#ffffff','#b79cff','#5fcfff','#ff8fb8','#ffd166','#7ef0c0','#ff9f6b','#a0b4ff'];
let MK={},MKsig='';
function assignMarks(rows){
 const vol=new Map();
 for(const r of rows||[]){const i=identity(r[0]);if(i&&(i.kind==='cluster'||i.kind==='likely'))vol.set(i.id,(vol.get(i.id)||0)+r[4]*r[6])}
 const order=[...vol.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
 const sig=order.join(',');if(sig===MKsig)return;MKsig=sig;
 const keep={};for(const id of order)if(MK[id])keep[id]=MK[id];
 const used=new Set(Object.values(keep).map(x=>x.n));let n=1;
 for(const id of order){if(keep[id])continue;while(used.has(n))n++;keep[id]={n,c:MK_COLORS[(n-1)%MK_COLORS.length]};used.add(n)}
 MK=keep;
}
function mark(w){
 const i=identity(w);if(!i)return null;
 if(i.kind==='cluster'||i.kind==='likely'){const m=MK[i.id]||{n:'·',c:'#8a8f98'};return {l:String(m.n),c:m.c,kind:i.kind,id:i.id,text:'Cluster '+m.n+(i.kind==='likely'?' · likely member':'')}}
 if(i.kind==='copy')return {l:'C',c:'#f2b84b',kind:'copy',text:i.text};
 if(i.kind==='bot')return {l:'B',c:'#ef5b5b',kind:'bot',text:'Bot'};
 return null;
}
function mkChip(w){const m=mark(w);return m?'<span class="mk'+(m.kind==='likely'?' mkL':'')+'" style="--c:'+m.c+'" title="'+esc(m.text)+'">'+m.l+'</span>':''}
function liveComposition(rows){
 if(!rows?.length)return '';
 assignMarks(rows);
 const by={copy:0,bot:0,other:0},cl=new Map();let total=0,clu=0;
 for(const r of rows){
  if(!r[3])continue;
  const v=r[4]*r[6],i=identity(r[0]);total+=v;
  if(i&&(i.kind==='cluster'||i.kind==='likely')){const c=cl.get(i.id)||{v:0,ws:new Set()};c.v+=v;c.ws.add(r[0]);cl.set(i.id,c);clu+=v}
  else by[i?i.kind:'other']+=v;
 }
 if(!total)return '';
 const pc=x=>{const p=100*x/total;return p>0&&p<1?'<1%':Math.round(p)+'%'},fake=total-by.other;
 const list=[...cl.entries()].sort((a,b)=>b[1].v-a[1].v),top=list.slice(0,6),restV=list.slice(6).reduce((n,x)=>n+x[1].v,0);
 const seg=top.map(([id,c])=>[c.v,(MK[id]||{}).c||'#8a8f98','Cluster '+(MK[id]||{}).n]);
 if(restV)seg.push([restV,'#6b6f76','Other clusters']);
 seg.push([by.copy,'#f2b84b','Copy traders'],[by.bot,'#ef5b5b','Bots'],[by.other,'#2fbf86','Independent']);
 const keys=top.map(([id,c])=>{const m=MK[id]||{n:'·',c:'#8a8f98'};return '<a class="wk" href="#op-'+id.slice(1)+'" title="Open cluster profile"><span class="mk" style="--c:'+m.c+'">'+m.n+'</span>Cluster '+m.n+'<em>'+c.ws.size+' wallet'+(c.ws.size>1?'s':'')+' · '+pc(c.v)+'</em></a>'}).join('')+
  (restV?'<span class="wk"><span class="mk" style="--c:#6b6f76">+</span>Other clusters<em>'+pc(restV)+'</em></span>':'')+
  '<span class="wk"><span class="mk" style="--c:#f2b84b">C</span>Copy traders<em>'+pc(by.copy)+'</em></span>'+
  '<span class="wk"><span class="mk" style="--c:#ef5b5b">B</span>Bots<em>'+pc(by.bot)+'</em></span>'+
  '<span class="wk"><span class="sq"></span>Independent<em>'+pc(by.other)+'</em></span>';
 return '<div class="whoIn"><div class="whoHead"><b>'+pc(fake)+'</b><span>of buy volume in this token is not independent<br><small>'+num(total)+' SOL bought · '+rows.length+' trades · clusters '+pc(clu)+'</small></span></div>'+
  '<div class="whoBar">'+seg.filter(x=>x[0]>0).map(([v,c,t])=>'<i style="width:'+100*v/total+'%;background:'+c+'" title="'+t+' '+pc(v)+'"></i>').join('')+'</div>'+
  '<div class="whoKeys">'+keys+'</div></div>';
}

// Tokens whose first minute was mostly bought by clusters, bots and copy traders.
let crSort='recent';
async function loadCrimed(){
 const box=$('crimed');if(!box)return;
 let r;try{r=await (await fetch('/crimed?sort='+(crSort==='fake'?'fake':'recent'))).json()}catch{return}
 if(!r.items?.length){box.innerHTML='';return}
 const p=x=>Math.round(100*x)+'%',ago=t=>{const s=Date.now()/1000-t;return s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':Math.round(s/86400)+' d ago'};
 box.innerHTML='<div class="crHead"><div><h2>Already analyzed tokens <span class="verified">✓ verified</span></h2><p class="dim">Every trade since launch has been matched against the wallet database. '+num(r.crimed)+' of '+num(r.total)+' tokens with real volume had more than half of their first-minute buys from clusters, bots and copy traders. Data by CoinGecko API.</p></div><div class="tabs" id="crTabs"><button data-s="recent" class="'+(crSort==='recent'?'active':'')+'">Newest</button><button data-s="fake" class="'+(crSort==='fake'?'active':'')+'">Most manipulated</button></div></div>'+
 '<div class="crList">'+r.items.map(t=>'<a class="cr" href="#ca@'+t.m+'"><div><b>'+esc(t.name)+'</b><small>'+short(t.m)+' · '+ago(t.start)+'</small></div>'+
  '<div><div class="crBar"><i style="width:'+100*t.clusters+'%;background:#f2f2f2"></i><i style="width:'+100*t.bots+'%;background:#ef5b5b"></i><i style="width:'+100*t.copy+'%;background:#f2b84b"></i><i style="width:'+100*Math.max(0,1-t.fake)+'%;background:#2fbf86"></i></div><small>clusters '+p(t.clusters)+' · bots '+p(t.bots)+' · copy '+p(t.copy)+'</small></div>'+
  '<div><span class="fk'+(t.fake>=.8?' hi':'')+'">'+p(t.fake)+'</span><small>not independent</small></div>'+
  '<div><b>'+usd(t.usd)+'</b><small>first-minute buys</small></div><div><b>'+t.buyers+'</b><small>buyers</small></div>'+
  '<div>'+(t.top?'<b class="crTop">'+p(t.topShare)+'</b><small>largest cluster</small>':'<b class="crTop">–</b><small>no single cluster</small>')+'</div></a>').join('')+'</div>';
 $('crTabs').onclick=e=>{const b=e.target.closest('[data-s]');if(b){crSort=b.dataset.s;loadCrimed()}};
}

// Why wallets are linked: shows the depth of the method without publishing the model.
function whyLinked(){
 const pts=[
  ['Timing','They enter the same tokens within seconds of each other, and not once but across many launches.'],
  ['Exits','They also sell together, often in the same few seconds.'],
  ['Sizing','Their buy sizes follow the same pattern from token to token.'],
  ['Statistics, not hunches','Each shared token is weighed against how likely a coincidence is for that token. One match never makes a cluster.'],
  ['Noise removed first','Bots and copy traders are detected and separated before any group is built, so they cannot glue unrelated wallets together.'],
  ['Tested on unseen tokens','The model is fitted on older launches and checked on newer ones. Cluster wallets co-enter again 85% of the time, random pairs 13%.']
 ];
 return '<section class="why"><div class="whyHead"><h2>Why these wallets are linked</h2><p class="dim">Each verdict is computed from the wallets\' full history across thousands of Pump.fun launches, not from this token alone.</p></div><div class="whyGrid">'+pts.map(([t,d])=>'<div><b>'+t+'</b><span>'+d+'</span></div>').join('')+'</div><p class="dim whyNote">Clusters are statistical evidence of coordinated trading, not proof of common ownership.</p></section>';
}
