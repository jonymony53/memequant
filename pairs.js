let pairPage=0,pairSeq=0,pairDelay;
const tips={large:'Both addresses typically spend at least $250 per trade.',slot:'One address repeatedly buys in the next Solana slot. Independent bots can do this too.',both:'At least three tokens with closely timed entries and exits.',early:'Broad buying with limited overlap. Check how often both enter early.',tight:'High overlap and repeated closely timed buys.',launch:'At least one wallet appears in the launch event. Open the pair for details.',fund:'Shared SOL inflows are a clue. Transfer history is limited.',all:'At least three shared mints in the current sample.'};
const arrow=s=>s.follow?(s.follow>0?'→ ':'← ')+Math.abs(s.follow):'0';
async function loadPairs(){
 const ticket=++pairSeq,filter=$('pattern').value;
 const r=await api('pairs',{filter,page:pairPage,a:$('addressA').value,b:$('addressB').value}).catch(warn);
 if(!r||ticket!==pairSeq)return;
 pairPage=r.page;
 $('pairTip').textContent=tips[filter];
 $('pairCount').textContent=num(r.n)+' pairs';
 $('pairPage').textContent=(r.page+1)+' / '+Math.max(1,Math.ceil(r.n/20));
 $('pairPrev').disabled=!r.page;$('pairNext').disabled=(r.page+1)*20>=r.n;
 $('pairCoverage').textContent=r.events+' verified launch events and '+r.transfers+' wallets checked for transfers. Targeted sample, not representative.';
 put('pairRows',r.items.map(s=>cell(['<a href="#+'+s.w+':'+s.p+'">'+esc(label(s.w))+' / '+esc(label(s.p))+'</a>',s.n,pct(s.j*100),s.buy,arrow(s),s.sellN?s.sell+'/'+s.sellN:'–',s.both,s.coverage?s.dev+'/'+s.coverage:'–',num(s.funding)])).join('')||'<tr><td colspan="9">No matches in this sample.</td></tr>');
}
for(const k of ['pattern','addressA','addressB'])$(k).oninput=()=>{clearTimeout(pairDelay);pairPage=0;pairDelay=setTimeout(loadPairs,250)};
$('pairNext').onclick=()=>{pairPage++;loadPairs()};
$('pairPrev').onclick=()=>{pairPage--;loadPairs()};
function showPair(c){
 const s=c.signal;
 $('subtitle').insertAdjacentHTML('beforeend','<div class="stats">'+stats({'Buy ±5s':s.buy+'/'+s.n,'Same slot':s.sameSlot,'Next slot':arrow(s),'Sell ±5s':s.sellN?s.sell+'/'+s.sellN:'–','Both':s.both,'Launch role':s.coverage?s.dev+'/'+s.coverage:'–','SOL sources':num(s.funding)})+'</div><small>A and B follow the order above. Δ = B minus A. Times refer to first visible trades. The arrow points from the earlier to the later wallet.</small>');
}
const txLink=(hash,name)=>'<a target="_blank" rel="noopener" href="https://solscan.io/tx/'+encodeURIComponent(hash)+'">'+name+' ↗</a>';
function showMint(c,m){
 const r=c.evidence[m];
 if(!r)return;
 const e=r.event;
 $('subtitle').insertAdjacentHTML('beforeend','<p id="proof">'+esc(M[m].name)+' · Δ buy '+dur(r.lag)+(r.h?' · Δ slots '+num(r.delta)+' · '+txLink(r.h[0],'Buy A')+' / '+txLink(r.h[1],'Buy B'):'')+' · Δ sell '+dur(r.sale)+'<br>'+(e?txLink(e.signature,'Launch')+' · User '+esc(label(e.launch_user))+' · Creator '+esc(label(e.creator)):'No verified CreateEvent in this sample')+'</p>');
 $('chartInfo').before($('proof'));
}
loadPairs();
