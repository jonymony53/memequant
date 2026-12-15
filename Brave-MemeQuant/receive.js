if((location.origin==='https://51-20-127-61.sslip.io'||location.port==='8796')&&['/app','/app/','/index.html'].includes(location.pathname)){
 const html=document.documentElement;
 let last='';
 chrome.runtime.onMessage.addListener(({m},sender,reply)=>{
  if(sender.id!==chrome.runtime.id||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m))return;
  html.dataset.mqMint=m;
  if(m!==last){
   last=m;
   document.dispatchEvent(new CustomEvent('mq-chart',{detail:m}));
   if(location.hash!=='#watch@'+m)location.hash='watch@'+m;
  }
  reply({received:m});
 });
 html.dataset.mqBridge='1.1';
 document.dispatchEvent(new Event('mq-ready'));
 chrome.runtime.sendMessage({ready:true}).catch(()=>{});
}
