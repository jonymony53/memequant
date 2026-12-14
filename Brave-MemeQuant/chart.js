let previous='',last=0;
function check(){
 if(document.hidden||!chrome.runtime?.id)return;
 if(previous===location.href&&(Date.now()-last<4000||!document.hasFocus()))return;
 previous=location.href;last=Date.now();
 chrome.runtime.sendMessage({chart:true}).catch(()=>{});
}
setInterval(check,500);
for(const event of ['focus','pageshow','popstate','visibilitychange'])window.addEventListener(event,check);
check();
