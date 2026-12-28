/* The roster and notification menu are rendered independently of the other cards. */
(function(){
  'use strict';
  let rosterFilter='all';
  window.showDashboardStatus=function(message){
    const el=document.getElementById('dashboardStatus');if(!el)return;
    el.hidden=!message;el.textContent=message||'';
    if(message){const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=()=>location.reload();el.appendChild(retry);}
  };
  window.renderClients=function(){
    const grid=document.getElementById('cliGrid'),count=document.getElementById('cliCount'),chips=document.getElementById('fChips');
    if(!grid)return;
    const q=(document.getElementById('cliSearch')?.value||'').trim().toLowerCase();
    const clients=S.clients||[],subs=S.subs||[];
    const list=clients.filter(c=>{
      const names=subs.filter(s=>s.clientId===c.id).map(s=>getService(s.serviceId)?.name||'').join(' ');
      return (rosterFilter==='all'||c.status===rosterFilter)&&[c.name,c.phone,names].join(' ').toLowerCase().includes(q);
    });
    if(count)count.textContent=list.length+' shown';
    if(chips)chips.innerHTML=['all','active','paused'].map(f=>'<button type="button" class="roster-filter '+(f===rosterFilter?'on':'')+'" data-roster-filter="'+f+'" aria-pressed="'+(f===rosterFilter)+'">'+f[0].toUpperCase()+f.slice(1)+'</button>').join('');
    grid.innerHTML=list.length?list.map(c=>{
      const programs=subs.filter(s=>s.clientId===c.id);
      return '<article class="cliCard st-'+(c.status==='paused'?'paused':'active')+'">'+
        '<div class="cliHead"><span class="ava sm">'+(c.avatar_url?'<img src="'+esc(c.avatar_url)+'" alt="">':esc(initials(c.name)))+'</span>'+
        '<div><b>'+esc(c.name)+'</b><small>'+esc(c.status||'active')+' connection</small></div></div>'+
        (programs.length?programs.map(s=>'<button type="button" class="roster-program" data-act="view" data-id="'+esc(s.id)+'">'+
          '<span>'+esc(getService(s.serviceId)?.name||'Training program')+'<small>'+esc(s.status||'')+'</small></span><span>›</span></button>').join(''):
          '<p class="mSub">No service assigned yet.</p>')+
        '<button type="button" class="btn btn-ghost btn-sm" data-roster-assign="'+esc(c.id)+'">Assign service</button></article>';
    }).join(''):'<div class="panel empty">No matching clients yet.</div>';
  };
  window.renderBell=function(){
    const menu=document.getElementById('bellDD'),badge=document.getElementById('bellBadge'),side=document.getElementById('sideNotifBadge');
    const sessions=typeof pendingList==='function'?pendingList():[],requests=S.pendingConnections||[],n=sessions.length+requests.length;
    for(const el of [badge,side])if(el){el.textContent=n;el.hidden=!n;el.style.display=n?'':'none';}
    if(!menu)return;
    menu.innerHTML='<div class="bellHeading">Pending actions</div>'+
      sessions.map(({sub,p})=>'<button class="bellItem" data-act="confirm" data-id="'+esc(sub.id)+'" data-sessid="'+esc(p.id||'')+'"><span class="dot"></span><span class="txt"><b>Confirm session</b><small>'+esc(clientName(sub))+'</small></span></button>').join('')+
      (requests.length?'<button class="bellItem" data-roster-review><span class="dot"></span><span class="txt"><b>Connection requests</b><small>'+requests.length+' awaiting review</small></span></button>':'')+
      (!n?'<p class="mSub" style="padding:14px">You’re all caught up.</p>':'');
  };
  document.addEventListener('click',e=>{
    const f=e.target.closest('[data-roster-filter]');
    if(f){rosterFilter=f.dataset.rosterFilter;window.renderClients();return;}
    if(e.target.closest('[data-roster-review]')){showPage('clients');document.getElementById('connMount')?.scrollIntoView({behavior:'smooth'});return;}
    const a=e.target.closest('[data-roster-assign]');
    if(a&&typeof openAssign==='function'){
      openAssign();
      if(document.getElementById('wzBody')&&typeof WA!=='undefined'){WA.clientId=a.dataset.rosterAssign;renderWz();}
    }
  });
})();
