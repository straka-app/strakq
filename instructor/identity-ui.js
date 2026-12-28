/* Keep the instructor's saved avatar consistent across the console. */
(function(){
  'use strict';
  function googlePhoto(user){
    const m=user?.user_metadata||{},provider=user?.app_metadata?.provider;
    const google=provider==='google'||(user?.identities||[]).some(i=>i.provider==='google');
    if(!google)return '';
    const url=m.avatar_url||m.picture||'';
    return /^https:\/\//i.test(url)?url:'';
  }
  window.resolveInstructorAvatar=async function(user,row){
    const url=googlePhoto(user);
    if(!row||row.avatar_url||!url)return row;
    try{if(localStorage.getItem('straka_avatar_removed_'+user.id))return row;}catch(e){}
    try{
      const {data,error}=await supabaseClient.from('profiles').update({avatar_url:url,updated_at:new Date().toISOString()})
        .eq('id',user.id).is('avatar_url',null).select('avatar_url').maybeSingle();
      if(error){console.warn('Google photo could not be saved',error.message);return {...row,avatar_url:url};}
      if(data?.avatar_url)row.avatar_url=data.avatar_url;
      else{
        const r=await supabaseClient.from('profiles').select('avatar_url').eq('id',user.id).maybeSingle();
        if(r.data?.avatar_url)row.avatar_url=r.data.avatar_url;
      }
    }catch(e){console.warn('Google photo sync failed',e);row.avatar_url=url;}
    return row;
  };
  window.syncInstructorAvatar=function(url){
    if(typeof profile==='undefined'||!profile)return;
    profile.avatar_url=url||null;
    if(typeof S!=='undefined'&&S.instructor)S.instructor.avatar_url=url||null;
    try{localStorage.removeItem('straka_avatar');}catch(e){}
    if(url){if(typeof applyAvatar==='function')applyAvatar(url);}
    else{
      const ini=typeof initials==='function'?initials(profile.full_name||profile.username||'Instructor'):'I';
      const tb=document.getElementById('tbAva'),side=document.getElementById('sideAva');
      if(tb)tb.textContent=ini;
      if(side){side.style.backgroundImage='';side.textContent=ini;}
    }
    if(typeof refreshIdentityUI==='function')refreshIdentityUI();
    if(typeof renderMast==='function'&&S?.instructor)renderMast();
  };
  window.refreshInstructorAvatar=async function(){
    if(typeof currentUser==='undefined'||!currentUser||typeof supabaseClient==='undefined')return;
    try{
      const r=await supabaseClient.from('profiles').select('avatar_url').eq('id',currentUser.id).maybeSingle();
      if(!r.error&&r.data&&r.data.avatar_url!==profile?.avatar_url)window.syncInstructorAvatar(r.data.avatar_url);
    }catch(e){}
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)window.refreshInstructorAvatar();});
  setInterval(()=>{if(!document.hidden)window.refreshInstructorAvatar();},60000);
})();
