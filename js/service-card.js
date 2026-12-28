/* Shared service cards and details for both consoles. */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
  function shade(name){let h=0;for(const c of String(name))h=(h*31+c.charCodeAt(0))|0;return Math.abs(h)%6;}
  function price(s){return s.rate==null||s.rate===''?'Ask for pricing':'₦'+Number(s.rate).toLocaleString('en-NG')+(s.unit?' '+s.unit:'');}
  function description(s){return s.description||s.desc||'';}
  function card(s,options={}){
    const img=options.image||s.image_url||s.cover_image||'';
    const label=options.archived?'Archived':s.visibility==='private'?'Private service':'Current focus';
    return '<article class="shared-service-card">'+
      '<button type="button" class="shared-service-main" data-service-open="'+esc(s.id)+'" aria-label="View details for '+esc(s.name)+'">'+
        '<span class="shared-service-cover shade-'+shade(s.name)+'">'+
          (img?'<img src="'+esc(img)+'" alt="" loading="lazy" onerror="this.remove()">':'')+
          '<span class="shared-service-cover-label">'+esc(label)+'</span><span class="shared-service-title">'+esc(s.name)+'</span>'+
        '</span>'+
        '<span class="shared-service-info">'+
          (options.instructor?'<span class="shared-service-by">'+esc(options.instructor)+'</span>':'')+
          '<span class="shared-service-bottom"><strong>'+esc(price(s))+'</strong><span class="shared-service-arrow">'+arrow+'</span></span>'+
        '</span>'+
      '</button>'+(options.menu||'')+'</article>';
  }
  function detail(s){
    const d=description(s);
    const initials=String(s.instructorName||'Instructor').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
    return '<div class="shared-service-detail"><div class="shared-service-detail-cover shade-'+shade(s.name)+'">'+
      '<span class="shared-service-cover-label">Service details</span><h2 id="service-dialog-title">'+esc(s.name)+'</h2></div>'+
      '<div class="shared-service-detail-body">'+
      '<div class="shared-service-detail-facts"><div><small>Price</small><b>'+esc(price(s))+'</b></div>'+
      '<div><small>Visibility</small><b>'+esc(s.visibility==='private'?'Private':'Public')+'</b></div></div>'+
      '<h3>About this service</h3><p class="shared-service-description">'+esc(d||'No description has been added yet.')+'</p>'+
      (s.instructorId?'<button type="button" class="service-instructor-link" data-service-instructor="'+esc(s.instructorId)+'">'+
        '<span class="service-instructor-avatar">'+esc(initials)+(s.instructorAvatar?'<img src="'+esc(s.instructorAvatar)+'" alt="" onerror="this.remove()">':'')+'</span>'+
        '<span><small>View instructor</small><b>'+esc(s.instructorName||'Instructor')+'</b></span><span class="service-instructor-arrow" aria-hidden="true">→</span></button>':'')+
      '<div class="shared-service-detail-actions">'+
      '<button type="button" class="service-close">Close</button></div></div></div>';
  }
  let dialog;
  function open(id){
    const s=window.StrakaServiceLookup&&window.StrakaServiceLookup(id);if(!s)return;
    if(!dialog){
      dialog=document.createElement('dialog');dialog.className='service-dialog';dialog.setAttribute('aria-labelledby','service-dialog-title');
      document.body.appendChild(dialog);
      dialog.addEventListener('click',e=>{
        if(e.target===dialog||e.target.closest('.service-close'))dialog.close();
        const go=e.target.closest('[data-service-instructor]');
        if(go){dialog.close();if(typeof show==='function')show('inst',go.dataset.serviceInstructor);}
      });
    }
    dialog.innerHTML=detail(s);dialog.showModal();
  }
  document.addEventListener('click',e=>{const b=e.target.closest('[data-service-open]');if(b){e.preventDefault();open(b.dataset.serviceOpen);}});
  window.StrakaServiceUI={card,detail,open};
})();
