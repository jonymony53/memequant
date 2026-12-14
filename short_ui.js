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
