'use strict';
const storageKey='memequant.labels.v1';
let names=new Map();
try{names=new Map(JSON.parse(localStorage.getItem(storageKey)||'[]'))}catch{}
const keyFor=c=>c.ws.join(':'), titleFor=c=>names.get(keyFor(c))||c.title, label=w=>names.get(w)||short(w);
function saveNames(){
 try{localStorage.setItem(storageKey,JSON.stringify([...names]));return 'Lokal gespeichert'}
 catch{return 'Nur in dieser Sitzung gespeichert. Bitte Namen exportieren.'}
}
const $=id=>document.getElementById(id), S=D.summary,P=D.positions,M=D.markets,
 esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
 short=w=>w.slice(0,6)+'…'+w.slice(-4), date=t=>new Date(t*1000).toISOString().slice(0,19).replace('T',' '),
 fmt=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2}), num=x=>x==null?'–':fmt.format(x),
 usd=x=>x==null?'–':num(x)+' $',pct=x=>x==null?'–':num(x)+' %',
 dur=x=>x==null?'–':(x<0?'−':'')+(Math.abs(x)<60?num(Math.abs(x))+' s':Math.abs(x)<3600?num(Math.abs(x)/60)+' min':num(Math.abs(x)/3600)+' h'),
 sum=a=>a.reduce((x,y)=>x+y,0),tone=x=>x>0?'positive':x<0?'negative':'',
 put=(id,v)=>$(id).innerHTML=v,stats=o=>Object.entries(o).map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join(''),
 link=w=>'<a title="'+esc(w)+'" href="#'+encodeURIComponent(w)+'">'+esc(label(w))+'</a>',
 big=w=>S[w].typical>=250,tiny=w=>S[w].typical<50,
 matches=(m,q)=>m.toLowerCase().includes(q)||M[m].name.toLowerCase().includes(q);
function make(ws,id){
 const multi=ws.length>1,all=ws.flatMap(w=>Object.values(P[w])),ms=[...new Set(ws.flatMap(w=>Object.keys(P[w])))],
 closed=all.filter(p=>p.source==='Saldo').sort((a,b)=>a.rows.at(-1)[0]-b.rows.at(-1)[0]),
 shared=multi?ms.filter(m=>ws.every(w=>P[w][m])).length:D.peers[ws[0]]?.[0]?.[1]||0,
 large=ws.filter(big).length,small=ws.filter(tiny).length;
 return {ws,id,ms,multi,closed,shared,n:ms.length,total:all.length,rank:closed.length?sum(closed.map(p=>p.pnl)):null,
 volume:sum(ws.map(w=>S[w].usd)),provider:multi?null:S[ws[0]].provider,large,small,onlysmall:small===ws.length,mixed:large&&small,whales:large>=2,
 title:multi?'Gruppe '+String(id.slice(1)).padStart(3,'0'):short(ws[0])};
}
const cards=[...Object.keys(S).map(w=>make([w],w)),...D.groups.map((g,i)=>make(g,'~'+(i+1)))],
 lookup=new Map(cards.map(c=>[c.id,c]));
const batch=D.test,newMints=new Set(batch?.new),fresh=new Set(batch?.fresh);
let cohort=0;
const repeats=(batch?.matches||[]).map(r=>{
 const c=make(r.ws,'!'+r.id);
 c.title='Altgruppe '+r.id;c.check=r;c.fast=r.fast;
 c.testTotal=c.ms.filter(m=>newMints.has(m)).length;
 lookup.set(c.id,c);return c;
});
if(batch){
 $('testPanel').hidden=false;
 $('testStats').textContent=batch.new.length+' neue Tokens · '+num(fresh.size)+' neue und '+num(batch.repeat)+' bekannte Käufer. Von '+batch.groups+' bisherigen Gruppen waren bei '+batch.eligible+' alle Mitglieder aktiv. '+repeats.length+' kauften mindestens einen gemeinsamen Token, '+repeats.filter(c=>c.check.ms.length>=3).length+' mindestens drei.';
 [...$('cohort').children].forEach((b,i)=>b.onclick=()=>{
 cohort=i;type=0;$('types').hidden=i!==0;
 [...$('types').children].forEach((el,j)=>el.classList.toggle('active',j===0));
 [...$('cohort').children].forEach(el=>el.classList.toggle('active',el===b));
 $('search').value='';$('size').value='';$('sort').value=i===2?'shared':'rank';
 $('sort').querySelector('[value=fast]').hidden=i!==2;
 $('sort').querySelector('[value=provider]').disabled=i===2;
 render();
 });
}
let page=0,type=0,current,mint,chart,visible,interval;
$('range').textContent='Pump.fun  /  '+D.times.map(x=>date(x).slice(0,10)).join(' — ')+' UTC  ·  Stichprobe mit unterschiedlicher Abdeckung';
put('totals',stats({'Gekaufte Tokens':num(new Set(cards.flatMap(c=>c.ms)).size),'Swaps':num(D.count),'Käufer':num(Object.keys(S).length),'Gruppen':D.groups.length,'Groß + klein':cards.filter(c=>c.mixed).length,'Mehrere große':cards.filter(c=>c.whales).length}));
function card(c){
 const v=$('sort').value==='provider',x=v?c.provider:c.rank,seq=c.closed.slice(-24),max=Math.max(.01,...seq.map(p=>Math.abs(p.pnl))),
 bars=seq.map((p,i)=>{const h=Math.max(1,23*Math.abs(p.pnl)/max);return '<rect x="'+(5*i)+'" y="'+(p.pnl>=0?26-h:26)+'" width="4" height="'+h+'" fill="'+(p.pnl>=0?'#abe3cb':'#f1aa9f')+'"/>'}).join('');
 return '<button class="card" data-id="'+esc(c.id)+'"><div class="identity"><span class="ident">'+Array.from({length:25},(_,i)=>'<i class="'+(c.ws[0].charCodeAt(i)%2?'off':'')+'"></i>').join('')+'</span><strong>'+esc(titleFor(c))+'</strong><small style="margin-left:auto">'+(c.multi?c.ws.length+' Wallets':'Einzeln')+' ↗</small></div><div class="row"><div><small>'+(v?'Solana-PnL · CG':'Handelssaldo · '+c.closed.length+'/'+c.total)+'</small><div class="money '+tone(x)+'">'+usd(x)+'</div></div><svg viewBox="0 0 120 52"><path d="M0 26H120" stroke="#484848"/>'+bars+'</svg></div><div class="grid">'+
 ['Tokens','Gemeinsam'+(c.multi?'':' max.'),'Kaufvolumen'].map((k,i)=>'<div><small>'+k+'</small><span class="metric">'+[c.n,c.shared,usd(c.volume)][i]+'</span></div>').join('')+'</div><small>'+(c.check?c.check.ms.length+'/'+c.testTotal+' neue gemeinsam · '+c.check.fast+' innerhalb 5 s<br>':'')+(c.multi?c.large+' groß · '+c.small+' klein · '+(c.ws.length-c.large-c.small)+' mittel':(D.peers[c.id]||[]).length+' Bezüge · Ø Kauf '+usd(S[c.id].size))+'</small><div class="sub">'+(c.multi?c.ws:(D.peers[c.id]||[]).map(r=>r[0])).slice(0,3).map(w=>'<span class="pill">'+esc(label(w))+'</span>').join('')+'</div></button>';
}
function render(reset=true){
 if(reset) page=0;
 const q=$('search').value.toLowerCase().trim(),k=$('sort').value,s=$('size').value,
 rows=(cohort===2?repeats:cards).filter(c=>(cohort!==1||fresh.has(c.id))&&(!type||type===1+Number(c.multi))&&(!s||c[s==='small'?'onlysmall':s])&&(k!=='provider'||c.provider!=null)&&(!q||titleFor(c).toLowerCase().includes(q)||c.ws.some(w=>label(w).toLowerCase().includes(q))||c.ws.some(w=>w.toLowerCase().includes(q))||c.ms.some(m=>matches(m,q))))
 .sort((a,b)=> (cohort===2&&k==='shared'?(b.check.ms.length-a.check.ms.length||b.check.fast-a.check.fast):0)||(b[k]??-Infinity)-(a[k]??-Infinity)||b.shared-a.shared||b.n-a.n);
 $( 'count').textContent=num(rows.length)+' Karten · '+(k==='provider'?'Nur Einzeladressen mit CG-Profil':'Saldo aus geschlossenen Positionen · Abdeckung je Karte');
 put('cards',rows.slice(page*24,page*24+24).map(card).join('')||'<p>Keine passenden Karten.</p>');
 $('page').textContent=(page+1)+' / '+Math.max(1,Math.ceil(rows.length/24));
 $('prev').disabled=!page;$('next').disabled=(page+1)*24>=rows.length;
}
for(const k of ['search','size','sort'])$(k).oninput=()=>render();
[...$('types').children].forEach((el,i)=>el.onclick=()=>{
 type=i;if(i===2&&$('sort').value==='provider')$('sort').value='shared';
 [...$('types').children].forEach(b=>b.classList.toggle('active',b===el));render();
});
for(const k of ['prev','next'])$(k).onclick=()=>{page+=k==='prev'?-1:1;render(false);window.scrollTo(0,0)};
$('cards').onclick=e=>{const el=e.target.closest('button');if(el)location.hash=el.dataset.id};
$('goBack').onclick=()=>location.hash='';
const cell=arr=>'<tr>'+arr.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
let peers=[],tokens=[];
function route(){
 current=lookup.get(location.hash.slice(1));$('home').hidden=!!current;$('detail').hidden=!current;
 chart?.remove();chart=null;window.scrollTo(0,0);
 if(!current)return;
 const c=current,ws=c.ws;
 $('heading').textContent=titleFor(c);
 $('alias').value=names.get(keyFor(c))||'';$('status').textContent='';
 put('subtitle','<div class="labels address">'+(c.multi?ws.map(link).join(' '):esc(ws[0]))+'</div>');
 put('details',stats({'Handelssaldo':usd(c.rank),'Geschlossen':c.closed.length+' / '+c.total,'Kaufvolumen':usd(c.volume),'Tokens':c.n,[c.multi?'Gemeinsam':'Max. gemeinsam']:c.shared}));
 if(c.check){
 const prior=c.ms.length-c.testTotal,joint=c.shared-c.check.ms.length;

 $('subtitle').insertAdjacentHTML('beforeend','<p>Gemeinsam / von mindestens einem Mitglied gekauft · bisher '+joint+'/'+prior+' · neue Tokens '+c.check.ms.length+'/'+c.testTotal+' · davon '+c.fast+' innerhalb von 5 s. Δ zeigt den Zeitabstand der ersten sichtbaren Käufe.</p>');
 }
 const rel=new Map();
 for(const w of ws)for(const [p,n,f,j,l] of D.peers[w]||[])if(!ws.includes(p)&&(!rel.has(p)||rel.get(p).n<n))rel.set(p,{p,w,n,f,j,l});
 peers=[...rel.values()].sort((a,b)=>b.n-a.n||b.f-a.f);
 put('peers',peers.map(({p,w,n,f,j,l},i)=>cell([link(p),link(w),n,pct(j*100),f,dur(l),usd(S[p].size),'<button data-peer="'+i+'">Chart ↗</button>'])).join('')||'<tr><td>Keine weiteren Paare mit mindestens drei gemeinsamen Tokens.</td></tr>');
 tokens=c.ms.map(m=>{
 const ps=ws.map(w=>P[w][m]).filter(Boolean),vals=ps.filter(p=>p.source==='Saldo'),single=ps.length===1;
 const times=ps.map(p=>p.first);
 return {m,span:Math.max(...times)-Math.min(...times),n:ps.length,t:Math.max(...ps.map(p=>p.first)),pnl:single?ps[0].pnl:vals.length?sum(vals.map(p=>p.pnl)):null,src:single?ps[0].source:vals.length?'Saldo '+vals.length+'/'+ps.length:null,related:peers.filter(r=>P[r.p][m]).length};
 }).sort((a,b)=>b.n-a.n||(c.check?a.span-b.span:0)||b.related-a.related||b.t-a.t);
 $('joint').checked=!!c.check;$('newOnly').checked=!!c.check;$('tokenSearch').value='';
 select((c.check?tokens.find(t=>c.check.ms.includes(t.m)):tokens[0]).m);
}
function list(){
 const q=$('tokenSearch').value.toLowerCase().trim(),items=tokens.filter(t=>(!$('newOnly').checked||newMints.has(t.m))&&matches(t.m,q)&&(!$('joint').checked||(current.multi?t.n===current.ws.length:t.related)));
 $('mintCount').textContent=items.length+' / '+tokens.length;
 put('tokens',items.map(t=>'<button class="token '+(t.m===mint?'selected':'')+'" data-m="'+esc(t.m)+'"><div class="row"><b>'+esc(M[t.m].name)+'</b><span class="num '+tone(t.pnl)+'">'+usd(t.pnl)+'</span></div><small>'+esc(short(t.m))+' · '+(current.multi?t.n+'/'+current.ws.length+' dabei'+(t.n>1?' · Δ '+dur(t.span):''):t.related+' Bezüge')+' · '+(t.src||'offen / k. A.')+'</small></button>').join('')||'<p>Keine Treffer</p>');
}
$('newOnly').onchange=list;$('tokenSearch').oninput=list;$('joint').onchange=list;
$('tokens').onclick=e=>{const b=e.target.closest('button');if(b)select(b.dataset.m)};
$('peers').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const {p,w}=peers[b.dataset.peer];
 const best=tokens.filter(t=>P[p][t.m]&&P[w][t.m]).sort((a,b)=>Math.abs(P[p][a.m].first-P[w][a.m].first)-Math.abs(P[p][b.m].first-P[w][b.m].first))[0];
 $('newOnly').checked=false;$('joint').checked=false;$('tokenSearch').value='';select(best.m,p);$('tokenTitle').scrollIntoView?.();
};
let active=[];
const colors=['#fff','#87caff','#edc68e','#cab4ff','#91e1ca','#ef93b2'],letter=i=>String.fromCharCode(65+i),color=i=>colors[i%colors.length];
function select(m,p){
 mint=m;interval=M[m].step;list();
 active=[...current.ws.filter(w=>P[w][m]),...new Set([p,...peers.map(r=>r.p)].filter(w=>w&&P[w][m]))].slice(0,current.ws.filter(w=>P[w][m]).length+3);
 visible=new Set(active);
 put('tokenTitle',esc(M[m].name)+' / '+(M[m].basis?.includes('FDV')?'FDV':'MC')+' ≈ USD  <a target="_blank" rel="noopener" href="https://solscan.io/token/'+encodeURIComponent(m)+'">'+esc(short(m))+' ↗</a>');
 put('metrics',[...new Set([...active,...current.ws])].map(w=>{const s=S[w];return cell([(active.includes(w)?letter(active.indexOf(w))+' · ':'')+link(w),s.n,usd(s.size),dur(s.entry),dur(s.exit),pct(s.share),pct(s.change),usd(s.provider)])}).join(''));
 draw();
}
$('markerList').onclick=e=>{const b=e.target.closest('button');if(b){const w=active[b.dataset.i];if(visible.has(w))visible.delete(w);else visible.add(w);draw()}};
$('intervals').onclick=e=>{if(e.target.dataset.step){interval=Number(e.target.dataset.step);draw()}};
function draw(){
 chart?.remove();chart=null;
 const m=M[mint],events=active.flatMap((w,i)=>visible.has(w)?P[w][mint].rows.map(([t,b,u,v,h])=>({w,i,t,b,u,v,h})):[]).sort((a,b)=>a.t-b.t);
 put('markerList',active.map((w,i)=>'<button data-i="'+i+'" class="'+(visible.has(w)?'':'mute')+'" style="color:'+color(i)+'">'+letter(i)+' · '+esc(label(w))+(current.ws.includes(w)?'':' ↗')+'</button>').join(''));
 put('intervals',m.bars.length?[...new Set([m.step,60,300])].map(n=>'<button data-step="'+n+'" class="'+(interval===n?'active':'')+'">'+(n===1?'1s':n/60+'m')+'</button>').join(''):'');
 const supply=m.supply,kind=m.basis?.includes('FDV')?'FDV':'MC';
 const bars=new Map(),bucket=t=>t-t%interval;
 for(const [t,o,h,l,c] of m.bars){
 const time=bucket(t),a=bars.get(time);
 if(a){a.high=Math.max(a.high,h);a.low=Math.min(a.low,l);a.close=c}
 else bars.set(time,{time,open:o,high:h,low:l,close:c});
 }
 const candles=events.length?events.some(e=>bars.has(bucket(e.t))):bars.size>0;
 if(!candles){bars.clear();for(const e of events)if(e.v>0)bars.set(e.t,{time:e.t,value:e.v})}
 const grouped=new Map();
 for(const e of events){
 const time=candles?bucket(e.t):e.t;
 if(!bars.has(time))continue;
 const key=[time,e.b,e.i].join('/');
 if(grouped.has(key)){grouped.get(key).count++;continue}
 grouped.set(key,{count:1,time,position:e.b?'belowBar':'aboveBar',shape:e.b?'arrowUp':'arrowDown',color:color(e.i),text:letter(e.i)});
 }
 if(supply){
 for(const bar of bars.values())for(const k of (candles?['open','high','low','close']:['value']))bar[k]*=supply;
 }else{bars.clear();grouped.clear()}
 const markers=[...grouped.values()].map(({count,...mark})=>({...mark,text:mark.text+(count>1?' ×'+count:'')}));
 $('chartInfo').textContent=!supply?'Supply fehlt · keine MC verfügbar':kind+' ≈ '+m.basis+' vom '+date(m.asof).slice(0,10)+' · '+(candles?'OHLC · '+bars.size+' Kerzen':'Keine passenden Kerzen · letzter sichtbarer Wert je Sekunde')+' · '+sum([...grouped.values()].map(g=>g.count))+'/'+events.length+' Trades zugeordnet';
 $('markerInfo').textContent='↑ Kauf   ↓ Verkauf   ·   ↗ bis zu drei weitere korrelierte Käufer · Klick blendet Marker aus';
 $('tradeNote').textContent=events.length+' sichtbare Trades · Ergebnis je Wallet und Token, nicht je Trade';
 put('trades',events.map(({w,i,t,b,u,v,h})=>{const pos=P[w][mint];return cell([date(t),letter(i)+' '+link(w),b?'↑ Kauf':'↓ Verkauf',usd(u),v&&supply?usd(v*supply):'–',usd(pos.pnl)+' '+(pos.source||''),'<a target="_blank" rel="noopener" href="https://solscan.io/tx/'+encodeURIComponent(h)+'">Solscan ↗</a>'])}).join(''));
 if(!bars.size){$('chart').textContent='Keine Bewertungsdaten für diese Auswahl';return}
 put('chart','');
 const L=LightweightCharts;
 chart=L.createChart($('chart'),{autoSize:true,layout:{background:{color:'#121212'},textColor:'#aaa'},grid:{vertLines:{color:'#242424'},horzLines:{color:'#242424'}},timeScale:{timeVisible:true,secondsVisible:true}});
 const series=chart.addSeries(candles?L.CandlestickSeries:L.LineSeries,{priceFormat:{type:'custom',minMove:0.01,formatter:v=>usd(v)},lineVisible:false,pointMarkersVisible:true,color:'#aaa',upColor:'#8dbbad',downColor:'#cb8980',borderVisible:false,wickUpColor:'#8dbbad',wickDownColor:'#cb8980'});
 series.setData([...bars.values()]);L.createSeriesMarkers(series,markers);chart.timeScale().fitContent();
}
function rename(value){
 const key=keyFor(current),name=value.trim();
 if(name)names.set(key,name);else names.delete(key);
 const note=saveNames(),selected=mint;render(false);route();select(selected);$('status').textContent=note;
}
$('rename').onsubmit=e=>{e.preventDefault();rename($('alias').value)};
$('clearName').onclick=()=>rename('');
$('backup').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify([...names])],{type:'application/json'}));
 a.download='MemeQuant-Namen.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('restore').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 try{
 const arr=JSON.parse(await e.target.files[0].text());
 if(!Array.isArray(arr)||!arr.every(r=>Array.isArray(r)&&r.length===2&&typeof r[0]==='string'&&r[0].split(':').every(w=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w))&&typeof r[1]==='string'&&r[1].length<=60))throw Error();
 for(const [k,v] of arr)names.set(k,v);
 const note=saveNames();render();route();alert(arr.length+' Namen importiert. '+note);
 }catch{alert('Ungültige Namensdatei.')}finally{e.target.value=''}
};
window.onhashchange=route;render();route();
