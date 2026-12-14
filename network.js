let net,mode='devs',focusWallet='',netPage=0;
const sol=n=>n.toLocaleString('en-US',{maximumFractionDigits:9});
const addr=w=>'<a target="_blank" rel="noopener" title="'+esc(w)+'" href="https://solscan.io/account/'+w+'">'+esc(label(w))+'</a>';
const pick=(w,tab)=>'<button class="flat" data-pick="'+w+'" data-tab="'+tab+'">'+esc(label(w))+'</button>';
const tokenLink=(w,m,name)=>'<a href="#'+w+'@'+m+'">'+esc(name)+'</a>';
const grid=(titles,rows)=>'<div class="scroll"><table><thead><tr>'+titles.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+ (rows.map(cell).join('')||'<tr><td>No matches in sample</td></tr>')+'</tbody></table></div>';
const modes={devs:'Launch wallets',events:'Launches',slots:'Early buys',buyers:'Repeat buyers',flows:'SOL flows',churn:'Volume review'};
async function networkView(){
 $('network').hidden=false;
 if(!net)net=await api('network');
 if(!net)return;
 put('network','<div class="row"><h1>Launch network</h1><a href="#">← Dashboard</a></div><p>Pump.fun · Targeted sample of frequent early buyers · '+date(net.at)+' UTC</p><div class="stats">'+stats({'CreateEvents':net.events.length,'Launch user':net.devs.filter(r=>r.user).length,'Repeat launchers':net.devs.filter(r=>r.user>=2).length,'Transfer profiles':net.profiles,'Volume matches':num(net.churn.length)})+'</div><div class="labels" id="netTabs">'+Object.entries(modes).map(([k,t])=>'<button data-tab="'+k+'">'+t+'</button>').join('')+'</div><div class="actions"><input id="netSearch" placeholder="Wallet, mint, token or name"><button id="netClear">Clear filter</button><small id="netN"></small></div><section class="pad"><p id="netTip"></p><div id="netTable"></div><div class="pages"><button id="netPrev">Back</button><small id="netPage"></small><button id="netNext">Next</button></div></section><div id="audit"></div>');
 $('netSearch').value=focusWallet;
 $('netSearch').oninput=e=>{focusWallet=e.target.value;netPage=0;netDraw()};
 $('netClear').onclick=()=>{focusWallet='';$('netSearch').value='';netPage=0;netDraw()};
 $('netPrev').onclick=()=>{netPage--;netDraw()};$('netNext').onclick=()=>{netPage++;netDraw()};
 $('network').onclick=e=>{const b=e.target.closest('[data-tab]');if(!b)return;mode=b.dataset.tab;netPage=0;if(b.dataset.pick)focusWallet=b.dataset.pick;$('netSearch').value=focusWallet;netDraw()};
 netDraw();
}
function netDraw(){
 for(const b of $('netTabs').children)b.classList.toggle('active',b.dataset.tab===mode);
 const market=Object.fromEntries(net.events.map(e=>[e.m,e.name]));
 const views={
 devs:[['Launch user / creator','As user','As creator','Creators per user','Details'],'User and creator are separate CreateEvent fields. Click to see related launches. Repeat counts use verified events only.',r=>[pick(r.w,'events'),r.user,r.creator,r.others,addr(r.w)]],
 events:[['Token','Launch user','Creator','Slot','Buyers in launch slot / +1','Evidence'],'Click a mint to inspect buy order. Launch slot comes from the creation transaction.',r=>['<button class="flat" title="'+r.m+'" data-tab="slots" data-pick="'+r.m+'">'+esc(r.name)+'</button>',pick(r.user,'buyers'),addr(r.creator),r.slot,r.buyers.filter(x=>x[1]===0).length+' / '+r.buyers.filter(x=>x[1]===1).length,txLink(r.signature,'CreateEvent')]],
 slots:[['Token','Launch user','Buyers','Slot gap','Chart'],'First observed buy in the launch slot or next slot.',r=>[esc(r.name),addr(r.user),link(r.w),r.delta?' +1':'0',tokenLink(r.w,r.m,'Open ↗')]],
 buyers:[['Launch user','Buyers','Shared / all buys¹','Slot 0','Slot +1','Example'],'¹ Distinct mints per buyer. At least two shared mints. 100% refers only to the sample. The launch user is excluded.',r=>[pick(r.w,'events'),link(r.p),r.shared+' / '+r.total,r.same,r.next,tokenLink(r.p,r.mints[0],market[r.mints[0]])]],
 flows:[['Sender','Recipient','SOL','Transfer UTC','Last sale','First subsequent buy','Older signature','Evidence'],'Outgoing SOL of at least 0.01 outside observed swaps. Compares Pump.fun sales up to 1h earlier with the first recipient buy within 24h. RPC checks the signature and net inflow. Individual proceeds cannot be traced.',r=>[addr(r.w),addr(r.p),sol(r.amount),date(r.t),r.sale?txLink(r.sale[3],dur(r.t-r.sale[1])+' earlier'):'–',r.follow?(r.firstTx?txLink(r.firstTx,dur(r.follow[1]-r.t)):dur(r.follow[1]-r.t)):'–',r.prior==null?'–':r.prior?'Yes':'None found',txLink(r.h,r.verified?'RPC ✓':'CoinGecko')]],
 churn:[['Token','Wallet','Cycles','Volume','Volume share'],'Volume screening requires three full buy and sell cycles, a flat ending position and at least 20% of visible pool volume. Arbitrage and other legitimate strategies may qualify.',r=>[tokenLink(r.w,r.m,r.name),link(r.w),r.turns,usd(r.usd),pct(r.share)]]
 };
 let rows=mode==='slots'?net.events.flatMap(r=>r.buyers.filter(x=>x[1]===0||x[1]===1).map(([w,delta])=>({w,delta,user:r.user,m:r.m,name:r.name}))):net[mode];
 const q=focusWallet.trim().toLowerCase();
 if(q)rows=rows.filter(r=>[r.w,r.p,r.m,r.user,r.creator,r.name,...(r.mints||[])].some(v=>v&&(v.toLowerCase().includes(q)||names.get(v)?.toLowerCase().includes(q))));
 const [headers,tip,renderRow]=views[mode];
 $('netN').textContent=num(rows.length)+' Matches';$('netTip').textContent=tip;
 put('netTable',grid(headers,rows.slice(netPage*30,netPage*30+30).map(renderRow)));
 $('netPage').textContent=(netPage+1)+' / '+Math.max(1,Math.ceil(rows.length/30));
 $('netNext').disabled=(netPage+1)*30>=rows.length;$('netPrev').disabled=!netPage;
 put('audit',mode==='flows'?'<section class="pad"><h2>Verified balances</h2><p>Selected Solana transactions · SOL before and after execution</p>'+grid(['Wallet','Slot','Before','After','Change','Transaction'],net.audits.slice().sort((a,b)=>a.slot-b.slot).map(r=>[addr(r.w),r.slot,sol(r.pre),sol(r.post),sol(r.post-r.pre),txLink(r.h,'Open')]))+'</section>':'');
}
async function loadExit(c,ticket){
 const x=await api('exit',{id:c.id}).catch(()=>null);
 if(nav!==ticket)return;
 if(!x){$('exitPanel').textContent='Analysis unavailable';return}
 const a=x.total,external=x.episodes.filter(e=>e.external),rate=r=>r.valid?r.hits+' / '+r.valid:'–';
 const lead=x.leaders.map(r=>[link(r.w),r.n,rate(r),dur(r.median)]);
 put('exitPanel','<h2>Exits · shared tokens</h2><div class="stats">'+stats({'Shared':a.n,'Flat within 5 min':rate(a),'Insufficient data':a.n-a.valid,'Median time to flat':dur(a.median),'Sale within 30s of external buy':external.length?external.filter(e=>e.external.dt<=30).length+' / '+external.length:'–'})+'</div><p>First sale until all observed positions are closed. The five-minute rate uses known outcomes. Simultaneous sellers without confirmed order remain unresolved. External buyers can include bots.</p>'+grid(['First seller','First','≤5 min / eligible','Median time to flat'],lead)+'<p>External buy means a different address bought after all entries and before the first sale in distinct slots. Timing does not imply causation. Volume share includes observed buys and sells.</p>'+grid(['Token','First sale','Status','Time to flat','External buy → sale','Volume share','Evidence'],x.episodes.map(e=>['<button class="flat" data-mint="'+e.m+'">'+esc(M[e.m].name)+'</button>',e.leader?link(e.leader):'–',e.gap?'Sell → buy · '+e.gap+' Transaction positions':enStatus(e.reason),dur(e.delay),e.external?dur(e.external.dt):'–',pct(e.share),e.tx?txLink(e.tx,'Sell')+(e.afterTx?' / '+txLink(e.afterTx,'Buy'):''):'–']))+'<small>Predictions require groups defined before the test period.</small>');
 $('exitPanel').onclick=e=>{if(e.target.dataset.mint){select(e.target.dataset.mint);$('tokenTitle').scrollIntoView()}};
}
