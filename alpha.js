const caShared={};
// Combine Solana balances (brief) with matched groups (details) once both have loaded.
function caGroupSupply(){
 const {balances,supply,groups,m}=caShared;
 if(!balances||!groups||!supply||caShared.gm!==m)return;
 const members=new Set(groups.flatMap(g=>g.ws)),checked=[...members].filter(w=>Number.isFinite(balances[w]));
 const held=sum(checked.map(w=>balances[w]))*100/supply;
 groups.forEach((g,i)=>{const el=document.querySelector('.gsupply[data-i="'+i+'"]');if(!el)return;
  const c=g.ws.filter(w=>Number.isFinite(balances[w]));el.textContent=c.length?' · holds '+pct(sum(c.map(w=>balances[w]))*100/supply)+' of supply':''});
}
let alphaChart;
function clearAlpha(){alphaChart?.remove();alphaChart=null}
function brief(a,ticket,online){
 const root=$('caBrief'),wallets=Object.keys(a.known),open=wallets.filter(w=>a.known[w].age!=null);
 const metric=(title,x,n,style='')=>'<div><small>'+title+'</small><strong class="'+style+'">'+(n>=20?num(Math.round(x*1000/n)/10)+' %':'–')+'</strong><small>'+(n?x+' / '+n+(n<20?' · insufficient':''):'no data')+'</small></div>';
 const ratio=p=>!p?'–':(p[1]>=20?num(Math.round(1000*p[0]/p[1])/10)+' % · ':'')+p[0]+' / '+p[1];
 const windows=[30,60].map(h=>{
 const [,n,u,d,k]=a.market?.windows.find(row=>row[0]===h)||[h,0,0,0,0];
 return '<div class="alphaLine"><b>'+h+' s</b>'+metric('Price up',u,n,'positive')+metric('Price down',d,n,'negative')+metric('Low ≤ −20%',k,n,'negative')+metric('First sale',...a.sales[h])+'</div>';
 }).join('');
 const key=a.market?.key;
 root.innerHTML='<section class="pad caTop"><div class="row"><h2>'+esc(a.name===a.m?short(a.m):a.name)+'</h2><code class="dim">'+short(a.m)+'</code><small id="ageTrade"></small><a href="#watch@'+a.m+'">Open in Axiom Live →</a><button id="nowCA">Refresh</button></div>'+
 '<span class="cgNote">Trades and pools: Data by CoinGecko API · balances: Solana RPC</span><div class="kpis"><div class="kpi big"><small>Supply held by known wallets</small><b id="kpiHeld">…</b><span id="kpiHeldSub">checking Solana</span></div><div class="kpi"><small>Known wallets in token</small><b>'+wallets.length+'</b><span>traded here and on earlier tokens</span></div><div class="kpi"><small>Held by operator clusters</small><b id="kpiGroups">…</b><span id="kpiGroupsSub">matching clusters</span></div><div class="kpi"><small>Largest known holder</small><b id="kpiTop">…</b><span id="kpiTopSub"></span></div></div>'+
 ''+
 '<div class="row"><h2 id="held">Trades of known wallets</h2><small id="stamp">Checking Solana…</small></div>'+
 '<div class="row"><b id="chartKind">Price · USD</b><select id="alphaStep"><option value="1">1 s</option><option value="5">5 s</option><option value="15">15 s</option><option value="60">1 min</option></select><select id="alphaWho"><option value="">Known wallets</option></select></div>'+
 '<div id="alphaCanvas" style="height:355px"></div><small>Data by CoinGecko API · B = buy · S = sell · UTC · candles from sampled swaps <a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a></small><details id="alphaHolders"><summary>Supply by wallet</summary><div id="holdList"></div></details></section>';
 $('nowCA').onclick=()=>caView(a.m,++nav,true);
 function age(){
  if(!root.isConnected||ticket!==nav)return;
  const seconds=Math.max(0,Date.now()/1000-a.last);
  $('ageTrade').textContent=(seconds>30?'Archive · ':'Snapshot · ')+date(a.last)+' UTC · last trade '+dur(Math.floor(seconds));
  $('ageTrade').className=seconds>30?'negative':'';
  setTimeout(age,5000);
 }
 age();
 let supply=a.circulating||0;
 function plot(){
  clearAlpha();
  const L=LightweightCharts,step=+$('alphaStep').value,who=$('alphaWho').value;
  const bars=new Map(),marks=new Map();
  for(const [w,t,s,b,p] of mqTrades(a.ticks)){
   const time=t-t%step,v=p*(supply||1);
   if(!bars.has(time))bars.set(time,{time,open:v,high:v,low:v,close:v});
   const bar=bars.get(time);bar.high=Math.max(bar.high,v);bar.low=Math.min(bar.low,v);bar.close=v;
   if(who?w===who:a.known[w]){
    const id=time+'-'+b;
    if(!marks.has(id))marks.set(id,{time,position:b?'belowBar':'aboveBar',color:b?'#88c8af':'#e99191',shape:b?'arrowUp':'arrowDown',text:'',size:.55});
    const marker=marks.get(id);marker.text=(b?'B ':'S ')+(1+Number(marker.text.slice(2)));
   }
  }
  $('chartKind').textContent=a.circulating?'Market cap · USD · estimated circulating supply':supply?'FDV · USD · price × total supply':'Price · USD · supply unavailable';
  alphaChart=L.createChart($('alphaCanvas'),{autoSize:true,layout:{background:{color:'#101010'},textColor:'#aaa'},grid:{vertLines:{color:'#222'},horzLines:{color:'#222'}},timeScale:{timeVisible:true,secondsVisible:step<60,maxBarSpacing:32}});
  const series=alphaChart.addSeries(L.CandlestickSeries,{priceFormat:{type:'custom',minMove:supply?.01:1e-12,formatter:v=>supply?usd(v):v.toPrecision(5)},upColor:'#8dbbad',downColor:'#cb8980',borderVisible:false,wickUpColor:'#8dbbad',wickDownColor:'#cb8980'});
  series.setData([...bars.values()].sort((a,b)=>a.time-b.time));L.createSeriesMarkers(series,[...marks.values()].sort((a,b)=>a.time-b.time));mqFrame(alphaChart,bars.size);
 }
 $('alphaWho').onchange=$('alphaStep').onchange=plot;
 wallets.forEach(w=>$('alphaWho').add(new Option(label(w),w)));
 $('alphaStep').value=a.last-a.start>600?'15':a.last-a.start>150?'5':'1';
 plot();
 async function balances(refresh){
  const res=await fetch('/supply?'+new URLSearchParams({m:a.m,online:+online}),{headers:refresh?{'X-MemeQuant':'refresh'}:{}});
  if(!res.ok)throw Error();
  return res.json();
 }
 (async()=>{
  let r=await balances(false);
  if(ticket!==nav)return;
  if(!r.total||online&&Date.now()/1000-r.asof>15)r=await balances(true);
  if(ticket!==nav)return;
  if(!r.total)throw Error();
  supply=a.circulating||r.total;
  const amount=w=>r.balances[w],sorted=wallets.slice().sort((x,y)=>amount(y)-amount(x));
  const ok=sorted.filter(w=>Number.isFinite(amount(w)));
  $('held').textContent='Trades of known wallets';
  const heldPct=sum(ok.map(amount))*100/supply,holding=ok.filter(w=>amount(w)>0);
  $('kpiHeld').textContent=pct(heldPct);$('kpiHeld').className=heldPct>=20?'negative':'';
  $('kpiHeldSub').textContent=holding.length+' of '+ok.length+' checked wallets still hold';
  const top=sorted.find(w=>amount(w)>0);
  $('kpiTop').textContent=top?pct(100*amount(top)/supply):'–';$('kpiTopSub').innerHTML=top?link(top):'no known holder';
  caShared.m=a.m;caShared.balances=r.balances;caShared.supply=supply;caGroupSupply();
  $('stamp').textContent=(r.warning?'Last request failed · ':'')+'Standard accounts · '+date(r.asof)+' UTC';
  $('holdList').innerHTML='<p>Standard token accounts only for known addresses in this sample. Additional accounts and external transfers are outside coverage.</p>'+grid(['Wallet','Token','Supply','Previous mints','Sale within 30s','Sale within 60s'],sorted.map(w=>[link(w),num(amount(w)),amount(w)==null?'–':num(100*amount(w)/supply)+' %',a.known[w].n,ratio(a.known[w].rates?.[0]),ratio(a.known[w].rates?.[1])]));
  plot();
 })().catch(()=>{if(ticket===nav){$('stamp').textContent='Balances unavailable';$('holdList').textContent='Solana data unavailable.';['kpiHeld','kpiGroups','kpiTop'].forEach(k=>$(k)&&($(k).textContent='–'));$('kpiHeldSub')&&($('kpiHeldSub').textContent='Solana balances unavailable')}});
}
