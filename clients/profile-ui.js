/* Profile overview and editor. Uses the existing profile tables and settings. */
(function(){
  'use strict';
  const field=(id,label,value,type='text',extra='')=>'<label class="flabel">'+label+'<input class="finput" id="'+id+'" type="'+type+'" value="'+esc(value||'')+'" '+extra+'></label>';
  const pair=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value||'Not set')+'</dd></div>';
  function section(title,copy,body){return '<section class="profile-section"><h2>'+title+'</h2><p>'+copy+'</p>'+body+'</section>';}
  function pref(id,label,checked){return '<label class="account-switch"><input type="checkbox" data-client-pref="'+id+'" aria-label="'+label+'" '+(checked?'checked':'')+'><span></span></label>';}
  function appearance(){
    let p={};try{p=JSON.parse(localStorage.getItem('straka_client_settings_v1')||'{}');}catch(e){}
    return section('Appearance','Changes apply to this device.',
      '<div class="account-row"><div class="account-row-text"><b>Dark mode</b><small>Use the deep-pine theme.</small></div>'+pref('dark','Dark mode',p.dark)+'</div>'+
      '<div class="account-row"><div class="account-row-text"><b>Reduce motion</b><small>Minimize interface animations.</small></div>'+pref('reduceMotion','Reduce motion',p.reduceMotion)+'</div>'+
      '<div class="client-profile-actions"><button class="btn ghost sm" data-go="settings:">All settings</button></div>');
  }
  function editor(p,cp){
    const level=String(cp.experience_level||'').toLowerCase();
    return '<div class="profile-edit-grid">'+
      section('Personal details','Update the information associated with your account.',
        '<div class="form-grid">'+field('edit_full_name','Full name',p.full_name,'text','autocomplete="name" required')+
        field('edit_username','Username',p.username,'text','autocomplete="username"')+
        field('edit_phone','Phone / WhatsApp',p.phone,'tel','autocomplete="tel"')+
        field('edit_location','Location',p.location,'text','autocomplete="address-level2"')+
        field('edit_channel','Preferred contact channel',p.preferred_channel)+'</div>')+
      section('Profile photo','Upload a photo or provide an image URL.',
        '<div class="profile-avatar-preview" id="clientAvatarPreview">'+avHtml(p.avatar_url,p.full_name||'C')+'</div>'+
        '<label class="flabel">Upload photo<input class="finput" id="edit_avatar_file" type="file" accept="image/jpeg,image/png,image/webp"></label>'+
        field('edit_avatar_url','Image URL',p.avatar_url,'url','placeholder="https://…"')+
        '<button type="button" class="btn ghost sm" id="clearClientAvatar">Remove photo</button>')+
      section('Training profile','Help your instructor understand your goals.',
        '<div class="form-grid"><label class="flabel">Experience<select class="finput" id="edit_experience"><option value="">Select</option>'+
        ['beginner','intermediate','advanced'].map(v=>'<option value="'+v+'" '+(level===v?'selected':'')+'>'+v[0].toUpperCase()+v.slice(1)+'</option>').join('')+
        '</select></label>'+field('edit_goal','Primary goal',cp.primary_goal||cp.goal)+'</div>')+
      '<div class="profile-edit-actions"><button class="btn ghost sm" onclick="toggleProfileEdit()">Cancel</button><button class="btn lime sm" id="saveProfileBtn" onclick="saveProfileEdits()">Save changes</button></div></div>';
  }
  renderProfile=function(){
    const p=S.profile||{},cp=S.clientProfile||{},conns=sortedConns(),subs=sortedSubs();
    const active=subs.filter(s=>s.status==='active').length;
    const done=subs.reduce((a,s)=>a+(realCompletedForSub(s.id)||s.completed_sessions||0),0);
    const head='<div class="eyebrow">ACCOUNT / PROFILE</div><h1 class="greet">My profile</h1><p class="greet-sub">Your identity, training and preferences</p>';
    const root=document.getElementById('v-profile');
    if(profileEditMode){root.innerHTML=head+editor(p,cp);return;}
    const cover='<section class="profile-cover"><div class="profile-cover-inner"><span class="pav avwrap">'+avHtml(p.avatar_url,p.full_name||'C')+'</span>'+
      '<div><h2>'+esc(p.full_name||'Client')+'</h2><small>'+(p.username?'@'+esc(p.username)+' · ':'')+esc(p.location||'Straka client')+'</small></div>'+
      '<button class="btn ghost sm" onclick="toggleProfileEdit()">Edit profile</button></div></section>';
    const stats='<div class="statrow">'+[['Connected instructors',conns.filter(c=>c.status==='active').length],['Active programs',active],['Sessions done',done]].map(([l,n])=>'<div class="stat"><b>'+n+'</b><small>'+l+'</small></div>').join('')+'</div>';
    const details='<dl>'+pair('Email',S.email)+pair('Phone',p.phone)+pair('Location',p.location)+pair('Contact channel',p.preferred_channel)+'</dl>'+
      '<div class="client-profile-actions"><button class="btn ghost sm" onclick="toggleProfileEdit()">Edit details</button></div>';
    const training='<dl>'+pair('Experience',cp.experience_level)+pair('Primary goal',cp.primary_goal||cp.goal)+
      pair('Member since',p.created_at?monthYear(p.created_at):'')+'</dl><div class="client-profile-actions"><button class="btn ghost sm" onclick="toggleProfileEdit()">Edit training</button></div>';
    root.innerHTML=errbarHtml('profile','clientProfile')+head+cover+stats+
      '<div class="profile-sections">'+section('Personal details','Your account information.',details)+section('Training profile','Your training preferences.',training)+appearance()+
      section('Account settings','Manage notifications and account options.','<button class="btn ghost sm" data-go="settings:">Open settings</button>')+'</div>'+
      '<div class="block-title">My instructors <small>'+conns.length+'</small></div>'+
      (conns.length?conns.map(c=>{const i=S.instructors.get(c.instructor_id);return '<button class="mrow" data-go="inst:'+esc(c.instructor_id)+'"><span class="mi avwrap">'+avHtml(i&&i.avatar_url,i?i.full_name:'I')+'</span><span style="flex:1">'+esc(i?i.full_name:'Instructor')+'</span><span class="mv">'+esc(connLabel(c.status))+'</span><span class="chev">›</span></button>';}).join(''):'<div class="msgnote">NO INSTRUCTOR CONNECTIONS YET</div>')+
      '<div class="block-title">My programs <small>'+subs.length+'</small></div>'+
      (subs.length?subs.map(s=>{const svc=S.servicesById.get(s.service_id);return '<button class="mrow" data-go="sub:'+esc(s.id)+'"><span class="mi">P</span><span style="flex:1">'+esc(svc?svc.name:'Training program')+'</span><span class="mv">'+esc(s.status||'')+'</span><span class="chev">›</span></button>';}).join(''):'<div class="msgnote">NO PROGRAMS YET</div>');
  };
  saveProfileEdits=async function(){
    const btn=document.getElementById('saveProfileBtn'),v=id=>document.getElementById(id)?.value.trim()||'';
    const updates={full_name:v('edit_full_name'),username:v('edit_username').replace(/^@/,'')||null,phone:v('edit_phone')||null,
      location:v('edit_location')||null,preferred_channel:v('edit_channel')||null,avatar_url:v('edit_avatar_url')||null,updated_at:new Date().toISOString()};
    if(!updates.full_name){banner('!','Name required','Enter your full name.');return;}
    const file=document.getElementById('edit_avatar_file')?.files[0];
    if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>3*1024*1024)){banner('!','Invalid photo','Choose a JPG, PNG or WebP under 3 MB.');return;}
    if(btn){btn.disabled=true;btn.textContent='Saving…';}
    try{
      if(file){
        const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
        const path='clients/'+S.uid+'/'+Date.now()+'.'+ext;
        const storage=sb.storage.from('avatars');const up=await storage.upload(path,file,{contentType:file.type});
        if(up.error)throw up.error;
        updates.avatar_url=storage.getPublicUrl(path).data.publicUrl;
      }
      const r=await sb.from('profiles').update(updates).eq('id',S.uid);if(r.error)throw r.error;
      S.profile={...(S.profile||{}),...updates};
      const cp={experience_level:v('edit_experience')||null,primary_goal:v('edit_goal')||null,updated_at:new Date().toISOString()};
      const cr=await sb.from('client_profiles').upsert({id:S.uid,...cp},{onConflict:'id'});if(cr.error)throw cr.error;
      S.clientProfile={...(S.clientProfile||{}),...cp};profileEditMode=false;updateBadges();renderProfile();banner('✓','Profile updated','Your changes were saved.');
    }catch(err){banner('!','Could not save all changes',err.message||'Please try again.');}
    finally{if(btn){btn.disabled=false;btn.textContent='Save changes';}}
  };
  let previewUrl='';
  document.addEventListener('change',e=>{
    if(e.target.id!=='edit_avatar_file')return;
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    const file=e.target.files[0],box=document.getElementById('clientAvatarPreview');
    if(file&&box){previewUrl=URL.createObjectURL(file);box.innerHTML='<img alt="Photo preview">';box.firstChild.src=previewUrl;}
  });
  document.addEventListener('click',e=>{
    if(e.target.id!=='clearClientAvatar')return;
    document.getElementById('edit_avatar_file').value='';document.getElementById('edit_avatar_url').value='';
    document.getElementById('clientAvatarPreview').textContent='C';
  });
})();
