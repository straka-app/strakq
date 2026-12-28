/* Client Passport installation and user-controlled app updates. */
(function(){
  'use strict';
  const sw='serviceWorker' in navigator?navigator.serviceWorker:null;
  const secure=window.isSecureContext||location.hostname==='localhost'||location.hostname==='127.0.0.1';
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const standalone=()=>!!navigator.standalone||!!window.matchMedia?.('(display-mode: standalone)').matches;
  let installPrompt=null,registration=null,pendingWorker=null,updatedElsewhere=false;
  let controlled=!!sw?.controller,applying=false,lastCheck=0,bar=null,dialog=null,noticeTimer;

  function getBar(){
    if(bar)return bar;
    bar=document.createElement('div');bar.className='client-pwa-update';bar.hidden=true;
    bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');
    document.body.appendChild(bar);return bar;
  }
  function notice(title,copy,action){
    const el=getBar();clearTimeout(noticeTimer);
    el.innerHTML='<div><b></b><small></small></div>'+
      (action?'<button type="button" data-pwa-apply>Update now</button>':'')+
      '<button type="button" data-pwa-dismiss aria-label="Dismiss">✕</button>';
    el.querySelector('b').textContent=title;el.querySelector('small').textContent=copy;el.hidden=false;
    if(!action)noticeTimer=setTimeout(()=>{el.hidden=true;},7000);
  }
  function offer(worker){
    pendingWorker=worker||null;
    notice('A Straka update is ready','Refresh to use the latest Client Passport.',true);
  }
  function applyUpdate(){
    if(updatedElsewhere&&!pendingWorker&&!registration?.waiting){location.reload();return;}
    const worker=registration?.waiting||pendingWorker;
    if(!worker){notice('Update unavailable','Check for updates again.');return;}
    applying=true;worker.postMessage('SKIP_WAITING');
    notice('Applying update','Your page will refresh shortly.');
    setTimeout(()=>{
      if(applying){applying=false;offer(registration?.waiting||pendingWorker);}
    },12000);
  }
  function guide(iphoneGuide=false){
    if(!dialog){
      dialog=document.createElement('dialog');dialog.className='client-pwa-dialog';
      dialog.setAttribute('aria-labelledby','client-pwa-guide-title');
      document.body.appendChild(dialog);
      dialog.addEventListener('click',e=>{
        if(e.target===dialog||e.target.closest('[data-pwa-close]'))dialog.close();
      });
    }
    const steps=ios||iphoneGuide?
      '<ol><li>Open this page in Safari on your iPhone or iPad.</li><li>Tap Share in the Safari toolbar.</li><li>Choose Add to Home Screen. If it is missing, scroll down or choose Edit Actions.</li><li>Tap Add, then open Straka Client from your Home Screen.</li></ol>':
      '<ol><li>Open this page in a browser that supports installing web apps.</li><li>Use the browser menu or address bar and choose Install app or Add to Home Screen.</li><li>Confirm the installation, then open Straka Client.</li></ol>';
    dialog.innerHTML='<h2 id="client-pwa-guide-title">Install Straka Client</h2>'+
      '<p>Keep Client Passport on your home screen for quick access.</p>'+steps+
      '<div class="pwa-actions"><button type="button" class="pwa-done" data-pwa-close>Done</button></div>';
    if(!dialog.open)dialog.showModal();
  }
  async function install(){
    if(standalone()){notice('Straka is installed','You are using the installed app.');return;}
    if(!installPrompt||ios){guide();return;}
    const prompt=installPrompt;installPrompt=null;
    try{await prompt.prompt();await prompt.userChoice;}catch(e){guide();}
  }
  function watchWorker(worker){
    if(!worker)return;
    worker.addEventListener('statechange',()=>{
      if(worker.state==='installed'&&sw.controller)offer(registration?.waiting||worker);
      if(worker.state==='redundant'&&applying){applying=false;notice('Update could not finish','Check for updates and try again.');}
    });
  }
  const ready=sw&&secure?sw.register('/clients/sw.js',{scope:'/clients/',updateViaCache:'none'})
    .then(reg=>{
      registration=reg;
      if(reg.waiting&&sw.controller)offer(reg.waiting);
      if(reg.installing)watchWorker(reg.installing);
      reg.addEventListener('updatefound',()=>watchWorker(reg.installing));
      return reg;
    }).catch(()=>null):Promise.resolve(null);

  async function check(manual=false){
    const now=Date.now();
    if(!manual&&now-lastCheck<60*60*1000)return;
    lastCheck=now;
    const reg=await ready;
    if(!reg){if(manual)notice('Updates unavailable','Use HTTPS or localhost in a browser with service worker support.');return;}
    try{
      if(manual)notice('Checking for updates','Please wait.');
      await reg.update();
      if(reg.waiting&&sw.controller)offer(reg.waiting);
      else if(!reg.installing&&manual)notice('You are up to date','Client Passport is running the latest available version.');
    }catch(e){if(manual)notice('Could not check for updates','Check your connection and try again.');}
  }
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
  window.addEventListener('appinstalled',()=>{installPrompt=null;notice('Straka installed','Client Passport is ready on your device.');});
  sw?.addEventListener('controllerchange',()=>{
    if(applying){location.reload();return;}
    if(controlled){updatedElsewhere=true;pendingWorker=null;offer(null);}
    controlled=true;
  });
  document.addEventListener('click',e=>{
    const target=e.target;
    if(target.closest('[data-pwa-install]')){install();return;}
    if(target.closest('[data-pwa-guide]')){guide(true);return;}
    if(target.closest('[data-pwa-check]')){check(true);return;}
    if(target.closest('[data-pwa-apply]')){applyUpdate();return;}
    if(target.closest('[data-pwa-dismiss]')&&bar){bar.hidden=true;clearTimeout(noticeTimer);}
  });
  ready.then(()=>check());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  setInterval(()=>{if(!document.hidden)check();},60*60*1000);
})();
