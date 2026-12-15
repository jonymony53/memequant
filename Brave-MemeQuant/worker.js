const HOSTED='https://51-20-127-61.sslip.io';
const localPatterns=[HOSTED+'/*','http://127.0.0.1/*','http://localhost/*'];
const isLocal=url=>[HOSTED+'/app',HOSTED+'/app/',HOSTED+'/index.html'].includes((url||'').split(/[?#]/)[0])||/^http:\/\/(127\.0\.0\.1|localhost):8796\/(app\/?|index\.html)([?#].*)?$/.test(url||'');
const axiom=url=>/^https:\/\/(www\.)?axiom\.trade\//.test(url||'');
function mint(url){
 if(!axiom(url))return '';
 const u=new URL(url);
 if(!['sol','solana'].includes(u.searchParams.get('chain')||'sol'))return '';
 return u.pathname.match(/^\/(?:token|meme|pair)\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/)?.[1]||'';
}
function badge(text,title){
 chrome.action.setBadgeText({text});
 chrome.action.setBadgeBackgroundColor({color:text==='OK'?'#216448':'#8c4726'});
 chrome.action.setTitle({title:'MemeQuant · '+title});
}
let seq=0,latest='',lastTab=-1;
async function sync(tab){
 if(!tab?.active||!axiom(tab.url))return;
 const m=mint(tab.url);
 if(!m){badge('URL','No Solana token address in the Axiom URL');return}
 const ticket=++seq;
 const targets=(await chrome.tabs.query({url:localPatterns})).filter(t=>isLocal(t.url));
 if(ticket!==seq)return;
 if(!targets.length){badge('OFF','Open MemeQuant ('+HOSTED.replace('https://','')+'/app) in this browser');return}
 const changed=m!==latest||lastTab!==tab.id;
 latest=m;lastTab=tab.id;
 const results=await Promise.all(targets.map(async t=>{
  try{
   const reply=await chrome.tabs.sendMessage(t.id,{m,changed});
   return reply?.received===m;
  }catch{return false}
 }));
 if(ticket===seq){
  const n=results.filter(Boolean).length;
  badge(n?'OK':'!',n?m.slice(0,7)+'… sent to '+n+(n===1?' tab':' tabs'):'Reload the MemeQuant tab');
 }
}
function checkTab(id){
 chrome.tabs.get(id).then(sync).catch(()=>{});
}
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
 if(change.url||change.status==='complete')sync(tab);
});
chrome.tabs.onActivated.addListener(({tabId})=>checkTab(tabId));
chrome.runtime.onMessage.addListener((msg,sender)=>{
 if(sender.frameId!==0||!sender.tab)return;
 if(msg.chart&&axiom(sender.url))checkTab(sender.tab.id);
 if(msg.ready&&isLocal(sender.url)){
  chrome.tabs.query({active:true,url:['https://axiom.trade/*','https://www.axiom.trade/*']}).then(tabs=>{
   const a=tabs.filter(t=>mint(t.url)).sort((x,y)=>(y.lastAccessed||0)-(x.lastAccessed||0))[0];
   if(a)sync(a);
  });
 }
});
chrome.action.onClicked.addListener(async()=>{
 const open=(await chrome.tabs.query({url:localPatterns})).find(t=>isLocal(t.url));
 if(open){chrome.tabs.update(open.id,{active:true});chrome.windows.update(open.windowId,{focused:true})}
 else chrome.tabs.create({url:HOSTED+'/app#watch'});
});
