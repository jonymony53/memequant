async function patternView(){
 const panel=$('patterns');panel.hidden=false;
 panel.innerHTML='<p>Loading comparison…</p>';
 let report;
 try{report=await api('patterns')}catch{panel.innerHTML='<p>Comparison unavailable. <a href="#">Back</a></p>';return}
 panel.innerHTML='<div id="profiles"></div><div id="launchDetail"></div>';showLaunchProfiles(report.profiles||[]);return;
}
function showLaunchProfiles(data){
 if(!data.length)return;
 $('profiles').innerHTML='<h1>Launch profiles</h1><p>Other buyers excluding the launcher · at least three confirmed launches</p>'+
 grid(['Launch wallet','Launches','Buyers in slot 0','Buyers through +3','First buy P25 / median / P75','Recurring ≥3'],data.map((x,i)=>[
 '<button class="flat" data-profile="'+i+'">'+esc(label(x.w))+' ↘</button>',x.events.length,x.zero+' / '+x.events.length,x.active+' / '+x.events.length,x.amounts.map(v=>'$'+v.toFixed(2)).join(' / ')||'–',x.repeats.length]))+
 '<p>Purchases in the first observed entry slot are summed per buyer and mint. P25 to P75 covers the middle 50%. Slot 0 alone does not establish coordination.</p><section class="pad" id="launchDetail"></section>';
 function select(x){
  const exitMode=$("exitMode")?.value||"regular";
 $('launchDetail').innerHTML='<h2>'+link(x.w)+' · Trading and exits</h2><div id="exitView"></div><h2>Early buyers</h2>'+
 grid(['Address','Early entries','Mints in full dataset'],x.repeats.map(([w,n,total])=>[link(w),n+' / '+x.events.length,num(total)]))+
 '<details><summary>All '+x.events.length+' Launches · entries by slot and gross buys</summary>'+
 grid(['Token','Launch','0','+1','+2','+3','Token amount through +3','First buys · USD'],x.events.map(t=>[tokenLink(x.w,t.m,short(t.m)),txLink(t.h,t.s),...t.slots,num(Math.round(t.qty)),Object.entries(t.first).map(([w,[s,u]])=>addr(w)+' +'+s+' · $'+u.toFixed(2)).join('<br>')||'–']))+'</details>';
 drawExits(x,exitMode);
 }
 $('profiles').querySelectorAll('[data-profile]').forEach(b=>b.onclick=()=>{select(data[b.dataset.profile]);$('launchDetail').scrollIntoView?.()});
 select(data[0]);
}

function drawExits(x,mode){
 const events=x.events.filter(e=>e[mode]),rows=events.map(e=>e[mode]);
 const rate=arr=>{
  const known=arr.filter(v=>typeof v==='boolean');
  return known.length?known.filter(Boolean).length+' / '+known.length:'–';
 };
 const median=arr=>{
  const v=arr.filter(Number.isFinite).sort((a,b)=>a-b),n=v.length;
  return n?((v[(n-1)>>1]+v[n>>1])/2).toFixed(1)+' s':'–';
 };
 const people=new Map();
 for(const r of rows){
  if(r.slot>3&&r.leaders.length===1){
   const w=r.leaders[0];
   if(!people.has(w))people.set(w,[]);
   people.get(w).push(r);
  }
 }
 const similar=x.events.filter(e=>e.allEarly?.matches?.length);
 const fmt=v=>v==null?'–':v?'Yes':'No';
 const pct=v=>Number.isFinite(v)?v.toFixed(1)+' %':'–';
 const mint=e=>tokenLink(x.w,e.m,short(e.m));
 $('exitView').innerHTML='<select id="exitMode" aria-label="Buyer selection"><option value="regular">Launcher + recurring early buyers</option><option value="allEarly">Launcher + all early buyers</option></select>'+
 '<p>Only buyers present in slots 0 to +3 count. Recurring buyers appear at three or more launches in this profile. Rates are retrospective.</p>'+
 '<div class="stats">'+stats({'With co-buyers':rows.length+' / '+x.events.length,'All sell within 5 min':rate(rows.map(r=>r.follow)),'Flat within 5 min':rate(rows.map(r=>r.exit)),'Median time to flat¹':median(rows.map(r=>r.delay))})+'</div>'+
 '<p>Measured from first sale. Follow-up rates require a single first seller. Simultaneous first sellers still count for balances. ¹ Observed exits only. Unresolved cases and first sales in slots 0 to +3 are excluded from relevant rates.</p>'+
 grid(['Sold first','Mints','All sell within 5 min','Flat within 5 min','Median time to flat'],[...people].sort((a,b)=>b[1].length-a[1].length).map(([w,a])=>[link(w),a.length,rate(a.map(r=>r.follow)),rate(a.map(r=>r.exit)),median(a.map(r=>r.delay))]))+
 '<h3>Buys outside the early buyer group</h3>'+
 grid(['Before first sale','Mints','Sale within 30s','Median time to sale'],[true,false].map(big=>{
 const a=rows.map(r=>r.external).filter(v=>v&&(v.usd>=100)===big);
 return [big?'First buy of $100 or more':'Smaller buys only · first slot',a.length,rate(a.map(v=>v.hit)),median(a.map(v=>v.dt))];
 }))+'<p>From slot +4 until the slot before the sale. Counts the largest external purchase per slot excluding early buyers and launcher. Timing alone cannot establish a reaction. Bots may be present.</p>'+
 '<details><summary>Sales and net reduction by token · '+rows.length+'</summary><p>Percentage of the estimated position before the first sale, net of rebuys. Negative values mean accumulation. Measurement ends at the first joint zero balance. Transfers and missing swaps may distort results.</p>'+
 grid(['Token','Wallets','First sale','Slot','Previous buy','All within 5 min','30 s','60 s','5 min','Balance'],events.map(e=>{
 const r=e[mode],v=r.external;
 return [mint(e),r.n,r.leaders.map(addr).join('<br>')||'–',r.tx?txLink(r.tx,'+'+r.slot):'–',v?txLink(v.tx,usd(v.usd))+(v.dt==null?'':' · '+v.dt+' s'):'–',fmt(r.follow),...[0,1,2].map(i=>pct(r.net?.[i])),r.delay==null?enStatus(r.status):r.delay+' seconds to flat'];
 }))+'</details><details><summary>Similar patterns with different co-buyers · '+similar.length+' later mints</summary><p>All early buyers. Matches new buyer counts per slot from 0 to +3, first seller role, sale timing through slot 30 or later, and five-minute outcome. No shared early address except the launcher. Similarities may occur by chance.</p>'+
 grid(['Later token','Prior matches'],similar.map(e=>[mint(e),e.allEarly.matches.map(m=>tokenLink(x.w,m,short(m))).join(' · ')]))+'</details>';
 $('exitMode').value=mode;
 $('exitMode').onchange=e=>drawExits(x,e.target.value);
}
