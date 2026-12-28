/* Client appearance and notification preferences are stored on this device. */
(function(){
  'use strict';
  const key='straka_client_settings_v1';
  const defaults={dark:false,reduceMotion:false,browserNotifications:false};
  let prefs={...defaults};
  try { prefs={...defaults,...JSON.parse(localStorage.getItem(key)||'{}')}; } catch(e){}
  const paths={
    settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1m0-14.2L17 7M7 17l-2.1 2.1"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
    shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    motion:'<path d="M3 7h12M3 12h8M3 17h12m3-13 4 4-4 4"/>',
    mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    logout:'<path d="M10 17v3H4V4h6v3m4 1 4 4-4 4m4-4H8"/>'
  };
  const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
  function apply(){
    if(prefs.dark) document.documentElement.dataset.clientTheme='dark';
    else delete document.documentElement.dataset.clientTheme;
    document.documentElement.classList.toggle('client-reduce-motion',!!prefs.reduceMotion);
  }
  function save(){ try{localStorage.setItem(key,JSON.stringify(prefs));}catch(e){} apply(); }
  function panel(title,description,ic,rows,wide){
    return '<section class="account-panel '+(wide?'account-wide':'')+'"><header class="account-panel-head"><span class="account-icon">'+icon(ic)+'</span><div><h2>'+title+'</h2><p>'+description+'</p></div></header>'+rows+'</section>';
  }
  function row(ic,title,description,control){
    return '<div class="account-row"><span class="account-row-icon">'+icon(ic)+'</span><div class="account-row-text"><b>'+title+'</b><small>'+description+'</small></div>'+control+'</div>';
  }
  function toggle(id,label,checked){
    return '<label class="account-switch"><input type="checkbox" data-client-pref="'+id+'" aria-label="'+label+'" '+(checked?'checked':'')+'><span></span></label>';
  }
  function notificationState(){
    if(!('Notification' in window)) return 'Browser notifications are unavailable in this browser.';
    if(Notification.permission==='denied') return 'Blocked in browser settings. Update site permissions to enable.';
    return 'Show alerts for new messages and notifications while this console is open.';
  }
  window.renderClientSettings=function(){
    const root=document.getElementById('v-settings'); if(!root)return;
    const available=('Notification' in window)&&Notification.permission!=='denied';
    const email=esc(S.email||'—');
    root.innerHTML='<div class="backbar"><button class="back" data-go="profile:" aria-label="Back to profile">←</button><b>Profile</b></div><div class="eyebrow">PROFILE / SETTINGS</div><h1 class="greet">Settings</h1><p class="greet-sub">Personalize your client console</p>'+
      '<div class="account-note">Appearance and browser preferences are saved on this device.</div><div class="account-grid">'+
      panel('Appearance &amp; motion','Adjust the console to your comfort.','sun',
        row('sun','Dark mode','Use a deep-pine color theme.',toggle('dark','Dark mode',prefs.dark))+
        row('motion','Reduce motion','Minimize animations and transitions.',toggle('reduceMotion','Reduce motion',prefs.reduceMotion)))+
      panel('Notifications','Choose how you receive updates.','bell',
        row('bell','Browser notifications',notificationState(),available?toggle('browserNotifications','Browser notifications',prefs.browserNotifications&&Notification.permission==='granted'):'<span class="chip scheduled">Unavailable</span>')+
        row('bell','In-app activity','Review your latest notifications.', '<button class="btn ghost sm" data-go="notifs:">View</button>'))+
      panel('Straka app','Install Client Passport and manage app updates.','settings',
        row('user','Install app','Add Client Passport to your home screen or desktop.','<button type="button" class="btn ghost sm" data-pwa-install>Install</button>')+
        row('user','iPhone and iPad','Open the Safari installation guide.','<button type="button" class="btn ghost sm" data-pwa-guide>Guide</button>')+
        row('motion','App updates','Check for a newer version of Client Passport.','<button type="button" class="btn ghost sm" data-pwa-check>Check</button>'))+
      panel('Training profile','Your current training preferences.','shield',
        row('shield','Experience level',esc(S.clientProfile&&S.clientProfile.experience_level||'Not set'),'<button class="btn ghost sm" data-act="edit-client-profile:">Edit</button>')+
        row('user','Primary goal',esc(S.clientProfile&&S.clientProfile.primary_goal||'Not set'),'<button class="btn ghost sm" data-act="edit-client-profile:">Edit</button>'))+
      panel('Account','Your signed-in client account.','user',
        row('mail','Email',email,'')+row('user','Profile','Edit your personal and training details.','<button class="btn ghost sm" data-act="edit-client-profile:">Edit</button>')+
        row('logout','Sign out','End this session on this device.','<button class="btn ghost sm" data-act="signout:">Sign out</button>'))+
      '</div>';
  };
  document.addEventListener('change',async function(e){
    const el=e.target;
    if(el.matches('[data-client-pref]')){
      const prop=el.dataset.clientPref;
      if(!Object.prototype.hasOwnProperty.call(defaults,prop))return;
      if(prop==='browserNotifications'&&el.checked){
        try{ const permission=await Notification.requestPermission(); el.checked=permission==='granted'; }
        catch(err){el.checked=false;}
      }
      prefs[prop]=el.checked; save();
      if(prop==='browserNotifications') window.renderClientSettings();
    }
  });
  window.clientBrowserNotice=function(title,body){
    if(!prefs.browserNotifications||!document.hidden||!('Notification' in window)||Notification.permission!=='granted')return;
    try{new Notification(title,{body:body||'Open Straka to view the update.'});}catch(e){}
  };
  window.addEventListener('storage',function(e){
    if(e.key!==key)return;
    try{prefs={...defaults,...JSON.parse(e.newValue||'{}')};}catch(err){prefs={...defaults};}
    apply(); if(typeof cur!=='undefined'&&cur.name==='settings')window.renderClientSettings();
  });
  apply();
})();
