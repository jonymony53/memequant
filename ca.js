$('caForm').onsubmit=e=>{
 e.preventDefault();
 const hash='#ca@'+encodeURIComponent($('caMint').value.trim());
 if(location.hash===hash)route();else location.hash=hash;
};
function caGroup(g,i){
 const rate=arr=>{
  const a=arr.filter(x=>typeof x==='boolean');
  return a.length?a.filter(Boolean).length+' / '+a.length:'–';
 };
 const median=arr=>{
  const a=arr.filter(Number.isFinite).sort((a,b)=>a-b),n=a.length;
  return n?(a[(n-1)>>1]+a[n>>1])/2:null;
 };
 const yes=v=>v==null?'–':v?'Yes':'No';
 const members=[...g.ws].sort((a,b)=>g.events.filter(e=>e.w===b).length-g.events.filter(e=>e.w===a).length);
 const byLeader=members.map(w=>{
  const a=g.events.filter(e=>e.w===w);
  return [link(w),a.length+' / '+g.events.length,rate(a.map(e=>e.follow)),dur(median(a.map(e=>e.delay))),rate(a.map(e=>e.hit)),pct(median(a.map(e=>e.end)))+' (n='+a.filter(e=>e.end!=null).length+')'];
 });
 const now=g.now,history=g.events.filter(e=>e.w===now.w);
 const signal=now.w?'Sold first · '+link(now.w)+' · '+txLink(now.h,date(now.t)+' UTC')+' · All others then sold within 5 min in '+rate(history.map(e=>e.follow))+' cases.'+(now.follow==null?' · Outcome pending':now.follow?' · All sold within 5 min':' · Some did not sell within 5 min')+' · High '+pct(now.peak)+' · After 5 min '+pct(now.end):esc(enStatus(now.reason));
 const excluded=Object.entries(g.excluded).map(([k,v])=>v+' × '+esc(k)).join(' · ');
 return '<details class="pad"><summary>'+esc(names.get(g.ws.join(':'))||'Group '+(i+1))+' · '+g.ws.length+' Wallets · ' + members.slice(0,3).map(w=>esc(label(w))).join(' · ')+'<b class="gsupply" data-i="'+i+'"></b> · <small>'+g.shared+' prior shared tokens · '+g.events.length+' with clear order</small></summary>'+
 '<p>On this CA · '+signal+'</p>'+
 grid(['Wallet','Sold first','All sell within 5 min','Time until all sell¹','High ≥ +20%','Median after 5 min'],byLeader)+
 '<details><summary>Previous tokens and transactions ('+g.events.length+')</summary><p>'+excluded+'</p>'+
 grid(['Token','First wallet','Sale UTC','All sell within 5 min','Duration','High within 5 min','After 5 min'],g.events.map(e=>[tokenLink(e.w,e.m,short(e.m)),link(e.w),txLink(e.h,date(e.t)),yes(e.follow),dur(e.delay),pct(e.peak)+(e.complete?'':' *'),pct(e.end)]))+'</details></details>';
}
async function caView(m,ticket,online=false,focus=''){
 const view=$('caView');
 $('caMint').value=m;
 if(!focus||!$('caBrief')||view.dataset.mint!==m){
  const keep=view.dataset.mint===m&&$('caBrief');
  if(!keep){clearAlpha();view.innerHTML='<div id="caBrief"></div><div id="caWhy">'+(typeof whyLinked==='function'?whyLinked():'')+'</div><div id="caClusters"></div><div id="caDetails"></div>'}
  const panel=$('caBrief');
  const msg=document.createElement('p');msg.textContent=online?'Loading CoinGecko…':'Calculating comparison…';
  panel.querySelector('.progress')?.remove();msg.className='progress';panel.prepend(msg);
  let a;
  try{
   const res=await fetch('/alpha?'+new URLSearchParams({m}),{headers:online?{'X-MemeQuant':'refresh'}:{}});
   if(res.status===404){
    msg.textContent='Restart MemeQuant.command for short-term signals.';
    return caDetails(m,ticket,online,focus);
   }
   if(!res.ok)throw Error();
   a=await res.json();
  }catch{a={error:'Quick view requires the new server. Restart MemeQuant.command.'}}
  if(ticket!==nav)return;
  if(a.missing&&!online)return caView(m,ticket,true,focus);
  if(a.error){msg.textContent=enStatus(a.error);return}
  view.dataset.mint=m;
  brief(a,ticket,online);
  loadClusters(m,ticket,online);
 }
 return caDetails(m,ticket,online,focus);
}
async function caDetails(m,ticket,online=false,focus=''){
 const box=$('caDetails');
 const keep=online&&box.dataset.mint===m&&$('caFocus')&&!focus;
 const previous=keep?[...box.childNodes]:[];
 if(!keep)box.dataset.mint='';
 $('caMint').value=m;
 box.innerHTML='<p>'+(online?'Loading Pump.fun swaps from CoinGecko…':'Comparing earlier buys and sells…')+'</p>';
 let r;
 try{
  const res=await fetch('/ca?'+new URLSearchParams({m,focus}),{headers:online?{'X-MemeQuant':'refresh'}:{}});
  if(!res.ok)throw Error();
  r=await res.json();
 }catch{r={error:'Analysis failed. Check the local server.'}}
 if(ticket!==nav)return;
 if(r.missing&&!online)return caView(m,ticket,true,focus);
 if(r.error&&keep){
  box.replaceChildren(...previous);
  const note=document.createElement('p');
  note.textContent='Refresh failed. Showing the last available results. '+enStatus(r.error);
  box.querySelector('.caError')?.remove();note.className='caError';box.prepend(note);return;
 }
 if(!r.error){box.dataset.mint=m;caShared.gm=m;caShared.m=caShared.m||m;caShared.groups=r.groups}
 const head='<div class="row"><h2>Groups in this token</h2></div>'+
 '<div class="row"><span></span><button id="caFetch">Reload from CoinGecko</button></div>';
 box.innerHTML=head+(r.error?'<p>'+esc(enStatus(r.error))+'</p>':
 '<p>'+esc(enStatus(r.src))+' · '+date(r.start)+' to '+date(r.last)+' UTC · '+r.n+' Swaps · '+r.buyers+' Buyers</p>'+
 '<div class="row"><select aria-label="Filter by wallet" id="caFocus"><option value="">All participating wallets</option>'+r.available.map(w=>'<option value="'+esc(w)+'">'+esc(label(w))+'</option>').join('')+'</select><small>'+r.groups.length+' shown · '+r.total+' total candidates</small></div>'+
 '<details><summary>Reading the results</summary><p>Requires three previous joint buys on different tokens. Only trades before this CA’s first observed swap qualify. Up to twelve matches, named wallets and groups first, then frequency and overlap. Groups can overlap. The sample may miss the launch or later trades.</p><p>Only unambiguous first sales after all entries. All means each wallet sold at least once. ¹ Median for completed sequences only. Prices relative to the first seller’s USD execution price. High starts next slot. * indicates a shorter window. The five-minute price uses the last clear price from seconds 270–300 with adequate coverage. Unresolved cases are excluded. Individual swaps may be outliers.</p></details>'+
 (r.groups.map(caGroup).join('')||'<p>No group with three previous shared tokens found.</p>'));
 caGroupSupply();
 $('caFetch').onclick=()=>caView(m,++nav,true,focus);
 if($('caFocus')){
  if(online)$('caFocus').insertAdjacentHTML('afterend','<small>CoinGecko data is cached for 60 seconds.</small>');
  $('caFocus').value=focus;
  $('caFocus').onchange=e=>caDetails(m,nav,online,e.target.value);
 }
}
