function candleFlow(rows,known){
 let total=0,buy=0,sell=0;
 const wallets=new Map();
 for(const [w,,,side,price,,amount] of rows){
  const n=Math.round(price*amount*1e9);
  total+=n;
  if(!known[w])continue;
  if(side)buy+=n;else sell+=n;
  wallets.set(w,(wallets.get(w)||0)+n);
 }
 const top=[...wallets].sort((a,b)=>b[1]-a[1])[0];
 return {total:total/1e9,buy:buy/1e9,sell:sell/1e9,share:total?100*(buy+sell)/total:0,
  highlighted:2*(buy+sell)>total,count:wallets.size,top:top?.[0],weight:total&&top?100*top[1]/total:0};
}
// Over half of a candle's SOL volume from known wallets: white when it rises, gray when it falls.
const KNOWN_UP='#ffffff',KNOWN_DOWN='#6f747c';
function candlePaint(bar,flow){
 if(!flow.highlighted)return;
 const up=bar.close>bar.open||bar.close===bar.open&&flow.buy>=flow.sell;
 const color=up?KNOWN_UP:KNOWN_DOWN;
 Object.assign(bar,{color,borderColor:color,wickColor:color});
}
function footprints(plot,series,m,ticket){
 const host=$('monitorChart'),layer=document.createElement('div'),tape=$('tape');
 layer.className='fpLayer';host.append(layer);
 const panel=document.createElement('div');
 panel.id='fpPanel';panel.hidden=true;
 tape.after(panel);
 const tapeHeader=tape.previousElementSibling;
 const scale=plot.timeScale();
 let cells=new Map(),pending=false,revision=0;
 const groupIndex=new Map();
 function indexGroups(){
  groupIndex.clear();
  for(const [key,name] of names)if(key.includes(':'))for(const wallet of key.split(':')){
   if(!groupIndex.has(wallet))groupIndex.set(wallet,[]);
   groupIndex.get(wallet).push(name);
  }
 }
 const groups=w=>groupIndex.get(w)||[];
 const ident=w=>typeof identity==='function'?identity(w):null;
 const title=w=>names.get(w)||groups(w)[0]||(ident(w)?.kind==='cluster'||ident(w)?.kind==='likely'?ident(w).text:'')||short(w);
 const money=r=>num(r[4]*r[6])+' SOL';
 const color=v=>v==null?'–':'<span class="'+tone(v)+'">'+(v>0?'+':'')+pct(v)+'</span>';
 function close(){
  revision++;panel.hidden=true;tape.hidden=false;tapeHeader.style.display='';
 }
 let lookup=new Map();
 function summary(cell){
  const {flow:f,bar,time}=cell;
  const net=f.buy-f.sell;
  const other=cell.rows.reduce((d,r)=>d+(r[3]?1:-1)*r[4]*r[6],0)-net;
  const direction=bar.close>bar.open?'rises':bar.close<bar.open?'falls':'is unchanged';
  const unit=x=>x>0&&x<.01?'<0,01':num(x);
  const statement=!f.count?'No known wallet in this sample.':net===0?'Known wallets bought and sold equal amounts.':'Known wallets '+(net>0?'bought':'sold')+' net '+unit(Math.abs(net))+' SOL. Price '+direction+'.';
  return '<div class="fpSummary"><strong>'+pct(f.share)+' known</strong> · '+f.count+' / '+new Set(cell.rows.map(v=>v[0])).size+' Wallets'+
   '<div class="fpMeter"><i style="width:'+f.share+'%"></i></div>'+
   '<small>'+unit(f.buy+f.sell)+' of '+unit(f.total)+' SOL · '+cell.rows.length+' Trades</small>'+
   '<div><span class="positive">Buy '+unit(f.buy)+'</span> · <span class="negative">Sell '+unit(f.sell)+'</span> SOL</div>'+
   '<p>'+statement+' Other addresses '+(Math.abs(other)<1e-8?'balanced':(other>0?'net bought ':'net sold ')+unit(Math.abs(other))+' SOL')+'. '+(f.top?' '+esc(label(f.top))+' alone accounts for '+pct(f.weight)+' of total volume.':'')+'</p>'+
   '<small>Snapshot at click · '+date(time).slice(11)+' UTC · price '+color(100*(bar.close/bar.open-1))+'</small></div>';
 }
 function select(cell,index=0,subset=cell.rows){
  renderFlow.pin(cell.time);
  const rows=subset;index=Math.max(0,rows.indexOf(cell.rows[index]));
  if(!rows.length)return;
  const job=++revision,r=rows[index],[w,t,slot,buy,p,h,q,src]=r;
  panel.hidden=false;tape.hidden=true;tapeHeader.style.display='none';
  panel.innerHTML='<div class="row"><b>Candle · '+date(t).slice(11)+' UTC</b><button id="fpClose">Back</button></div>'+
   summary(cell)+(subset!==cell.rows?'<b>Selected level · '+(buy?'Buy':'Sell')+' · '+num(sum(rows.map(x=>x[4]*x[6])))+' SOL</b><button id="allCandle">All trades</button>':'')+'<div class="fpChoices">'+rows.map((v,i)=>'<button data-row="'+i+'" class="'+(v[3]?'positive':'negative')+(i===index?' fpActive':'')+'">'+(v[3]?'B ':'S ')+esc(title(v[0]))+' · '+money(v)+'</button>').join('')+'</div>'+
   '<h2 class="'+(buy?'positive':'negative')+'">'+(buy?'Buy':'Sell')+' · '+money(r)+'</h2>'+
   '<div>'+link(w)+' · '+txLink(h,'Solscan')+'</div><small>'+esc(src||'Swap')+' · '+num(q)+' Token</small>'+
   (groups(w).length?'<p>Groups · '+esc(groups(w).join(' / '))+'</p>':'')+
   '<h3>Previous '+(buy?'Buys':'sales')+' by this wallet</h3><div id="fpHistory">Comparing earlier tokens…</div>';
  $('fpClose').onclick=close;
  if($('allCandle'))$('allCandle').onclick=()=>select(cell);
  for(const button of panel.querySelectorAll('[data-row]'))button.onclick=()=>select(cell,cell.rows.indexOf(rows[+button.dataset.row]),rows);
  api('event-window',{m,w,b:buy?1:0,t}).then(a=>{
   if(ticket!==nav||revision!==job)return;
   $('fpHistory').innerHTML=a.events.length?
    '<small>'+a.events.length+' tokens · first observed '+(buy?'Buy':'Sell')+' per token</small>'+
    grid(['Window','Median','Up'],a.stats.map(v=>[(v.offset<0?'Before ':'After ')+Math.abs(v.offset)+' s',color(v.median),v.n?v.up+' / '+v.n:'–']))+
    '<small>Before ends at the trade. After starts at the trade. Missing observations are excluded.'+(a.limited?', last 100 earlier mints':'')+'.</small>'+
    '<details><summary>Individual tokens</summary>'+grid(['Mint','−30 s','+30 s','+60 s'],a.events.map(e=>[tokenLink(w,e.m,short(e.m)),color(e['-30']),color(e['30']),color(e['60'])]))+'</details>':
    '<p>No earlier '+(buy?'Buys':'sales')+' in archive.</p>';
  }).catch(()=>{if(ticket===nav&&revision===job)$('fpHistory').textContent='History unavailable. Restart MemeQuant.command.'});
 }
 function paint(){
  pending=false;
  if(ticket!==nav||!layer.isConnected)return;
  const width=scale.width(),height=host.clientHeight;
  const blocks=[],frag=document.createDocumentFragment();
  for(const cell of [...cells.values()].reverse()){
   const x=scale.timeToCoordinate(cell.time);
   if(x==null||x<0||x>width)continue;
   for(const side of [0,1]){
    const batch=cell.marked.filter(r=>Number(r[3])===side);
    if(!batch.length)continue;
    const c=series.priceToCoordinate(side?cell.bar.low:cell.bar.high);
    if(c==null)continue;
    const groupsBy=new Map();
    for(const r of batch){
     const mk=typeof mark==='function'?mark(r[0]):null;
     const key=mk?mk.l+mk.c:'n:'+r[0];
     const nm=names.get(r[0])||'';
     const g=groupsBy.get(key)||{mk:mk||{l:(nm||'?').slice(0,1).toUpperCase(),c:'#d7d9dd',text:nm||title(r[0])},rows:[],sol:0,ws:new Set()};
     g.rows.push(r);g.sol+=r[4]*r[6];g.ws.add(r[0]);groupsBy.set(key,g);
    }
    const list=[...groupsBy.values()].sort((a,b)=>b.sol-a.sol).slice(0,3);
    list.forEach((g,k)=>{
     const size=Math.round(Math.min(24,15+Math.log2(1+g.sol)*2.2));
     const y=Math.round(Math.max(10,Math.min(height-30,c+(side?1:-1)*(size/2+6+k*(size+3)))));
     if(blocks.some(([a,b,r])=>Math.abs(a-x)<(r+size)/2&&Math.abs(b-y)<(r+size)/2))return;
     const button=document.createElement('button');
     button.className='fpMk '+(side?'mkBuy':'mkSell')+(g.mk.kind==='likely'?' mkL':'');
     button.style.setProperty('--c',g.mk.c);button.style.setProperty('--s',size+'px');
     button.textContent=g.mk.l;
     const solTxt=g.sol>=10?Math.round(g.sol):g.sol>=1?g.sol.toFixed(1):g.sol>=.01?g.sol.toFixed(2):'<0.01';
     button.title=(side?'Buy':'Sell')+' · '+g.mk.text+' · '+g.ws.size+' wallet'+(g.ws.size>1?'s':'')+' · '+solTxt+' SOL';
     button.setAttribute('aria-label',button.title);
     button.style.left=x+'px';button.style.top=y+'px';
     button.onclick=()=>select(cell,cell.rows.indexOf(g.rows[0]));
     blocks.push([x,y,size]);frag.append(button);
    });
   }
  }
  layer.replaceChildren(frag);
 }
 function schedule(){if(!pending){pending=true;requestAnimationFrame(paint)}}
 scale.subscribeVisibleLogicalRangeChange(schedule);
 scale.subscribeSizeChange(schedule);
 plot.subscribeClick(e=>{if(cells.has(e.time))select(cells.get(e.time))});
 host.addEventListener('pointermove',e=>{if(e.buttons)schedule()});
 host.addEventListener('pointerup',schedule);
 const renderFlow=flowView(host,select,title,plot);
 host.addEventListener('mq-reset',close);
 let feed=[];
 tape.onclick=e=>{const b=e.target.closest('[data-swap]');if(b){const r=feed[+b.dataset.swap],cell=lookup.get(r);if(cell)select(cell,cell.rows.indexOf(r))}};
 return function(a,bars,step,chosen,filtered,flows){
  indexGroups();
  lookup=new Map();
  cells=new Map();
  const mode=$('dots').value;
  for(const row of a.rows){
   const [w,t]=row,time=t-t%step;

   if(!cells.has(time))cells.set(time,{time,bar:bars.get(time),flow:flows.get(time),rows:[],marked:[]});
   const cell=cells.get(time);cell.rows.push(row);lookup.set(row,cell);
   const tagged=names.has(w)||groups(w).length||['cluster','likely','copy'].includes(ident(w)?.kind);
   if(chosen?chosen===w:mode!=='off'&&(mode==='known'?a.known[w]:mode==='smart'?tagged:a.known[w]&&(names.has(w)||groups(w).length)))cell.marked.push(row);
  }
  const score=r=>(names.has(r[0])||groups(r[0]).length?1e10:ident(r[0])?.kind==='cluster'?1e9:a.known[r[0]]?1e8:0)+r[4]*r[6];
  for(const c of cells.values()){
   c.marked.sort((x,y)=>score(y)-score(x));c.rows.sort((x,y)=>score(y)-score(x));
  }
  if(typeof assignMarks==='function')assignMarks(a.rows);
  renderFlow(cells,a,step);
  feed=filtered.slice(-32).reverse();
  tape.innerHTML=grid(['Time','Wallet','SOL'],feed.map((r,i)=>[date(r[1]).slice(11,19),'<button class="fpTrade" data-swap="'+i+'">'+esc(names.get(r[0])||short(r[0]))+'</button>'+(typeof mkChip==='function'?mkChip(r[0]):''),'<span class="side '+(r[3]?'buy':'sell')+'">'+(r[3]?'B':'S')+'</span> '+num(r[4]*r[6])]));
  schedule();
 };
}
function connectCandles(bars,step,bridge=false){
 let prior;
 for(const bar of [...bars.values()].sort((a,b)=>a.time-b.time)){
  // TradingView compresses missing buckets. Preserve the observed open for inspection.
  if(prior&&bar.time-prior.time>step){
   bar.gapSeconds=bar.time-prior.time-step;
   bar.firstTrade=bar.open;
  }
  if(prior&&(bar.time-prior.time===step||bridge)){
   bar.open=prior.close;
   bar.high=Math.max(bar.high,bar.open);bar.low=Math.min(bar.low,bar.open);
  }
  prior=bar;
 }
}
function levelFlow(cells,factor,levels){
 const hi=Math.max(...cells.map(c=>c.bar.high)),lo=Math.min(...cells.map(c=>c.bar.low));
 const range=Math.max(hi-lo,hi*.0001,1e-14),tick=range/(levels-1);
 const band=v=>Math.max(0,Math.min(levels-1,Math.round((hi-v)/tick)));
 const profile=Array(levels).fill(0);
 let peak=0;
 const columns=cells.map(c=>{
  const bands=Array.from({length:levels},()=>[[],[]]);
  let delta=0;
  for(const r of c.rows){
   const i=band(r[4]*factor),n=r[4]*r[6];
   bands[i][+r[3]].push(r);profile[i]+=n;delta+=r[3]?n:-n;
  }
  const sizes=bands.map(b=>b.map(side=>side.reduce((n,r)=>n+r[4]*r[6],0)));
  peak=Math.max(peak,...sizes.flat());
  return {c,bands,sizes,delta};
 });
 return {columns,profile,peak,tick,hi};
}
function flowView(host,select,title,plot){
 const wrap=document.createElement('div');wrap.id='ofView';$('barInfo').after(wrap);
 wrap.innerHTML='<div class="ofTools"><b>Order flow · SOL</b><span><em>Sell</em> │ <i>Buy</i></span><button id="ofBack">←</button><button id="ofNext">→</button><button id="ofNow">Current</button></div><div id="ofFlow" style="padding:10px 0 2px"></div><div id="ofGrid"></div><small id="ofRead"></small>';
 const toggle=document.createElement('select');toggle.id='ofToggle';toggle.setAttribute('aria-label','Chart view');
 toggle.innerHTML='<option value="both">Chart + order flow</option><option value="chart">Chart only</option><option value="flow">Order flow only</option>';
 const range=document.createElement('div');range.className='ofRange';host.append(range);
 const cursor=document.createElement('div');cursor.className='ofCursor';host.append(cursor);
 const scale=plot.timeScale();
 let shown=[],pinned=null,hover=null;
 function highlight(){
  const both=toggle.value==='both',focus=hover??pinned;
  for(const col of wrap.querySelectorAll('[data-candle]'))col.classList.toggle('ofSelected',Number(col.dataset.candle)===focus);
  range.hidden=cursor.hidden=true;
  if(!both||!shown.length||!host.isConnected)return;
  const x=scale.timeToCoordinate(shown[0].time),z=scale.timeToCoordinate(shown.at(-1).time);
  if(x==null||z==null)return;
  const gap=scale.options().barSpacing/2;
  const left=Math.max(0,x-gap),right=Math.min(scale.width(),z+gap);
  if(right>left){range.hidden=false;range.style.left=left+'px';range.style.width=(right-left)+'px'}
  const c=focus==null?null:scale.timeToCoordinate(focus);
  if(c!=null&&c>=0&&c<=scale.width()){cursor.hidden=false;cursor.style.left=c+'px'}
 }
 scale.subscribeVisibleLogicalRangeChange(highlight);
 plot.subscribeCrosshairMove(e=>{hover=e.time??null;highlight()});
 wrap.onpointerover=e=>{const el=e.target.closest('[data-candle]');hover=el?Number(el.dataset.candle):null;highlight()};
 wrap.onpointerleave=()=>{hover=null;highlight()};
 $('watchStep').before(toggle);
 let active=true,anchor=null,data=[],factor=1,step=5,known={},limit=7;
 const observer=new ResizeObserver(()=>{if(wrap.isConnected&&active)render()});
 observer.observe(wrap);
 host.mqCleanup=()=>observer.disconnect();
 const fmt=v=>Math.abs(v)<1e-9?'0':Math.abs(v)<.005&&v!==0?(v<0?'−‹.01':'‹.01'):num(v);
 const val=v=>'<span class="'+tone(v)+'">'+(v>0?'+':'')+fmt(v)+'</span>';
 function render(){
  if(!active||!wrap.isConnected)return;
  const grid=$('ofGrid');
  if(!data.length){grid.textContent='Waiting for trades…';return}
  limit=Math.max(2,Math.min(14,Math.floor(((wrap.clientWidth||850)-140)/114)));
  let end=anchor==null?data.length:data.findIndex(c=>c.time>anchor);
  if(end<0)end=data.length;
  end=Math.min(data.length,Math.max(limit,end));
  shown=data.slice(Math.max(0,end-limit),end);
  $('ofBack').disabled=end<=limit;$('ofNext').disabled=end===data.length;
  $('ofNow').textContent=anchor==null?'Current':'Jump to last trade';
  const compact=toggle.value==='both';
  const levels=compact?7:16,{columns,profile,peak,tick,hi}=levelFlow(shown,factor,levels);
  const max=Math.max(...profile),poc=profile.indexOf(max);
  const axis=v=>factor===1?v.toPrecision(4):v.toLocaleString('en-US',{maximumFractionDigits:tick<1?2:0});
  const price=v=>6+12+24*(hi-v)/tick;
  const clicks=[];
  function button(c,rows,html,style,cls,hint){
   const id=clicks.push(()=>select(c,c.rows.indexOf(rows[0]),rows))-1;
   return '<button data-order="'+id+'" class="'+cls+'" style="'+style+'" title="'+esc(hint)+'">'+html+'</button>';
  }
  const out=columns.map(({c,bands,sizes,delta},j)=>{
   const b=c.bar,paint=b.color||(b.close>b.open?'#62d7ab':b.close<b.open?'#f17e88':'#999');
   const gap=j&&c.time-shown[j-1].time>step;
   const body='background:'+paint+';top:'+price(Math.max(b.open,b.close))+'px;height:'+Math.max(2,price(b.low)-price(b.high))+'px';
   const rect='background:'+paint+';top:'+price(Math.max(b.open,b.close))+'px;height:'+Math.max(2,Math.abs(price(b.open)-price(b.close)))+'px';
   let tags='';
   bands.forEach((sides,i)=>sides.forEach((trades,k)=>{
    if(!trades.length)return;
    const size=sizes[i][k],alpha=.14+.67*Math.sqrt(size/peak);
    const style='top:'+(7+i*24)+'px;background:rgba('+(k?'14,151,108':'201,57,79')+','+alpha+')';
    tags+=button(c,trades,fmt(size),style,'ofQty '+(k?'buy':'sell')+(trades.some(r=>known[r[0]])?' identified':''),(k?'Buy':'Sell')+' · '+trades.map(r=>title(r[0])).join(', '));
   }));
   return '<div class="ofCol" data-candle="'+c.time+'">'+button(c,c.rows,(gap?'… ':'')+date(c.time).slice(11),'','ofTime','Entire candle')+'<div class="ofPlot"><div class="ofWick" style="'+body+';top:'+price(b.high)+'px"></div>'+button(c,c.rows,'',rect,'ofBody','Entire candle')+tags+'</div>'+
    button(c,c.rows,val(delta)+'<br>'+val(c.flow.buy-c.flow.sell)+'<br><b>'+Math.round(c.flow.share)+' %</b>','','ofTotals','All trades and wallets')+'</div>';
  });
  const labels=profile.map((n,i)=>'<div class="ofAxis '+(i===poc?'ofPoc':'')+'"><i style="width:'+100*n/max+'%"></i><span>'+axis(hi-i*tick)+'</span></div>').join('');
  grid.style.gridTemplateColumns='104px repeat('+shown.length+', minmax(108px,1fr))';
  grid.innerHTML='<div><div class="ofTime">Profile</div><div class="ofPlot">'+labels+'</div><div class="ofTotals">Δ all<br>Δ known<br>Known</div></div>'+out.join('');
  highlight();
  grid.onclick=e=>{const btn=e.target.closest('[data-order]');if(btn)clicks[+btn.dataset.order]()};
  const totalDelta=columns.reduce((v,col)=>v+col.delta,0);
  const knownDelta=columns.reduce((v,{c})=>v+c.flow.buy-c.flow.sell,0);
  const others=totalDelta-knownDelta;
  $('ofFlow').innerHTML=(anchor==null?'Latest ':'Pinned · ')+shown.length+' candles · known '+val(knownDelta)+' SOL · other '+val(others)+' SOL'+(knownDelta*others<-.00001?' · opposing net flow':'');
  $('ofRead').textContent='Highest volume near '+axis(hi-poc*tick)+' · '+num(max)+' SOL. Δ = buys − sells. Underlined values include known wallets. Click a number for details.';
 }
 function mode(){
  active=toggle.value!=='chart';
  const only=toggle.value==='flow';
  host.classList.toggle('ofCompact',toggle.value==='both');
  wrap.classList.toggle('ofCompact',toggle.value==='both');
  host.style.display=only?'none':'block';wrap.hidden=!active;
  for(const id of ['snapLive','dots','barInfo'])$(id).hidden=only;
  if(active)render();
  if(!only)requestAnimationFrame(()=>{if(host.isConnected&&watchPlot===plot){plot.resize(host.clientWidth,host.clientHeight);highlight()}});
 }
 toggle.onchange=mode;
 function jump(time){
  if(toggle.value==='flow')return;
  const i=data.findIndex(c=>c.time===time);
  if(i<0)return;
  const v=scale.getVisibleLogicalRange();
  if(v&&(i<v.from+1||i>v.to-1)){
   const size=Math.max(10,v.to-v.from);
   scale.setVisibleLogicalRange({from:i-size*.65,to:i+size*.35});
  }
 }
 function pin(time){
  if(pinned===time&&shown.some(c=>c.time===time))return;
  pinned=time;
  if(!shown.some(c=>c.time===time)){
   const i=data.findIndex(c=>c.time===time);
   if(i>=0)anchor=data[Math.min(data.length-1,i+Math.floor(limit/2))].time;
  }else if(anchor==null)anchor=shown.at(-1).time;
  host.dispatchEvent(new Event('mq-freeze'));
  render();jump(time);highlight();
 }
 function page(dir){
  const i=data.findIndex(c=>c.time===shown.at(-1)?.time);
  const target=Math.min(data.length-1,Math.max(limit-1,i+dir*limit));
  if(!data[target])return;
  pinned=null;anchor=data[target].time;
  host.dispatchEvent(new Event('mq-freeze'));render();jump(anchor);
 }
 $('ofBack').onclick=()=>page(-1);
 $('ofNext').onclick=()=>page(1);
 $('ofNow').onclick=()=>$('snapLive').click();
 $('snapLive').addEventListener('click',()=>{anchor=pinned=hover=null;render()});
 mode();
 function update(cells,a,interval){
  if(step!==interval){anchor=pinned=hover=null;host.dispatchEvent(new Event('mq-reset'))}
  step=interval;known=a.known;factor=a.total&&a.fx?a.total*a.fx:1;
  data=[...cells.values()].sort((x,y)=>x.time-y.time);
  if(anchor!=null&&data.length&&anchor<data[0].time)anchor=pinned=null;
  render();
 }
 update.pin=pin;
 return update;
}
