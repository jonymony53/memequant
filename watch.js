let watchTimer,watchPlot,lastAxiom='';
const watchMint=m=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m);
function bridgeState(){
 const data=document.documentElement.dataset;
 const badge=$('bridgeState');
 if(!badge)return;
 badge.textContent=data.mqBridge==='1.1'?(data.mqMint?'Axiom · '+short(data.mqMint):'Axiom · ready'):data.mqBridge?'Axiom · update extension':'Axiom · disconnected';
 if(data.mqBridge&&$('bridgeNote'))$('bridgeNote').textContent=data.mqMint?'':'Open any token on axiom.trade.';
}
document.querySelector('header a[href="#watch"]').insertAdjacentHTML('afterend','<small id="bridgeState"></small>');
document.addEventListener('mq-ready',bridgeState);
bridgeState();
document.addEventListener('mq-chart',e=>{
 bridgeState();
 const m=e.detail;
 if(!watchMint(m)||m===lastAxiom)return;
 lastAxiom=m;
 if(location.hash!=='#watch@'+m)location.hash='watch@'+m;
});
function stopWatch(){
 clearTimeout(watchTimer);$('monitorChart')?.mqCleanup?.();watchPlot?.remove();watchPlot=null;$('watch').hidden=true;
}
function watchView(m,ticket,replay=null){
 const box=$('watch');box.hidden=false;
 if(!m&&lastAxiom){location.hash='watch@'+lastAxiom;return}
 const ready=!!document.documentElement.dataset.mqBridge;
 box.innerHTML='<div class="row"><h1 id="watchTitle">Axiom Live</h1><span id="watchStatus"></span><a href="#">Back to overview</a></div>'+
 '<p id="bridgeNote">'+(ready?(m?'':'Extension connected · open any token on axiom.trade.'):'Extension not detected. <a href="/extension.zip" download>Download it</a>, unzip, then load the folder via chrome://extensions or brave://extensions (developer mode → Load unpacked). Reload this tab and Axiom.')+'</p>'+
 '<form class="row" id="watchForm"><input style="flex:1;min-width:0" id="watchMint" required placeholder="Track Solana mint manually" spellcheck="false"><button>Open live</button></form>';
 $('watchForm').onsubmit=e=>{e.preventDefault();location.hash='watch@'+$('watchMint').value.trim()};
 if(!watchMint(m)){$('watchStatus').textContent=m?'Verify mint':'Waiting for chart';return}
 $('watchMint').value=m;
 box.insertAdjacentHTML('beforeend','<div class="stats" id="liveStats"></div><div id="whoIn"></div><div class="row"><b id="flowText"></b><a href="#ca@'+m+'">Historical CA analysis ↗</a></div><p id="liveHold"></p><div class="monitorGrid"><section><div class="row"><b id="axisTitle">Chart</b><select id="watchStep"><option value="1">1 s</option><option value="5">5 s</option><option value="15">15 s</option></select><select id="whoLive"><option value="">All known wallets</option></select></div><div id="monitorChart"></div><small id="watchFoot"></small><p><small>B = buy · S = sell · markers show known addresses · UTC · <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a></small></p></section><section><div class="row"><b>Trades</b><label><input id="knownOnly" type="checkbox" checked> known only</label></div><div id="tape"></div></section></div><div id="liveContext"></div><details><summary>Known wallets · activity by address</summary><div id="liveWallets"></div></details><p><small>Known means at least one previous purchase on another archived token. Addresses can include bots and routers. Buys minus sells are unverified balances. Up to 900 swaps. Disconnects may leave gaps. Pump.fun and PumpSwap SOL pairs. CoinGecko senders and swap users can differ for routers.</small></p>');
 $('watchForm').hidden=true;
 $('watchForm').style.display='none';
 $('watchTitle').insertAdjacentHTML('afterend','<button id="switchMint" title="Change address">'+esc(short(m))+'</button>');
 $('switchMint').onclick=()=>{const f=$('watchForm');f.hidden=!f.hidden;f.style.display=f.hidden?'none':'flex';if(!f.hidden)$('watchMint').focus()};
 $('axisTitle').insertAdjacentHTML('afterend','<strong id="watchPrice"></strong><button id="snapLive">Jump to last trade</button>');
 $('whoLive').insertAdjacentHTML('beforebegin','<select id="dots" aria-label="Markers"><option value="smart">Clusters &amp; named</option><option value="named">Named only</option><option value="known">All known</option><option value="off">No labels</option></select>');
 $('monitorChart').insertAdjacentHTML('afterend','<div id="barInfo">Hover over a candle to see trades</div>');
 $('watchFoot').nextElementSibling.innerHTML='<small>Data by CoinGecko API + Solana RPC stream · <span class="lg"><i style="background:#2fbf86"></i><i style="background:#ef5b5b"></i>mostly unknown wallets</span><span class="lg"><i style="background:#fff"></i>&gt;50% known · up</span><span class="lg"><i style="background:#6f747c"></i>&gt;50% known · down</span> · click a candle for details · UTC · <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a></small>';
 $('watchStep').value=replay?'5':'1';
 const L=LightweightCharts;
 watchPlot=L.createChart($('monitorChart'),{autoSize:true,layout:{background:{color:'#0d0e10'},textColor:'#aaa'},grid:{vertLines:{visible:false},horzLines:{color:'#1c1e22'}},timeScale:{timeVisible:true,secondsVisible:true,rightOffset:6,barSpacing:9,maxBarSpacing:32}});
 let factor=1,dollar=false;
 const series=watchPlot.addSeries(L.CandlestickSeries,{upColor:'#2fbf86',downColor:'#ef5b5b',borderVisible:false,wickUpColor:'#2fbf86',wickDownColor:'#ef5b5b',priceFormat:{type:'custom',minMove:1e-12,formatter:v=>dollar?usd(v):v.toPrecision(5)}});
 series.priceScale().applyOptions({scaleMargins:{top:.1,bottom:.24}});
 const vols=watchPlot.addSeries(L.HistogramSeries,{priceScaleId:'volume',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});
 vols.priceScale().applyOptions({scaleMargins:{top:.84,bottom:0}});
 const project=replay&&typeof scenarioPanel==='function'?scenarioPanel(watchPlot,replay):()=>{};
 const annotate=typeof footprints==='function'?footprints(watchPlot,series,m,ticket):null;
 let details=new Map(),plotted=[],previousVolumes=[],follow=true;
 function alignLatest(reset=false){
  if(!plotted.length)return;
  const scale=watchPlot.timeScale(),step=+$('watchStep').value;
  const right=plotted.length-1+(replay&&step===5?8:step===1?13:step===5?5:3);
  const view=scale.getVisibleLogicalRange();
  const span=reset||!view?Math.max(52,Math.ceil(scale.width()/17)):view.to-view.from;
  if(reset||!view||Math.abs(view.to-right)>.01)scale.setVisibleLogicalRange({from:right-span,to:right});
 }
 $('snapLive').onclick=()=>{follow=true;series.priceScale().applyOptions({autoScale:true});alignLatest(true)};
 const canvas=$('monitorChart');
 canvas.addEventListener('mq-freeze',()=>{follow=false});
 function track(){const plot=watchPlot;requestAnimationFrame(()=>{if(plot&&watchPlot===plot)follow=plot.timeScale().scrollPosition()>=-1})}
 canvas.addEventListener('wheel',track);canvas.addEventListener('pointermove',e=>{if(e.buttons)track()});
 watchPlot.subscribeCrosshairMove(e=>{
  const list=details.get(e.time);
  if(!$('barInfo'))return;
  $('barInfo').textContent=list?date(e.time).slice(11)+' · '+list.slice(0,5).join('   /   ')+(list.length>5?' · +'+(list.length-5):''):'Hover over a candle to see trades';
 });
 const shortPanel=replay?null:installShort(watchPlot,series);
 let prev='',fit=true,last,lastRows,lastSecond;
 function draw(a,force=false){
  a={...a,rows:mqTrades(a.rows)};
  last=a;
  const rows=a.rows,ks=Object.keys(a.known),now=Math.floor(Date.now()/1000),tip=rows.at(-1),delta=tip?Math.max(0,now-tip[1]):null;
  const state=[a.gap,replay?.forecast?.t,replay?.forecast?.reason,a.live,a.status,a.pool,a.at,tip?.[5],rows.length,ks.length,a.fx,a.total,a.balance?.asof].join(':');
  const unchanged=lastRows?.length===rows.length&&rows.every((r,i)=>r.every((v,k)=>lastRows[i][k]===v));
  if(!force&&state===prev&&unchanged&&lastSecond===now)return;
  lastSecond=now;
  shortPanel?.update(a,now);
  const recent=rows.filter(r=>r[1]>=now-29&&r[1]<=now+1),familiar=recent.filter(r=>a.known[r[0]]);
  const volume=rs=>sum(rs.map(r=>r[4]*r[6]));
  const total=volume(recent),b=volume(familiar.filter(r=>r[3])),s=volume(familiar.filter(r=>!r[3]));
  const share=total?Math.round(100*(b+s)/total):null;
  $('watchTitle').textContent=a.name===m?short(m):a.name;
  $('watchStatus').textContent=(a.venue||'Restart server')+' · '+(a.status==='Verbunden'?(delta!=null&&delta<10?'LIVE':'Connected · no new trade'):enStatus(a.status))+' · '+a.live+' Swaps · '+(delta==null?'waiting for trades':'last trade '+dur(delta))+(a.gap?' · possible gap':'');
  $('watchStatus').className=a.status==='Verbunden'&&delta!=null&&delta<10?'positive':'negative';
  $('liveStats').innerHTML=stats({'Known in sample':ks.length+' / '+new Set(rows.map(r=>r[0])).size,'Buyers · 30s':new Set(familiar.filter(r=>r[3]).map(r=>r[0])).size,'Sellers · 30s':new Set(familiar.filter(r=>!r[3]).map(r=>r[0])).size,'Volume share · 30s':pct(share),'Net · 30s':num(b-s)+' SOL'});
  $('flowText').textContent=total===0?'No trades in the last 30s':!familiar.length?'No known address in the last 30s':(b>s?'Known wallets are net buyers ':s>b?'Known wallets are net sellers ':'Balanced · ')+num(Math.abs(b-s))+' SOL · '+num(b)+' bought / '+num(s)+' sold';
  const sourceNote=enStatus(a.src)+(a.fx?' · SOL/USD at retrieval '+date(a.at)+' UTC':'')+' · '+rows.length+' Trades';
  const balances=a.balance?.balances||{},verified=ks.filter(w=>Number.isFinite(balances[w])),held=verified.filter(w=>balances[w]>0);
  $('liveHold').textContent=a.balance?.total&&verified.length?'Balance · '+held.length+' of '+verified.length+' verified known wallets hold '+pct(100*sum(held.map(w=>balances[w]))/a.balance.total)+' of supply · standard accounts · '+date(a.balance.asof)+' UTC'+(a.balance.warning?' · refresh failed':''):'Standard accounts · '+(a.balance?.warning||'No balance data yet');
  if(typeof liveComposition==='function')$('whoIn').innerHTML=liveComposition(rows);
  if(delta==null||delta>30)$('liveContext').innerHTML='<small>No current comparison · last trade missing or stale</small>';
  if(!force&&state===prev&&unchanged)return;
  lastRows=rows;
  prev=state;
  const all={};
  for(const [w,t,slot,buy,p,h,q] of rows){
   if(!a.known[w])continue;
   const o=all[w]??={b:0,s:0,t:0};o[buy?'b':'s']+=p*q;o.t=t;
  }
  const who=$('whoLive'),chosen=who.value;
  const sorted=ks.sort((x,y)=>all[y].t-all[x].t);
  if(!who.matches(':focus')){
   who.replaceChildren(new Option('Isolate wallet',''));
   sorted.forEach(w=>who.add(new Option(label(w),w)));who.value=chosen;
  }
  const bars=new Map(),histogram=new Map(),buckets=new Map(),flows=new Map(),step=+$('watchStep').value;
  factor=a.fx&&a.total?a.fx*a.total:1;dollar=factor!==1;
  $('axisTitle').textContent=dollar?(a.cap?'MC · USD':'FDV · USD'):'Price · SOL';
  details=new Map();
  for(const row of rows){
   const [w,t,slot,buy,p,h,q]=row,time=t-t%step,v=p*factor;
   if(!buckets.has(time))buckets.set(time,[]);
   buckets.get(time).push(row);
   if(!bars.has(time))bars.set(time,{time,open:v,high:v,low:v,close:v});
   const bar=bars.get(time);bar.high=Math.max(bar.high,v);bar.low=Math.min(bar.low,v);bar.close=v;
   histogram.set(time,(histogram.get(time)||0)+p*q);
   if(!details.has(time))details.set(time,[]);
   if(!chosen||chosen===w)details.get(time).push((buy?'B ':'S ')+label(w)+' · '+num(p*q)+' SOL');
  }
  $('watchFoot').textContent=sourceNote;
  connectCandles(bars,step,true);
  let gaps=0;
  for(const bar of bars.values())if(bar.gapSeconds){
   gaps++;
   details.get(bar.time).unshift(bar.gapSeconds+'s without recorded trades · first trade '+(dollar?usd(bar.firstTrade):bar.firstTrade.toPrecision(5)));
  }
  if(a.gap)$('watchFoot').textContent+=' · Stream interrupted · trades may be missing';
  if(gaps)$('watchFoot').textContent+=' · '+gaps+' time gaps · display opens at previous close · hover for first trade';
  for(const [time,bucket] of buckets){
   const f=candleFlow(bucket,a.known);
   flows.set(time,f);candlePaint(bars.get(time),f);
   const delta=bucket.reduce((v,r)=>v+(r[3]?1:-1)*r[4]*r[6],0);
   const sign=v=>(v>0?'+':'')+num(v);
   details.get(time).unshift('Δ '+sign(delta)+' SOL','Δ known '+sign(f.buy-f.sell)+' SOL',pct(f.share)+' known');
  }
  const points=[...bars.values()].sort((a,b)=>a.time-b.time);
  const volData=points.map(v=>({time:v.time,value:histogram.get(v.time),color:v.close>=v.open?'#284d43':'#543636'}));
  const tail=plotted.length-1;
  const append=!fit&&tail>=0&&plotted[tail].time===points[tail]?.time&&points.length>=plotted.length&&plotted.every((v,i)=>points[i].time===v.time&&(i===tail||previousVolumes[i].value===volData[i].value&&v.color===points[i].color&&v.open===points[i].open&&v.high===points[i].high&&v.low===points[i].low&&v.close===points[i].close));
  const scale=watchPlot.timeScale();
  const prior=!follow?scale.getVisibleRange():null;
  if(append){
   for(let i=tail;i<points.length;i++){series.update(points[i]);vols.update(volData[i])}
  }else{series.setData(points);vols.setData(volData)}
  plotted=points;previousVolumes=volData;
  project(a.forecast,points,step);

  if(points.length){
   $('watchPrice').textContent=dollar?usd(points.at(-1).close):points.at(-1).close.toPrecision(5);
   if(fit){series.priceScale().applyOptions({autoScale:true});alignLatest(true);fit=false;follow=true}
   else if(follow)alignLatest();
   else if(prior&&!append)scale.setVisibleRange(prior);
  }
  const filtered=rows.filter(r=>chosen?r[0]===chosen:!$('knownOnly').checked||a.known[r[0]]);
  if(annotate)annotate(a,bars,step,chosen,filtered,flows);else $('tape').innerHTML=grid(['UTC','Wallet','SOL'],filtered.slice(-32).reverse().map(([w,t,slot,buy,p,h,q])=>[txLink(h,date(t).slice(11)),a.known[w]?link(w):addr(w),'<span class="'+(buy?'positive':'negative')+'">'+(buy?'B ':'S ')+num(p*q)+'</span>']));
  $('liveWallets').innerHTML=grid(['Wallet','Previous mints','Supply','Buy · SOL','Sell · SOL','Net · SOL','Last seen'],sorted.map(w=>[link(w),a.known[w],a.balance?.total&&balances[w]!=null?pct(100*balances[w]/a.balance.total):"–",num(all[w].b),num(all[w].s),num(all[w].b-all[w].s),date(all[w].t)]));
  $('liveContext').innerHTML=a.market&&delta!=null&&delta<=30?'<h2>Similar historical market phases</h2>'+grid(['From last trade','Higher','Lower','Low ≤ −20%','Comparisons'],a.market.windows.map(([h,n,u,d,k])=>[h+' s',...[u,d,k].map(v=>n>=20?pct(100*v/n):'–'),n]))+'<small>Based on 10s price movement, buy share and trade count. Historical frequencies are not validated predictions.</small>':'';
 }
 for(const id of ['whoLive','watchStep','knownOnly','dots'])$(id).onchange=()=>{if(id==='watchStep'){fit=true;plotted=[];$('barInfo').textContent='Hover over a candle to see trades'}if(last)draw(last,true)};
 async function tick(){
  const start=Date.now();
  let delay=1000;
  try{
   const res=await fetch('/monitor?m='+m,{headers:{'X-MemeQuant':'watch'},signal:AbortSignal.timeout(4500)});
   if(ticket!==nav)return;
   if(!res.ok)throw Error(res.status===404?'Restart the server with MemeQuant.command':'Live request failed');
   const a=await res.json();if(ticket!==nav)return;
   if(a.error)throw Error(enStatus(a.error));draw(a);
   if(!document.hidden&&a.status==='Verbunden'&&!a.gap)delay=400;
  }catch(e){if(ticket===nav){shortPanel?.clear('Paused · request failed');$('watchStatus').textContent=e.message;$('watchStatus').className='negative'}}
  if(ticket===nav)watchTimer=setTimeout(tick,Math.max(100,delay-(Date.now()-start)));
 }
 if(replay){
  replay.known=replay.known||{};
  $('watchTitle').before(Object.assign(document.createElement('b'),{textContent:'REPLAY · ARCHIVE'}));
  draw(replay,true);
  $('watchStatus').textContent='Test case · '+date(replay.forecast.t)+' UTC';
  $('liveStats').hidden=true;$('liveStats').style.display='none';
  $('flowText').textContent='Replay · no live data';
  $('liveHold').textContent='Only group addresses identified in the test are marked.';
 }else tick();
}
// GENERATED SHORT MODEL
const watchPaths={"all":{"0":{"n":399,"path":[1.0,1.0101443,1.0210393,1.0323463,1.0433093,1.0475301,1.0632503,1.0723695,1.0759062,1.0864995]},"1":{"n":548,"path":[1.0,0.9948853,0.9853012,0.9789145,0.9704087,0.9573348,0.9462961,0.9324055,0.92143,0.9096612]},"2":{"n":319,"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0001639]}},"11":{"0":{"n":281,"path":[1.0090209,1.0257437,1.0357725,1.0520899,1.0625079,1.0652685,1.0814577,1.0918281,1.1052287,1.1052287]},"1":{"n":375,"path":[0.9998778,0.9876477,0.9773863,0.9670876,0.953542,0.9433217,0.9345665,0.9193091,0.9083322,0.8990652]},"2":{"n":163,"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.9993557]}},"10":{"1":{"n":168,"path":[1.0,0.9932949,0.9804088,0.9755717,0.9659551,0.9543887,0.9486732,0.9356445,0.9353738,0.9251422]},"0":{"n":139,"path":[1.0035534,1.0154677,1.0227313,1.0261016,1.0343796,1.0395008,1.0510804,1.0621109,1.0670072,1.0789975]},"2":{"n":80,"path":[1.0,1.0,1.0,1.0,1.0000501,1.0,1.0,1.0005519,1.000662,1.0013201]}},"01":{"0":{"n":162,"path":[1.0,1.0,1.0091164,1.0214092,1.0354221,1.0402356,1.049104,1.0536163,1.0609148,1.0765632]},"1":{"n":220,"path":[1.0,0.9978494,0.9901463,0.9808219,0.9704928,0.9617301,0.9501099,0.9381219,0.9337047,0.9295752]},"2":{"n":105,"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.9995773,0.9991421,0.9993501]}},"00":{"1":{"n":229,"path":[1.0,1.0,0.9949446,0.9903159,0.9861652,0.9797919,0.9717335,0.9674749,0.9581623,0.9452868]},"2":{"n":162,"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0004252]},"0":{"n":179,"path":[1.0,1.0006596,1.0050554,1.012769,1.0212447,1.030603,1.0413896,1.0512314,1.0566116,1.0654119]}}};
const quietWatch={"0":{"n":19973,"tokens":2462,"scores":[[0.09648,0.1134,0.1126,0.67751],[0.1123,0.13388,0.11661,0.63721],[0.12422,0.14414,0.09683,0.63481]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"3":{"n":15584,"tokens":2338,"scores":[[0.03895,0.06616,0.10774,0.78715],[0.06045,0.09215,0.0958,0.7516],[0.07668,0.11236,0.11531,0.69565]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"5":{"n":11663,"tokens":2266,"scores":[[0.02444,0.04253,0.06302,0.87002],[0.03841,0.06894,0.08591,0.80674],[0.0469,0.07708,0.08317,0.79285]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"1":{"n":14699,"tokens":2321,"scores":[[0.04116,0.06307,0.09205,0.80373],[0.05932,0.07824,0.11096,0.75148],[0.07041,0.09783,0.11055,0.72121]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"2":{"n":13035,"tokens":2244,"scores":[[0.03023,0.04718,0.0883,0.83429],[0.04511,0.06298,0.09574,0.79616],[0.05846,0.08377,0.10863,0.74914]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"10":{"n":7558,"tokens":2107,"scores":[[0.0127,0.02143,0.03347,0.93239],[0.01601,0.03043,0.04882,0.90474],[0.02249,0.04446,0.04565,0.8874]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"20":{"n":4596,"tokens":1805,"scores":[[0.00392,0.01218,0.01414,0.96976],[0.00849,0.01458,0.02263,0.95431],[0.00914,0.01915,0.04265,0.92907]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"30":{"n":3215,"tokens":1573,"scores":[[0.00467,0.00498,0.01431,0.97605],[0.00684,0.00715,0.01586,0.97014],[0.00747,0.01337,0.01804,0.96112]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"60":{"n":1319,"tokens":921,"scores":[[0.00303,0.00531,0.00834,0.98332],[0.00303,0.00303,0.01137,0.98256],[0.00152,0.01061,0.0091,0.97877]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]},"120":{"n":356,"tokens":318,"scores":[[0.00281,0.0,0.00562,0.99157],[0.0,0.0,0.00843,0.99157],[0.0,0.0,0.0,1.0]],"path":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]}};
function shortPredict(rows,now,detail=false){
 const n=shortWeights,rs=rows.filter(r=>r[1]>now-10&&r[1]<=now&&r[4]>0&&r[6]>0);
 if(rs.length<3||now-rs.at(-1)[1]>2)return null;
 const p=rs.at(-1)[4],x=[now-rs.at(-1)[1]];
 for(const [lo,hi] of [[0,2],[2,5],[5,10]]){
  const block=rs.filter(r=>now-r[1]>=lo&&now-r[1]<hi);
  for(const side of [true,false]){
   const a=block.filter(r=>!!r[3]===side),vol=a.map(r=>r[4]*r[6]);
   x.push(...[a.length,new Set(a.map(r=>r[0])).size,vol.reduce((a,b)=>a+b,0),Math.max(0,...vol)].map(Math.log1p));
  }
  x.push(block.length?Math.log(block[0][4]/p):0,block.length?Math.log(block.at(-1)[4]/p):0);
 }
 const layer=(a,w,b)=>b.map((v,j)=>a.reduce((s,val,i)=>s+val*w[i][j],v));
 const h=layer(x.map((v,i)=>Math.min(5,Math.max(-5,(v-n.mu[i])/n.sd[i]))),n.w,n.b).map(Math.tanh);
 const logits=layer(h,n.v,n.c);
 const scores=n.windows.map((_,i)=>{
  const z=logits.slice(i*4,i*4+4),e=z.map(a=>Math.exp(a-Math.max(...z)));
  return e.map(v=>v/e.reduce((a,b)=>a+b,0));
 });
 if(!detail)return scores;
 const key=String(Number(rs.length>=12))+Number(Math.max(...[9,10,19,20,29,30].map(i=>Math.abs(x[i])))>=.05);
 return {scores,key,path:layer([...h,1],n.head,Array(30).fill(0)).map(v=>Math.exp(v))};
}
function directionAlerts(scores){
 return scores.flatMap((p,i)=>[0,1].filter(k=>p[k]>.5).map(k=>({i,k,p:p[k]})));
}
function futureBars(path,now,price,step){
 const result=[];
 let open=price;
 for(let t=now-now%step+step;t+step-1<=now+10;t+=step){
  const k=t-now-1;
  if(k>0)open=price*path[3*k-1];
  const values=path.slice(3*k,3*(k+step)).map(v=>v*price);
  result.push({time:t,open,high:Math.max(open,...values),low:Math.min(open,...values),close:values.at(-1)});
 }
 return result;
}
// Strong-signal threshold. On the held-out test set (390 later tokens) p>0.5 for a >1% move in the next 2-6 s
// was right ~60% of the time vs. a 24-32% base rate, and fires on only ~3% of moments.
const STRONG=0.5;
function installShort(plot,series){
 const signals=[];
 const markers=series&&LightweightCharts.createSeriesMarkers?LightweightCharts.createSeriesMarkers(series,[]):null;
 const host=$('monitorChart');
 const badge=document.createElement('div');badge.id='aiBadge';host.append(badge);
 const idle=(text='AI · watching for strong moves')=>{badge.className='idle';badge.textContent=text};idle();
 let badgeTimer;
 function drawSignals(){
  if(!markers)return;
  const step=+$('watchStep').value,seen=new Map();
  for(const s of signals)seen.set(s.t-s.t%step+':'+s.k,s);
  markers.setMarkers([...seen.values()].sort((a,b)=>a.t-b.t).map(s=>({time:s.t-s.t%step,position:s.k?'aboveBar':'belowBar',shape:s.k?'arrowDown':'arrowUp',color:s.k?'#ff5d6c':'#36e39b',text:'AI '+Math.round(100*s.p)+'%',size:1.4})));
 }
 $('watchStep').addEventListener('change',()=>setTimeout(drawSignals,0));
 function signal(scores,now){
  let best=null;
  for(const k of [0,1])for(const i of [0,1]){const p=scores[i][k];if(p>STRONG&&(!best||p>best.p))best={k,p,i}}
  if(!best)return;
  const last=signals.at(-1);
  if(!last||last.k!==best.k||now-last.t>=3){signals.push({t:now,k:best.k,p:best.p});if(signals.length>60)signals.shift();drawSignals()}
  else if(best.p>last.p){last.p=best.p;drawSignals()}
  badge.className=best.k?'down':'up';
  badge.innerHTML=(best.k?'▼ Very bearish':'▲ Very bullish')+'<small>'+Math.round(100*best.p)+'% chance of a &gt;1% move in '+shortWeights.windows[best.i].join('–')+' s</small>';
  clearTimeout(badgeTimer);badgeTimer=setTimeout(()=>idle(),5000);
 }
 const paths=[[0,'Bullish','#54e2aa'],[2,'Neutral','#e4e6ed'],[1,'Bearish','#ff7585']];
 const curves=paths.map(([k,name,color])=>plot.addSeries(LightweightCharts.LineSeries,{
  color,lineWidth:2,lineStyle:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false
 }));
 $('liveStats').insertAdjacentHTML('afterend',`<section id="shortPanel" hidden style="border:1px solid #303239;background:#101114;padding:10px 14px;margin:10px 0;border-radius:6px">
 <div class="row"><label><input type="checkbox" checked id="shortOn"> Scenarios · 7–10 s</label><span id="shortAlerts" role="status"></span><small id="shortStamp"></small><small style="margin-left:auto">Pump.fun · experimental</small></div>
 <div id="scenarioCards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:7px;margin:10px 0;font-variant-numeric:tabular-nums"></div>
 <div id="shortRows" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:18px;margin:8px 0" aria-live="off"></div>
 <details><summary style="cursor:pointer;color:#a6abb5;font-size:12px">How to read the scenarios</summary><small>Probabilities refer to the last trade 7–10 seconds ahead. Neutral means within ±1%. No trade is a separate outcome. Dashed lines show historical median paths grouped by activity and price changes in the previous 10 seconds. Each token counts once per group. Card changes show the median at 10 seconds. The 5s view samples the lines at candle boundaries. Direction alerts require over 50% probability. Each window compares the last trade with the current SOL price and resets on refresh. The model uses direction, volume, wallet count and the last 10 seconds of prices. It cannot identify owners or predict profits. Tested on ${shortWeights.report.tokens} later tokens.</small></details></section>`);
 let timer,cache=null,nextCheck=0,gapSince=null,lastPoll=0;
 const panel=$('shortPanel');
 function paint(){
  curves.forEach((line,i)=>{
   if(true){line.setData([]);return}
   const {profiles,now,price,step}=cache,profile=profiles[paths[i][0]];
   const start=now-now%step;
   const data=[{time:start,value:price}];
   for(let t=start+step;t<=now+10;t+=step)data.push({time:t,value:price*profile.path[t-now-1]});
   line.setData(data);
  });
 }
 function renderScenarios(probs,profiles){
  const pct=v=>(100*v).toLocaleString('en-US',{maximumFractionDigits:1})+' %';
  const cards=$('scenarioCards');
  cards.style.opacity='1';
  cards.innerHTML=[...paths,[3,'No trade','#a1acbf']].map(([k,name,color])=>{
   const profile=profiles?.[k];
   const move=profile?.path.at(-1)-1;
   const detail=k===3?'No new price':profile?'Median '+(move>0?'+':'')+pct(move)+' · '+profile.n+' Tokens':'Historical comparison';
   return '<div style="background:#181b21;border-top:2px solid '+color+';padding:9px 12px;border-radius:4px"><div style="color:'+color+';font-size:13px">'+name+'</div><strong style="display:block;font:600 21px monospace;margin:4px 0">'+pct(probs[k])+'</strong><small style="color:#aab1bf">'+detail+'</small></div>';
  }).join('');
 }
 $('shortOn').onchange=paint;
 async function refresh(now){
  if(now<nextCheck)return;
  nextCheck=now+60;
  try{
   const res=await fetch('/short-net',{cache:'no-store',signal:AbortSignal.timeout(3000)});
   let obj;
   if(res.ok)obj=await res.json();
   else if(res.status===404){
    const text=await (await fetch('/',{cache:'no-store',signal:AbortSignal.timeout(4000)})).text();
    const weights=text.split('const shortWeights=').at(-1).split(';')[0];
    obj=JSON.parse(weights);
   }else return;
   if(obj.report?.regularOnly&&obj.head?.length===25&&obj.report.live>shortWeights.report.live)Object.assign(shortWeights,obj);
  }catch{}
 }

 function clear(reason){
  clearTimeout(timer);
  if(panel!==$('shortPanel'))return;
  if(badge.className==='idle')idle('AI · paused · '+reason.split(' · ')[0].toLowerCase());
  cache=null;paint();$('scenarioCards').style.opacity='.45';$('shortAlerts').textContent='';
  $('shortRows').style.opacity='.45';
  $('shortStamp').textContent=reason+($('shortRows').innerHTML?' · last update, not live':'');
 }
 function update(a,now){
  refresh(now);
  if(panel!==$('shortPanel'))return;
  const tip=a.rows.at(-1),age=tip?now-tip[1]:null;
  if(a.venue!=='Pump.fun')return clear('No trained short-term model for this pool');
  if(a.status!=='Verbunden'){
   gapSince=null;
   return clear('Stream interrupted · retrying automatically');
  }
  if(!a.gap)gapSince=null;
  else if(gapSince===null||now-lastPoll>3)gapSince=now;
  lastPoll=now;
  if(!tip||!(tip[4]>0)||age<0)return clear('Waiting for price');
  const warming=a.gap&&now-gapSince<10;
  const live=a.live&&tip[7]==='Swap-User'&&!warming;
  const neural=live&&shortPredict(a.rows,now,true);
  const bucket=Object.keys(quietWatch).map(Number).filter(x=>x<=age).at(-1);
  const prediction=neural||quietWatch[bucket];
  if(!prediction)return clear('No comparison data yet');
  $('shortRows').style.opacity='1';
  const {scores,path}=prediction,step=+$('watchStep').value;
  const factor=a.fx&&a.total?a.fx*a.total:1;
  const profiles=neural?Object.assign({},watchPaths.all,watchPaths[neural.key]):null;
  renderScenarios(scores[2],profiles);
  cache=profiles?{profiles,now,price:tip[4]*factor,step}:null;paint();
  if(neural)signal(scores,now);else if(badge.className==='idle')idle('AI · waiting for live trades');
  if(neural&&badge.className==='idle')idle();
  const alerts=neural?directionAlerts(scores):[];
  $('shortAlerts').innerHTML=alerts.map(({i,k,p})=>'<b style="padding:4px 8px;border-radius:4px;background:'+(k?'#49242c;color:#ffb1b1':'#14382c;color:#a1f7c7')+'">'+(k?'↓':'↑')+' '+shortWeights.windows[i].join('–')+' s · '+(p*100).toFixed(1)+' %</b>').join(' ')||(neural?'<small>No direction signal above 50%</small>':'<small>Historical comparison · '+bucket+' s · '+prediction.tokens+' tokens · no AI signal</small>');
  const colors=['#8cddbb','#ff9996','#c1c6ce','#636b79'],names=['↑','↓','±1 %','no trade'];
  $('shortStamp').textContent=new Date(now*1000).toLocaleTimeString('en-US')+' · last trade '+age+' s · '+(warming?'Stream stabilizing':!live?'Waiting for live swap':age>120?'Outside comparison window':!neural?'Trading paused or too few trades · no AI candles':step>5?'Select 1s or 5s for scenario lines':'AI · dashed lines show historical paths');
  $('shortRows').innerHTML=scores.map((probs,i)=>'<div><b style="font:600 13px monospace">+'+shortWeights.windows[i].join('–')+' s</b><span style="float:right;color:#cbd5e1;font:12px monospace">Move &gt; 1% · '+Math.round(100*(probs[0]+probs[1]))+' %</span><div style="display:flex;height:5px;border-radius:2px;overflow:hidden;margin:6px 0">'+probs.map((v,k)=>'<i style="width:'+100*v+'%;background:'+colors[k]+'"></i>').join('')+'</div><div style="display:flex;justify-content:space-between;font:12px monospace">'+probs.map((v,k)=>'<span style="color:'+(k===3?'#acb3be':colors[k])+'">'+names[k]+' '+Math.round(v*100)+'%</span>').join('')+'</div></div>').join('');
  clearTimeout(timer);timer=setTimeout(()=>{if(panel===$('shortPanel'))clear('Paused · missing update')},3500);
 }
 return {update,clear};
}

const shortWeights={"mu":[1.08638814,0.5313468,0.51869269,0.22745882,0.15531548,0.48093631,0.47133925,0.24331788,0.18488915,0.00322711,0.0,1.04745251,1.01220789,0.50498209,0.29434436,0.94012712,0.9088951,0.52650416,0.35422636,0.00984819,0.00318967,1.3864053,1.33446528,0.72382813,0.385317,1.24362143,1.19313176,0.74389694,0.46645993,0.01528685,0.01130086],"sd":[0.75267942,0.67405397,0.65598958,0.4527014,0.30948194,0.64021143,0.62679205,0.47951545,0.36661898,0.08360589,0.01,0.94014345,0.909132,0.67027837,0.4042332,0.85675493,0.83034206,0.68238997,0.47082437,0.15304272,0.07415818,1.07409206,1.03654371,0.8207248,0.45681475,0.96174076,0.92691718,0.79386648,0.51282578,0.22285744,0.15774699],"w":[[0.04391066,0.06719107,0.03079632,0.12785325,-0.06204145,0.02626937,-0.14867934,0.06149709,-0.00775505,-0.05860095,-0.04394683,-0.04725663,-0.00139421,0.08325904,-0.14509243,-0.16986191,-0.052942,0.03652782,-0.01329045,0.23446718,0.01260317,-0.22399232,0.09122321,0.04341977],[-0.1125794,-0.03474171,-0.06852648,0.09303,0.08870835,0.10188583,0.11051574,-0.05884594,0.09592414,-0.08000933,-0.03156334,0.08374434,0.07086079,-0.13543883,0.04428264,-0.04419158,0.1048795,0.02313171,0.07809685,0.15398787,-0.07559339,0.13524394,0.13161439,-0.04208148],[0.05809601,0.09620388,-0.08222845,0.20209316,-0.06156833,0.1099869,-0.13540859,0.00024445,0.14050707,0.08856614,-0.29744133,0.08197649,-0.0781225,-0.09428711,0.22551617,-0.05528995,0.1618754,0.07086967,0.08817899,0.06610315,0.01630907,0.14411093,-0.19790566,-0.18784574],[-0.41278345,-0.1405667,-0.13475295,0.07859806,0.05037316,-0.10828959,-0.01894903,-0.17826437,-0.01880495,0.18467601,-0.11245078,-0.27367765,-0.1240215,0.24624831,-0.19663423,-0.0780059,0.0476259,0.20209968,-0.09962165,0.15275877,-0.21900551,0.03229707,0.2248845,-0.13936959],[-0.41369555,-0.07147093,0.03101751,-0.07588963,-0.04022291,0.23536151,0.01206557,0.11863868,-0.12220752,0.22156777,-0.41261291,-0.11419001,0.06105251,-0.19359766,0.1107132,0.05464633,0.13468775,-0.06436512,-0.15854115,-0.00538143,0.07101021,-0.00662779,0.38967233,-0.06416292],[0.06071518,-0.03675672,0.05567507,0.33690105,-0.0435525,0.0300961,0.16306915,-0.06409883,-0.05438294,-0.12682606,-0.04952393,-0.06314515,0.11533988,-0.15244204,-0.05063441,-0.07123031,0.08835231,-0.01730803,0.17550101,0.10990679,0.03589805,-0.00739574,-0.23135908,0.05220646],[0.06966768,-0.10859047,-0.0207439,0.15297361,-0.01070163,-0.04357181,0.02742406,-0.06964907,-0.17415123,-0.06205318,0.02035835,0.23028297,0.06570456,0.00242698,0.03585951,-0.09032209,-0.03653572,-0.19106807,0.19284895,-0.26744135,0.06557644,-0.00564983,0.12583765,0.06223787],[-0.16046311,-0.0425557,0.0297391,0.03001229,-0.24338382,-0.2171938,-0.09378883,-0.15116533,0.03505954,0.28613827,0.20029439,-0.01236405,-0.09268479,-0.04438729,-0.02736034,0.22265342,-0.08460526,0.02572663,0.07588186,-0.00149601,-0.02226264,0.01196147,0.57860973,-0.06775507],[-0.00168015,0.24753919,0.12700142,-0.02568424,0.03918108,-0.00400642,0.21792227,-0.16096121,-0.18994738,0.28029426,0.10461309,0.0871923,-0.38942969,0.01791868,-0.07848459,-0.07402163,-0.08797299,-0.23858834,-0.00203616,-0.16960909,0.07908286,-0.0314847,0.17169138,0.19394975],[0.18771861,0.15019056,-0.07183197,0.11445484,-0.090918,0.22686537,-0.08628694,0.18922529,0.15157214,-0.08980153,0.17925287,0.01043635,0.03564688,-0.28462752,0.0377344,-0.1205295,-0.14606691,0.33718037,-0.20602444,0.11505815,-0.16123266,0.09252596,-0.16052439,-0.09171344],[0.0,-0.0,0.0,-0.0,0.0,-0.0,0.0,0.0,2e-08,-0.0,-0.0,0.0,-0.0,0.0,-0.0,0.0,-0.0,0.0,0.0,0.0,0.0,0.0,0.0,-0.0],[-0.05293646,0.06713669,0.05499095,-0.07263451,-0.05731634,0.103218,0.00089656,-0.00335221,0.12265673,0.17978538,0.18069095,0.14591962,0.00825075,-0.17886462,0.22458207,-0.00825072,0.02772226,-0.27424279,0.16622367,0.11022166,-0.0844576,0.09680376,-0.01461104,0.00922099],[-0.17285681,0.07680923,0.00365256,-0.02005465,0.09970726,-0.10116152,-0.01564609,0.1145784,0.25714672,-0.09609832,-0.28410706,0.16014539,0.2758684,-0.30789484,0.28395463,-0.05604486,0.05945446,-0.21726628,0.05636963,0.23973529,0.15943634,0.27498349,0.0659031,0.00429514],[0.17762814,-0.27344037,-0.09206183,-0.16696901,0.10326886,-0.16164229,0.15377662,-0.25363896,0.20132554,-0.08970116,0.36925031,-0.13337938,0.37359195,0.20664363,-0.31110655,-0.20124074,-0.20510496,0.20108993,-0.11039799,0.24160906,-0.23276732,0.16260026,0.04284545,0.02963517],[-0.03837231,-0.07435552,0.1574155,-0.17642493,-0.40850505,0.07190205,0.15680449,0.09958817,0.20601672,-0.14333817,0.13248688,0.05796098,-0.19167629,-0.0563325,0.16732808,0.15854938,0.10387789,0.09770946,0.03483439,0.23160948,0.19386327,0.04807615,-0.13994262,0.02873395],[0.11281346,0.21466986,0.23026692,-0.03149721,-0.08754773,0.35862541,-0.01083413,-0.00662231,0.00868667,-0.05958479,-0.16362558,0.37020232,0.09803377,0.03120856,0.19500148,0.23450123,0.08714102,-0.33062199,0.18860561,-0.09205778,-0.00069887,0.11203335,-0.27304157,-0.15490629],[-0.14678562,-0.1674222,0.01770458,4.156e-05,-0.00678133,-0.22559946,-0.25515477,-0.07290779,-0.05984688,-0.01254784,0.17566725,0.02733106,0.11575962,0.03091724,0.02369523,-0.1503976,-0.06072879,0.11902639,0.08333956,0.01450371,-0.07518654,-0.04222768,0.06914566,0.08560971],[-0.3428659,-0.34907102,-0.20420127,-0.64004454,-0.12284794,-0.07081391,-0.09278828,-0.09400588,0.13440786,0.25113701,0.25215776,0.14138676,-0.19589042,-0.04620847,-0.12181654,-0.08335012,-0.21376551,0.01959601,0.08606753,0.3902196,-0.14284485,-0.07802581,-0.00012588,-0.0599377],[0.06443147,-0.24760643,0.24614141,-0.43748096,0.01586037,-0.07750118,0.07546021,0.06950509,-0.07992415,0.00658,0.14050328,0.22086119,-0.07955795,-0.08983568,0.1128307,0.03267388,0.15580896,0.00481964,-0.15943254,0.06453345,0.19881257,0.22908875,-0.16444349,0.05073173],[0.23782487,0.07922467,0.04702927,-0.04780202,0.10245023,-0.08787189,-0.34936781,-0.06119394,-0.23576679,-0.15460155,-0.1177043,0.31687774,0.1862833,0.07946418,-0.09960851,-0.05087114,0.01062575,0.20008688,-0.0805464,-0.13165823,-0.09595637,-0.11543206,-0.03432468,0.24199514],[-0.02289264,0.109034,-0.01594629,0.1612521,-0.00597892,0.02504346,-0.20479619,0.08280728,-0.05373156,0.05160424,0.13931956,-0.01083835,0.06971491,-0.11731634,0.03582715,-0.04914024,-0.17153107,0.13580158,-0.19409693,-0.04035601,0.17483274,-0.08472994,-0.00363008,-0.13364054],[-0.26423669,-0.02634459,0.22494933,-0.12423802,-0.1146619,0.15045676,-0.13206133,-0.04901067,-0.03677563,-0.00270313,0.13275194,0.13028234,0.1032698,-0.14324125,0.09008683,0.21465106,-0.13538531,-0.28168521,0.22006193,-0.09212814,0.20889861,-0.03536852,0.03650053,0.06216154],[0.03098179,0.20136942,-0.11339802,-0.27569041,-0.12150678,0.16759436,-0.19015705,0.09113227,-0.02729553,0.17237837,-0.22629171,0.00746419,-0.22273082,-0.19784088,0.06893855,0.05546616,-0.07537485,-0.21580501,0.15352926,-0.11310001,0.19417407,0.03821879,-0.01906073,0.04045755],[0.14390205,0.05274158,-0.28833487,-0.09469901,0.19872694,-0.23628081,-0.09016141,-0.17009581,-0.0180043,-0.03606873,0.11636392,-0.16825832,0.19908886,0.36309099,-0.24574337,-0.29772451,-0.09879377,0.2729518,-0.4362858,-0.16639072,-0.13541028,0.05018043,0.04886934,-0.00992425],[0.14753293,0.21889888,0.08799707,-0.07241851,-0.41660131,-0.26600436,0.10658828,0.02057823,0.10203761,0.39103895,-0.04974803,0.03989483,-0.14618348,0.11328485,-0.04261275,0.18302335,0.29989781,-0.24766693,-0.02425295,0.04400355,0.20899071,-0.1275439,-0.01793127,-0.1920401],[0.09701673,0.21602093,0.46733101,0.01290809,-0.18504242,0.35788548,0.22562116,0.15597746,-0.08902086,0.04758394,-0.25556044,0.26660981,-0.21275422,-0.05753112,0.13836138,-0.01478971,0.10654456,-0.22063319,0.04708575,0.04588048,0.10651209,-0.17503403,-0.18879675,-0.13947613],[-0.04435724,-0.16426065,-0.02175061,0.0553175,-0.11075155,-0.35726951,0.15302392,0.12074293,0.0121032,-0.1218139,0.21057658,-0.13012774,-0.03728145,-0.08267849,0.03934119,0.04450055,-0.33845552,0.14803579,0.2791356,0.02707564,-0.09597636,-0.19672362,0.13111552,-0.19320391],[0.00317784,-0.223968,0.06979635,-0.04044782,0.16582255,-0.27908189,-0.03223271,-0.08025978,-0.03965239,0.21433429,0.30928769,-0.12643346,-0.38520726,0.01581944,-0.18570527,0.02781281,-0.13554316,0.03508901,-0.22750512,0.12449509,-0.10185167,-0.54775038,0.23793402,0.06238892],[0.00220183,-0.05053755,0.17235321,0.14446897,0.20626682,0.01497166,0.10011137,0.03409317,-0.00365882,0.15221623,0.10613235,-0.02227056,-0.27394971,-0.0997488,0.1235059,0.36833477,0.10713677,0.07601812,-0.06473218,-0.04060623,0.12834166,-0.54514752,-0.18676887,0.04815395],[0.07772422,-0.08948382,0.05698946,0.28728707,0.25690841,0.1415039,-0.01488587,-0.14472193,-0.01846884,-0.40072041,-0.30638699,-0.13532229,-0.1892029,0.18774976,-0.14752989,0.23970215,-0.2110205,0.27844834,-0.16799909,-0.14900217,-0.59447512,-0.13229945,-0.22491257,0.11064053],[0.04668059,0.08726918,-0.13748999,-0.15519255,-0.26463929,0.17760163,-0.17287042,0.12141633,-0.14059986,-0.11291031,-0.01344755,0.18681075,0.08630376,-0.01852687,-0.09498554,0.15341154,-0.01491148,0.22276161,-0.08972517,-0.15620046,-0.0157167,0.07858448,-0.07282716,-0.11156986]],"b":[-0.20135885,-0.34445438,0.34239605,-0.39040331,-0.31401478,-0.46681377,-0.00953049,-0.05873105,0.00838292,0.47922295,0.43375405,0.14091501,-0.35997382,0.19515823,0.07122558,0.32381231,0.09712828,-0.01356997,0.07420486,0.02923787,0.31321666,-0.06669133,0.26293658,-0.16105713],"v":[[-0.12915447,0.0224639,0.21152199,0.13653013,-0.20501828,-0.04643453,0.11572541,0.01266548,-0.21042375,0.12584672,0.28017059,0.1333491],[0.05017611,-0.05959863,0.21111477,-0.10889524,0.14197129,0.05850215,0.24431231,-0.12682855,-0.0638239,-0.12015026,0.21281624,-0.13972136],[-0.10236149,0.16610826,0.32892833,-0.04385095,0.00080301,0.14440702,0.1887822,-0.11891678,-0.13014285,0.07113486,0.25607745,-0.2310236],[-0.08855095,-0.21620778,0.32171245,0.17950851,-0.12353384,-0.21316174,0.18955573,0.16817158,-0.19243522,-0.2068426,0.22124995,0.00206486],[-0.0930957,-0.12564661,-0.13542046,0.26624356,-0.01435015,-0.0551309,0.10787198,0.201028,-0.20207989,-0.20723805,0.0730992,0.27055905],[0.08625235,0.03591896,0.25659392,-0.26371598,-0.05250433,-0.09320334,0.31536185,-0.1931209,-0.01722065,-0.1031291,0.24348809,-0.12265245],[-0.19484574,0.02573132,0.11473706,-0.0616918,-0.19793656,0.05207463,0.10215897,-0.12075324,-0.18546197,-0.01325461,0.01839392,0.04131236],[0.12425535,-0.13505925,-0.00785494,0.07060969,-0.09473471,-0.06555371,0.08415765,-0.14329138,0.13351776,0.03049062,0.2529112,-0.21085714],[0.31433535,-0.1272418,0.0941608,0.02514554,0.16965619,0.01502026,0.16361641,0.01734987,0.06470208,0.02638552,-0.0610324,-0.08211206],[0.25874833,0.10013509,-0.16674924,-0.09932129,0.19298561,0.17035713,-0.26869251,-0.11648997,0.03948381,0.07430329,-0.1452486,-0.20060478],[-0.03432412,0.05760934,-0.3757126,0.18806888,-0.02288721,0.08781809,-0.30368239,0.08241175,0.04300821,0.01864565,-0.4673515,0.11237144],[0.11098084,-0.02668472,0.19635073,-0.24973521,0.06064321,0.123904,0.09182299,-0.33874933,-0.01032972,0.14189594,0.12966757,-0.25446397],[-0.28762023,-0.25341185,-0.09164226,0.1500348,-0.10726469,-0.08241618,-0.09122342,0.29250827,-0.25317393,-0.17774184,0.09012407,0.09229835],[-0.17519614,-0.04570878,-0.11291367,0.42307486,-0.14986333,0.03066944,-0.07092553,0.13320232,-0.20136082,-0.11232933,-0.11766096,0.27583636],[0.12718906,-0.02718133,0.21953261,-0.13739451,0.20115759,0.10729245,0.241674,-0.4154936,0.06532178,-0.00701632,0.10777736,-0.30723188],[0.02200653,0.09144901,0.19591677,-0.14662279,0.01947097,0.10043579,0.07088473,-0.14048141,0.17809821,0.22118616,0.09825128,-0.15831183],[-0.18383027,-0.0519032,0.20807755,0.05899114,-0.02818405,0.03924769,0.1999007,0.0275747,-0.00707147,0.05169469,0.12959317,-0.39111722],[-0.06262716,-0.44384676,-0.20241862,0.30021421,0.0033477,-0.26641826,-0.08778975,0.33059461,0.02631135,0.03152403,-0.17711147,0.23828367],[0.18775867,0.23181386,-0.15623338,-0.15922754,0.05870172,0.06960521,-0.10638135,-0.22732428,0.13561518,0.21010946,-0.10285761,-0.20797763],[0.18586106,0.01721729,-0.14360802,-0.18033656,0.24292792,0.03602831,-0.19511225,-0.08886375,0.16196771,-0.04515617,-0.00400883,-0.10499728],[0.09386887,0.03915244,0.14214723,-0.23074536,0.14352604,-0.04311969,0.29551848,-0.19892212,0.2353439,0.17620759,0.22469149,-0.30113087],[-0.09023352,-0.05457927,0.13136322,0.20322583,-0.16540923,-0.1090414,0.13455429,0.12671181,-0.12929302,-0.08038439,0.01863084,0.21949863],[0.24817829,0.10194704,-0.36552361,0.09484604,0.11946704,0.02510187,-0.37171386,-0.12312791,0.19110909,0.07239075,-0.33751784,0.02534705],[-0.09459235,0.07589649,-0.00204952,0.16144676,-0.20175852,-0.09466259,-0.11712565,0.031599,0.00072932,0.02565625,0.09713868,0.04612463]],"c":[-0.14404495,-0.10375927,0.04137594,0.15818489,0.0282868,0.11560741,-0.11695616,0.03102037,0.0983022,0.21966057,-0.24864386,-0.03260582],"report":{"split":1797189868,"stop":1797192017,"live":1797192047,"regularOnly":true,"train":7420,"test":509,"tokens":77,"older":274,"loss":[0.6540618991358313,0.6522090287316489,0.6584769904862188],"base":[0.7404747226951565,0.7253984619080165,0.7098657720079848]},"windows":[[2,3],[4,6],[7,10]],"head":[[-0.00189023,-0.00362828,-0.00436037,-0.00595367,-0.00554422,-0.00659287,-0.00654524,-0.00823431,-0.00956084,-0.00962394,-0.00991064,-0.01015656,-0.01269739,-0.01574453,-0.01684467,-0.01570984,-0.01726094,-0.01753642,-0.01630221,-0.0158471,-0.01535896,-0.01571552,-0.01240925,-0.01234737,-0.01429883,-0.01098895,-0.01363162,-0.01439636,-0.01572816,-0.01695868],[-0.00673793,0.00641436,-0.00023659,-0.00073864,0.00687551,0.00657764,0.00383768,0.00759587,0.00622776,0.00321249,0.00592453,0.00215131,0.00220156,0.01208853,0.0115488,0.00966571,0.01803975,0.01643572,0.0103949,0.01721733,0.01360835,0.01206267,0.01322401,0.01104986,0.00659291,0.01328183,0.00883536,0.00405409,0.00945302,0.00549393],[-0.00621946,0.00679688,0.00174461,-0.00075081,0.00156165,0.0004024,-0.00169874,-0.00510862,-0.00743847,-0.0088369,-0.00157277,-0.00366456,-0.01061641,-0.00024669,-0.00638989,-0.00861775,-0.00562174,-0.0082249,-0.00962045,-0.00117129,-0.00362753,-0.00807819,-0.00379406,-0.00933151,-0.01269968,-0.00986208,-0.01342835,-0.01559929,-0.01163045,-0.01353362],[0.00023117,0.001572,0.0021888,0.0021642,0.00153474,0.00080388,0.00057592,0.0013956,0.00165342,0.00222984,0.00485648,0.00673651,0.00593243,0.00348212,0.00271482,0.00191412,0.0024419,0.0014082,0.00078437,0.00023586,-0.00036618,-0.00105737,0.00107105,0.0017001,0.00353096,0.00084455,0.0027124,0.00322452,0.00368395,0.00385188],[-0.00118588,0.00292673,2.252e-05,4.116e-05,-0.00017549,0.00091428,0.00061556,-0.00269677,-0.0033594,-0.00321995,-0.01012791,-0.01093769,-0.01100755,-0.01156245,-0.0110815,-0.01080447,-0.01079988,-0.0114274,-0.0122484,-0.01076398,-0.0126168,-0.01238324,-0.01578099,-0.01670171,-0.01633175,-0.01909126,-0.02025409,-0.02165516,-0.02103971,-0.02327988],[-0.00493725,-0.00318348,-0.00824938,-0.01032681,-0.00592912,-0.00738361,-0.00540277,-0.00560837,-0.00476668,-0.00629732,-0.00229375,-0.003898,-0.00478042,-0.00611104,-0.00634982,-0.00800412,-0.00648009,-0.00853267,-0.00815943,-0.00491438,-0.00624685,-0.00649296,-0.00452376,-0.00524273,-0.00585601,-0.00577132,-0.00693529,-0.00950486,-0.00388708,-0.00684436],[-0.00954022,0.00339976,-0.00588589,-0.00850638,0.00137267,-0.00159884,-0.00484402,0.00687859,0.00364291,-0.002239,0.00316655,-0.00216462,-0.00142557,0.00781182,0.00721618,0.00345962,0.0125851,0.00902776,0.00441059,0.01087016,0.00690811,0.00522177,0.00760573,0.00471267,0.00019313,0.00429192,-2.645e-05,-0.00404545,0.005439,0.00118317],[-0.00270456,0.01121352,0.00872295,0.00637926,0.01836037,0.01378053,0.00776153,0.02452688,0.01961606,0.01158939,0.02291282,0.01646609,0.01037102,0.01902699,0.01368799,0.00758297,0.01434287,0.01003266,0.00809417,0.00887966,0.00688606,0.00604051,0.01439781,0.01359924,0.01258677,0.01754182,0.0180079,0.01747572,0.02092558,0.02123642],[0.0093917,0.00531886,0.0140991,0.01471102,0.01414788,0.01500391,0.01774246,0.01525106,0.01680615,0.01866236,0.01346744,0.01635656,0.01535872,0.01145016,0.0102475,0.0096588,0.00425469,0.00325146,0.00671208,0.00767305,0.00967945,0.00730849,0.00213188,-0.00094326,0.00348491,-0.00847677,-0.0039837,0.00046349,-0.00674268,-0.00263874],[-0.00283754,-0.00453714,-0.00527556,-0.00423179,-0.00255228,-0.00140462,-0.00288987,-0.00081793,-0.00127964,-0.00442157,0.00197523,0.00017223,-0.00195174,-0.00206226,-0.00322627,-0.00318848,-0.00342867,-0.00314207,-0.00330446,-0.00131609,-0.00110607,-0.00149873,0.00331394,0.00311511,-0.00026565,-0.00032116,-0.00186777,-0.00218975,-0.00457049,-0.00445565],[-3.753e-05,-0.00352503,-0.00488935,-0.00308469,-0.00422531,-0.00165032,0.00119938,-0.00249656,0.00097918,0.00356063,0.00056882,0.00234541,0.00348518,-0.00464203,-0.00300399,-0.00427708,-0.00550822,-0.00654506,-0.00489946,-0.01119465,-0.01013712,-0.00804127,-0.00938702,-0.00764776,-0.0052464,-0.0049079,-0.0028878,-0.001512,-0.00027774,0.00161577],[5.142e-05,0.00493671,0.00422029,0.0049561,0.00953491,0.00954999,0.00893748,0.01636641,0.01502215,0.01214345,0.00907301,0.00780494,0.007829,0.01070182,0.01066681,0.0095161,0.01205323,0.01019857,0.00782789,0.00862449,0.00589062,0.00637403,0.00165818,0.00185815,0.00340414,-0.00353996,-0.00274137,-0.00392309,-0.00367553,-0.00597677],[-0.00739339,0.00052416,-0.00624044,-0.00878506,0.00057965,-0.00259338,-0.00603354,-0.00275611,-0.00528393,-0.00799654,-0.00272689,-0.00578765,-0.00425802,-0.00131603,-0.00029639,-0.00209635,0.00247746,-0.00025274,-0.00255336,-7.272e-05,-0.00292911,-0.00486226,0.00051607,-0.00278381,-0.00616258,-0.0050177,-0.00782245,-0.01166153,-0.00470164,-0.0086094],[-0.00468078,0.00168849,-0.00350639,-0.00303733,-0.00471529,-0.00554879,-0.00609516,0.00095124,-0.00056941,-0.00288758,0.00231186,0.00093026,-0.00110085,0.0043586,0.001908,0.00056792,0.00640429,0.00482284,0.00123235,0.0082505,0.00479464,0.00506496,0.00630548,0.0068049,0.00517391,0.00881997,0.00797794,0.00749978,0.00922909,0.00904689],[-0.00637371,-0.0139161,-0.02088085,-0.0170749,-0.01714611,-0.01444169,-0.01310553,-0.01119086,-0.01073795,-0.00872048,-0.00350479,-0.00150051,-0.00106902,0.00108473,0.00072858,0.00255449,0.00039917,0.00225445,0.00086659,0.0071385,0.00652265,0.00967131,0.00702057,0.01164048,0.0093831,0.01762539,0.01601241,0.01892946,0.01498125,0.01816956],[-0.00454174,0.01782407,0.01451504,0.01100719,0.01731982,0.01294068,0.00699311,0.01517955,0.01137686,0.00861361,0.0098709,0.00698988,0.00834984,0.00626423,0.008752,0.00410862,0.01858071,0.01356772,0.00943165,0.0075763,0.00429819,0.00334048,0.00811641,0.00753935,0.00550473,0.012289,0.01057475,0.00616501,0.0150555,0.01090725],[-0.0085832,0.02284046,0.01458984,0.00931385,0.01831502,0.01291813,0.00882188,0.01794144,0.01440951,0.01196042,0.01920688,0.01639977,0.0118992,0.01510583,0.01118478,0.0071192,0.01341642,0.00951631,0.00702347,0.01108779,0.00852327,0.00639978,0.01664567,0.01341199,0.01068804,0.01756443,0.0145215,0.01078888,0.0176949,0.01531628],[-0.00544233,0.01050115,0.00592522,0.00653419,0.01267603,0.0134088,0.01120108,0.01636808,0.01485825,0.01235707,0.02053376,0.01757592,0.01595495,0.02684699,0.02669706,0.02601507,0.03331202,0.03228671,0.03210264,0.03522728,0.03598664,0.03607564,0.03411422,0.03400753,0.02997887,0.03379898,0.03056071,0.02963753,0.02696677,0.02596772],[0.00125759,0.00670603,0.00845328,0.0099554,0.00249359,0.00408855,0.00486243,0.00391215,0.00511253,0.00449429,0.00372449,0.00274619,0.00280479,-0.00047592,0.00214532,0.00415494,0.00348797,0.00574972,0.00734018,0.00175764,0.00401081,0.00546259,0.00819649,0.00996025,0.01085065,0.00952858,0.01159615,0.01281312,0.0046889,0.0071262],[-0.00066139,-0.00069611,-0.00025187,0.00260596,-0.00448187,-0.0020292,-0.00188294,-0.00569774,-0.00428016,-0.00385469,-0.00599976,-0.00616518,-0.00339158,-0.00578988,-0.00200987,0.00078067,0.00380417,0.00608568,0.0038231,-0.0002033,-0.00094726,0.00262783,0.00207492,0.00669879,0.00601571,0.00994825,0.00872042,0.00479876,0.00730283,0.00368377],[0.00132886,0.00172878,0.0023542,0.00228684,-0.00274979,-0.00224023,-0.00068724,-0.00498439,-0.00396049,-0.00033536,-0.00552146,-0.0024973,0.00124866,0.00246042,0.00681474,0.01037543,0.00919422,0.01174197,0.01626409,0.0112093,0.0149917,0.01911017,0.00976372,0.01422949,0.01694966,0.00963399,0.0113475,0.01314669,0.00875343,0.00864274],[-0.00222737,0.00760958,0.00572113,0.00436655,0.00701131,0.00622748,0.00260348,0.00625277,0.00313806,0.00010204,0.00532385,0.00213581,-0.00301689,0.00281805,-0.00129693,-0.00472637,0.00373583,0.00052285,-0.00165085,0.0007329,-0.00122112,-0.0037296,0.00149274,-0.00066243,-0.00301406,0.0043593,0.00186738,-5.823e-05,0.00431628,0.00207529],[0.00190675,-0.00101578,-9.666e-05,0.00169443,0.00016457,0.00105532,0.00295054,0.00153943,0.00187297,0.00333453,-0.00086617,-2.304e-05,-0.00095599,-0.00244403,-0.00191765,-0.0011242,-0.00390402,-0.00396697,-0.00166053,-0.00387063,-0.00378258,-0.00218535,-0.00683378,-0.00582486,-0.0026039,-0.00429095,-0.0022377,-0.00053756,-0.00182031,-0.00074105],[-0.01375905,0.0075242,-0.00370596,-0.00762209,0.00329951,-0.00200099,-0.00860311,0.00774593,0.00190783,-0.00510181,0.01050223,0.00497808,-0.00048606,0.01270457,0.00687732,0.00291326,0.01109544,0.00828334,0.00296057,0.01556723,0.01069643,0.00594991,0.01744127,0.01347773,0.00863736,0.01586674,0.01269024,0.00912033,0.01592271,0.01328031],[0.01194929,-0.01905085,-0.00698288,0.00047134,-0.01424925,-0.00611121,0.00136274,-0.01436544,-0.00699311,-0.00105046,-0.01732802,-0.01110001,-0.00276718,-0.0181382,-0.01019042,-0.00371613,-0.01957507,-0.0127312,-0.00728814,-0.01936926,-0.01346031,-0.00765438,-0.02215164,-0.01619634,-0.01069298,-0.02593048,-0.02040144,-0.01587568,-0.02822811,-0.02355645]],"headSamples":7420};
