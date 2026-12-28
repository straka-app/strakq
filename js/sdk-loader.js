/* Load the Supabase browser SDK without blocking HTML rendering. */
(function(){
  'use strict';
  if(window.strakaSdkReady)return;
  window.strakaDeadline=function(p,ms,label){
    let timer;
    return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error(label+' timed out. Check your connection and retry.')),ms);
    })]).finally(()=>clearTimeout(timer));
  };
  const urls=[
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
    'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
  ];
  function load(url){
    return new Promise((resolve,reject)=>{
      const s=document.createElement('script');let done=false;
      const finish=(ok)=>{if(done)return;done=true;clearTimeout(timer);s.onload=s.onerror=null;
        if(ok&&window.supabase?.createClient)resolve();else{s.remove();reject(new Error('Could not load Supabase SDK'));}};
      const timer=setTimeout(()=>finish(false),8000);
      s.onload=()=>finish(true);s.onerror=()=>finish(false);s.src=url;document.head.appendChild(s);
    });
  }
  window.strakaSdkReady=window.supabase?.createClient?Promise.resolve():urls.reduce((p,url)=>p.catch(()=>load(url)),Promise.reject())
    .catch(()=>{throw new Error('Supabase SDK could not load. Check your internet connection and reload.');});
  // The page handles this rejection when it starts.
  window.strakaSdkReady.catch(()=>{});
})();
