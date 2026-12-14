const scan=data.snapshot;
const known=new Set([...data.wallets,...data.trades.map(r=>r[0])]);
const poolIndex=new Map();
const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
for(const pool of scan.pools){
 pool.name=escapeText(pool.name);
 pool.accounts=new Map();
 pool.amount=0;
 for(const [w,t,side,value,tx] of pool.trades){
  if(!w)continue;
  const entry=add(pool.accounts,w,()=>({w,buy:0,sell:0,volume:0,log:[]}));
  entry[side]++;entry.volume+=value;entry.log.push({t,side,value,tx});
  pool.amount+=value;
  add(poolIndex,w,()=>new Set()).add(pool);
 }
 pool.known=[...pool.accounts.keys()].filter(w=>known.has(w)).length;
}
for(const p of scan.pools)p.overlap=[...p.accounts.keys()].filter(w=>poolIndex.get(w).size>1).length;
let current,focus,interval=60,tv,candles,volume,markers;
const poolLabel=p=>p.name+' · '+p.mint.slice(0,5);
const poolRank=w=>poolIndex.get(w).size;
const poolOrder=()=>el('poolOrder').value;
function poolList(){
 const q=el('poolQuery').value.trim().toLowerCase();
 const found=scan.pools.filter(p=>(p.name+' '+p.mint).toLowerCase().includes(q));
 found.sort((a,b)=>(poolOrder()==='volume'?b.amount-a.amount:b[poolOrder()]-a[poolOrder()])||b.known-a.known||b.accounts.size-a.accounts.size);
 options('poolList',found,current,p=>'<strong>'+p.name+'</strong><small>'+short(p.mint)+' · '+p.accounts.size+' addresses</small><small>'+p.overlap+' recurring · '+p.known+' known</small>',p=>selectPool(p));
 return found;
}
function accounts(){
 return [...current.accounts.values()].sort((a,b)=>poolRank(b.w)-poolRank(a.w)||Number(known.has(b.w))-Number(known.has(a.w))||b.volume-a.volume);
}
function selectPool(pool,preferred){
 current=pool;focus=pool.accounts.has(preferred)?preferred:accounts()[0]?.w;
 el('findAddress').value='';
 poolList();
 el('poolHead').textContent=pool.name.replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>');
 el('mintLink').innerHTML=link('token',pool.mint,short(pool.mint))+' · '+link('account',pool.pool,'Pool')+' · '+utc(pool.fetched||scan.timestamp).slice(0,16).replace('T',' ')+' UTC';
 el('poolStats').innerHTML=[['Trades',pool.trades.length],['Addresses',pool.accounts.size],['Recurring',pool.overlap],['Known',pool.known],['Sample volume',usd(pool.amount)]].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('');
 const matches=scan.pools.filter(p=>p!==pool).map(p=>{
  const shared=[...p.accounts.keys()].filter(w=>pool.accounts.has(w));
  return {p,shared,score:shared.length/(pool.accounts.size+p.accounts.size-shared.length)};
 }).filter(m=>m.shared.length).sort((a,b)=>b.shared.length-a.shared.length);
 el('matches').innerHTML=matches.map(({p,shared,score})=>'<tr><td><button data-pool="'+p.pool+'">'+poolLabel(p)+'</button></td><td>'+shared.length+'</td><td>'+fmt(100*score)+' %</td><td>'+shared.map(w=>'<button data-address="'+w+'">'+short(w)+'</button>').join(' · ')+'</td></tr>').join('')||'<tr><td colspan="4">Keine gemeinsamen Addresses auf den geladenen Siden.</td></tr>';
 renderChart();
 showAccount(focus);
}
function drawAccounts(){
 const q=el('findAddress').value.trim();
 el('poolWallets').innerHTML=accounts().filter(a=>a.w.includes(q)).map(a=>
 '<tr class="'+(a.w===focus?'chosen':'')+'"><td><button title="'+a.w+'" data-address="'+a.w+'">'+name(a.w)+'</button>'+(known.has(a.w)?' · known':'')+'</td><td>'+poolRank(a.w)+'</td><td>'+a.buy+' / '+a.sell+'</td><td>'+usd(a.volume)+'</td></tr>').join('')||'<tr><td colspan="4">No matches</td></tr>';
}
function showAccount(w){
 focus=w;drawAccounts();
 el('openWallets').textContent=known.has(w)?'View archived wallet ↗':'Wallet archive ↗';
 const info=current.accounts.get(w);
 el('focusName').innerHTML=info?link('account',w,name(w))+' · <span class="buy">▲ '+info.buy+'</span> / <span class="sell">▼ '+info.sell+'</span>':'No address';
 el('otherPools').innerHTML=info?[...poolIndex.get(w)].filter(p=>p!==current).map(p=>'<button data-pool="'+p.pool+'">'+poolLabel(p)+'</button>').join(' ')||'Observed in this pool only.':'';
 el('walletLog').innerHTML=(info?.log||[]).map(r=>'<tr><td>'+link('tx',r.tx,day(r.t)+' '+clock(r.t))+'</td><td class="'+r.side+'">'+(r.side==='buy'?'Buy':'Sell')+'</td><td>'+usd(r.value)+'</td></tr>').join('');
 el('tradeLog').scrollTop=0;
 updateMarkers();
}
const bucket=t=>Math.floor(t/interval)*interval;
const priceText=v=>Number(v.toPrecision(6)).toLocaleString('en-US',{maximumFractionDigits:14});
function renderChart(){
 const L=LightweightCharts;
 if(!tv){
  tv=L.createChart(el('tv'),{autoSize:true,layout:{background:{color:'#111111'},textColor:'#aaa',fontFamily:'monospace',fontSize:11},grid:{vertLines:{color:'#1d1d1d'},horzLines:{color:'#252525'}},timeScale:{timeVisible:true,secondsVisible:false,borderColor:'#363636'},rightPriceScale:{borderColor:'#363636'},crosshair:{mode:L.CrosshairMode.Normal}});
  candles=tv.addSeries(L.CandlestickSeries,{upColor:'#b9e8d5',downColor:'#eb978b',wickUpColor:'#b9e8d5',wickDownColor:'#eb978b',borderVisible:false,priceFormat:{type:'custom',minMove:0.01,formatter:priceText}});
  candles.priceScale().applyOptions({scaleMargins:{top:.14,bottom:.25}});
  volume=tv.addSeries(L.HistogramSeries,{priceScaleId:'volume',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});
  volume.priceScale().applyOptions({scaleMargins:{top:.84,bottom:0}});
  markers=L.createSeriesMarkers(candles,[]);
  tv.subscribeCrosshairMove(e=>showBar(e.seriesData.get(candles)||current.series.at(-1)));
 }
 const grouped=new Map();
 for(const [t,o,h,l,c,v] of [...current.bars].sort((a,b)=>a[0]-b[0])){
  const time=bucket(t);
  const bar=add(grouped,time,()=>({time,open:o,high:h,low:l,close:c,vol:0}));
  bar.high=Math.max(h,bar.high);bar.low=Math.min(l,bar.low);bar.close=c;bar.vol+=v;
 }
 current.series=current.supply?[...grouped.values()]:[];
 for(const bar of current.series)for(const k of ['open','high','low','close'])bar[k]*=current.supply;
 markers.setMarkers([]);
 candles.setData(current.series);
 volume.setData(current.series.map(b=>({time:b.time,value:b.vol,color:b.close>=b.open?'#39584e':'#65413d'})));
 tv.timeScale().fitContent();
 showBar(current.series.at(-1));
 Array.from(el('intervals').children).forEach((btn,i)=>btn.classList.toggle('active',interval===[60,300,900][i]));
}
function showBar(b){
 el('candleLabel').textContent=b?day(b.time)+' '+clock(b.time).slice(0,5)+ ' UTC · '+(current.basis.includes('FDV')?'FDV':'MC')+' ≈ USD · Supply snapshot   '+['open','high','low','close'].map(k=>k[0].toUpperCase()+' '+priceText(b[k])).join('  '):'No candles available';
}
function updateMarkers(){
 const times=new Set(current.series.map(b=>b.time));
 const counts=new Map();
 let missing=0;
 for(const r of current.accounts.get(focus)?.log||[]){
  const time=bucket(r.t);
  if(!times.has(time)){missing++;continue}
  add(counts,time,()=>({buy:0,sell:0}))[r.side]++;
 }
 const items=[];
 for(const [time,entry] of [...counts].sort((a,b)=>a[0]-b[0])){
  for(const side of ['buy','sell']){
   if(!entry[side])continue;
   const buy=side==='buy';
   items.push({time,position:buy?'belowBar':'aboveBar',color:buy?'#b4e1ce':'#f3ad9f',shape:buy?'arrowUp':'arrowDown',text:entry[side]>1?String(entry[side]):''});
  }
 }
 markers.setMarkers(items);
 el('markerInfo').textContent='▲ Buy · ▼ Sell · Count per candle for the selected address.'+(missing?' '+missing+' trades without matching candles.':'');
}
el('poolOrder').onchange=el('poolQuery').oninput=poolList;
el('findAddress').oninput=drawAccounts;
el('scanner').addEventListener('click',e=>{
 const {pool,address}=e.target.dataset;
 if(address)showAccount(address);
 if(pool)selectPool(scan.pools.find(p=>p.pool===pool),focus);
});
Array.from(el('intervals').children).forEach((btn,i)=>btn.onclick=()=>{interval=[60,300,900][i];renderChart();updateMarkers()});
el('fit').onclick=()=>tv.timeScale().fitContent();
el('openWallets').onclick=()=>{el('scanner').hidden=true;el('archive').hidden=false;wallet=known.has(focus)?focus:group[0];load(data.wallets.includes(focus))};
el('backScan').onclick=()=>{el('archive').hidden=true;el('scanner').hidden=false};
el('scanTime').textContent=scan.pools.length+' Pump.fun pools · '+fmt(poolIndex.size)+' Addresses · '+utc(scan.timestamp).slice(0,16).replace('T',' ')+' UTC';
selectPool(poolList()[0]);
