function scenarioPanel(plot,replay){
 const L=LightweightCharts;
 const ghost=plot.addSeries(L.CandlestickSeries,{lastValueVisible:false,priceLineVisible:false,upColor:'#80bcff55',downColor:'#ab91ff44',borderUpColor:'#80bcff',borderDownColor:'#b09aff',wickUpColor:'#80bcff',wickDownColor:'#b09aff'});
 const actual=plot.addSeries(L.LineSeries,{color:'#ffd077',lineWidth:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false});
 $('monitorChart').insertAdjacentHTML('beforebegin','<section id="sim"><div class="row"><label><input id="ghostOn" type="checkbox" checked> Scenario · 30s</label><span id="simStatus"></span>'+(replay?'<button id="realPath">Show actual path</button>':'<a href="#replay">Open test case ↗</a>')+'</div><div id="simData"></div></section>');
 let show=false,key='',last;
 function draw(f,points,step){
  last=[f,points,step];
  const tip=points.at(-1),reason=step!==5?'Choose 5s for six scenario candles':enStatus(f?.reason)||(!f?.candles||!tip?'Restart server for scenarios':'');
  const enabled=$('ghostOn').checked&&!reason;
  const stamp=[enabled,show,reason,f?.t,tip?.close,f?.p].join('|');
  if(stamp===key)return;
  key=stamp;
  $('simStatus').textContent=reason||(!enabled?'Hidden':(replay?'TEST · ':'')+'Blue / purple = simulated · from '+date(f.t).slice(11)+' UTC');
  if(f?.swap && $('ghostOn').checked){
    const s=f.swap;
    const values={'Buys · 10s':s.buy.toFixed(2)+' SOL','Sells · 10s':s.sell.toFixed(2)+' SOL','Buy share':s.flow==null?'–':pct(100*s.flow),'Addresses':s.actors};
    if(enabled){
      values['Median 30s']=pct((f.candles[5][2]-1)*100);
      values['Higher']=pct(f.p*100);
      values['Low ≤ −20%']=pct(f.dump*100);
    }
    $('simData').innerHTML='<div class="stats">'+stats(values)+'</div><small>PumpSwap · '+s.count+' Trades in 10s · '+(enabled?f.n+' comparable tokens · experimental, unverified':'Live order flow · scenario requires 15 similar tokens and sufficient activity')+'</small>';
    if(!enabled){ghost.setData([]);actual.setData([]);return}
  }
  if(!enabled){ghost.setData([]);actual.setData([]);$('simData').innerHTML='';return}
  let open=tip.close;
  const bars=f.candles.map(([h,l,c],i)=>{
    const close=c*tip.close;
    const bar={time:tip.time+5*(i+1),open,high:Math.max(h*tip.close,open,close),low:Math.min(l*tip.close,open,close),close};
    open=close;return bar;
  });
  ghost.setData(bars);
  actual.setData(show&&f.actual?[{time:tip.time,value:tip.close},...f.actual.map((v,i)=>({time:bars[i].time,value:tip.close*v[2]}))]:[]);
  if(f.swap)return;
  const r=f.report,info=f.info,rel=x=>pct(100*(x-1)),prob=x=>pct(100*x);
  const items={'Median 30s':rel(f.candles[5][2]),'Higher · model':prob(f.p),'Higher · market':prob(f.base),'Low ≤ −20%':prob(f.dump)};
  const a=f.pattern,e=info.early;
  if(a){
    items['High ≥ +30%']=a.rally+'/'+f.n;
    if(e.valid){
      items['Early buyers exited']=a.exits+'/'+a.eligible;
      items['≥80% held']=a.held+'/'+a.eligible;
      if(!a.eligible)items['Early buyers exited']=items['≥80% held']='pending';
    }
  }
  const expanded=$('simData').querySelector('details[open]');
  if(show&&f.actual)items['Actual · 30s']=rel(f.actual[5][2]);
  $('simData').innerHTML='<div class="stats">'+stats(items)+'</div><small>'+info.age+' s since pool creation · '+info.groups+' Groups · '+info.linked+' linked buyers · '+info.others+' other active addresses · '+f.same+'/'+f.n+' cases with ≥2 shared linked wallets</small>'+
  (a?'<p>'+e.count+' Buyers in first 3s · '+(e.retained==null?'Balance unclear':prob(e.retained)+' of buys remaining after sales')+' · '+(e.first==null?'no sale yet':'first sale '+e.first+' s · '+(e.rebuy?'Rebuy':'no rebuy'))+' · '+e.new+' new buyers in 10s'+(e.valid?(a.eligible<10?' · few comparisons':'')+(a.seconds?' · median for completed exits only '+a.seconds+' s':''):' · no eligible open cohort')+'</p>':'')+
  (info.first?'<p>First observed group seller in the last '+link(info.first)+' · '+(info.rebuy?'Rebuy detected':'no rebuy yet')+' · '+info.remaining.length+' no sale</p>':'')+
  '<details><summary>Comparison, uncertainty and test quality</summary><p>Middle 80% of 30s outcomes · '+rel(f.band[0])+' to '+rel(f.band[1])+'. '+f.n+' similar earlier mints. Each candle shows median high, low and close relative to the starting price. The projection begins at the last trade, spans six chart positions and updates with new trades.</p>'+
  '<p>Joint early buys on at least three earlier tokens and at least 25% of early entries for the less frequent wallet. No ownership attribution. Group share of 10s volume · '+prob(info.share)+'. Estimated net buys since launch · '+prob(info.balance)+' of an assumed 1 billion tokens. Transfers excluded.</p>'+
  (a?'<p>Comparison at '+a.age+' s pool age · '+a.coverage[0]+' of '+a.coverage[1]+' active archive cases with a subsequent price. Higher after 30s using patterns only '+prob(a.anon)+'. Exit and hold use behavioral patterns only. Early buyers may be unrelated. Exit requires a simultaneous reduction of at least 99% of each open net position. Hold requires at least 80% of initial combined holdings throughout 30 seconds. Swaps only. Migrations are not tracked.</p>':'')+
  (r.events?'<p>Brier score for market / patterns / with wallets<br>'+Object.entries(r.events).map(([k,v])=>({rise:'High',drop:'Low',exit:'Exit',hold:'Hold'})[k]+' · '+v.hits+'/'+v.n+' · '+v.brier.map(n=>n.toFixed(4)).join(' / ')).join('<br>')+'</p>':'')+
  info.clusters.map((ws,i)=>'<small>Group '+(i+1)+' · '+ws.map(link).join(' · ')+'</small>').join('')+
  (info.first&&info.remaining.length&&f.follows[1]?'<p>In '+f.follows[0]+' of '+f.follows[1]+' comparison cases with a sale, all other members sold at least once within 30s. Rebuys may occur in this subset.</p>':'')+
  '<p>Chronological test · '+r.n+' mints. Direction accuracy with wallets '+prob(r.wallet.accuracy)+', market only '+prob(r.market.accuracy)+', always flat or down '+prob(1-r.up)+'. Brier score (lower is better) · '+r.wallet.brier.toFixed(3)+' versus '+r.market.brier.toFixed(3)+'. No demonstrated edge. Only windows with subsequent prices count. Selection may bias results.</p></details>';
  if(expanded)$('simData').querySelector('details').open=true;
 }
 $('ghostOn').onchange=()=>{if(last)draw(...last)};
 if(replay)$('realPath').onclick=()=>{show=!show;$('realPath').textContent=show?'Gold · hide actual path':'Show actual path';draw(...last)};
 return draw;
}
