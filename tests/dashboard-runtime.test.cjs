/* Exercise both real page scripts against an in-memory DOM and Supabase stub. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
class Element{
  constructor(tag='div',id='',cls=''){
    this.tagName=tag.toUpperCase();this.id=id;this._html='';this.style={};this.dataset={};this.children=[];
    const classes=new Set(cls.split(/\s+/).filter(Boolean));
    this.classList={add:(...x)=>x.forEach(v=>classes.add(v)),remove:(...x)=>x.forEach(v=>classes.delete(v)),
      contains:x=>classes.has(x),toggle:(x,on)=>{const v=on===undefined?!classes.has(x):on;v?classes.add(x):classes.delete(x);return v;}};
  }
  set innerHTML(v){this._html=String(v)}get innerHTML(){return this._html}
  addEventListener(){} removeEventListener(){} setAttribute(){} removeAttribute(){} remove(){this.removed=true}
  querySelector(s){return s==='.fabActs'?new Element():null}querySelectorAll(){return []}closest(){return null}appendChild(e){this.children.push(e);return e}
  insertAdjacentHTML(_,s){this._html+=s}focus(){}scrollIntoView(){}click(){}
}
function boot(role,seeded=false){
  const dir=role==='instructor'?'instructor':'clients',html=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  const markup=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
  const ids=new Map(),elements=[];
  for(const m of markup.matchAll(/<([a-z][\w-]*)\b([^>]*?)>/gi)){
    const id=m[2].match(/\bid="([^"]+)"/)?.[1]||'',cls=m[2].match(/\bclass="([^"]+)"/)?.[1]||'';
    const el=new Element(m[1],id,cls);elements.push(el);if(id)ids.set(id,el);
  }
  const events={},errors=[];
  const select=s=>s.startsWith('#')?ids.get(s.slice(1).split(/[ .:\[]/)[0])||null:
    s.startsWith('.')?elements.find(e=>e.classList.contains(s.slice(1).split(/[ .:\[]/)[0]))||null:null;
  const doc={getElementById:id=>ids.get(id)||null,querySelector:select,
    querySelectorAll:s=>s.startsWith('.')?elements.filter(e=>e.classList.contains(s.slice(1).split(/[ .:\[]/)[0])):[],
    addEventListener:(t,f)=>(events[t]??=[]).push(f),createElement:t=>new Element(t),
    documentElement:new Element('html'),body:new Element('body'),hidden:false};
  const user={id:'00000000-0000-0000-0000-000000000001',email:'test@example.com',user_metadata:{},app_metadata:{}};
  const row={id:user.id,full_name:'Test User',username:'test',role:role==='instructor'?'instructor':'client',onboarding_complete:true};
  const storage=new Map();
  const rows={profiles:[row],instructor_profiles:[],client_profiles:[],services:[],subscriptions:[],sessions:[],instructor_clients:[],notifications:[],messages:[]};
  if(seeded){
    const coachId=role==='instructor'?user.id:'coach-2',clientId=role==='client'?user.id:'client-2';
    rows.profiles.push(role==='instructor'?{id:clientId,role:'client',full_name:'Client One'}:
      {id:coachId,role:'instructor',full_name:'Coach One',username:'coachone',avatar_url:'https://example.com/coach.jpg'});
    rows.instructor_profiles=[{id:coachId,bio:'Coach bio'}];
    rows.services=[{id:'service-1',instructor_id:coachId,name:'Strength Training',rate:100,visibility:'public'}];
    rows.subscriptions=[{id:'sub-1',instructor_id:coachId,client_id:clientId,service_id:'service-1',
      status:'active',total_sessions:8,rate:100}];
    rows.sessions=[{id:'session-1',subscription_id:'sub-1',instructor_id:coachId,client_id:clientId,
      session_number:1,status:'scheduled',scheduled_at:'2026-12-29T10:00:00Z'}];
    rows.instructor_clients=[{id:'connection-1',instructor_id:coachId,client_id:clientId,status:'active'}];
  }
  class Query{
    constructor(table){this.table=table;this.filters=[];this.one=false;}
    select(){return this}eq(k,v){this.filters.push([k,v]);return this}in(k,v){this.filters.push([k,v]);return this}or(){return this}order(){return this}limit(){return this}
    is(){return this}update(){return this}insert(){return this}upsert(){return this}
    single(){this.one=true;return this.result()}maybeSingle(){this.one=true;return this.result()}
    result(){const a=(rows[this.table]||[]).filter(r=>this.filters.every(([k,v])=>Array.isArray(v)?v.includes(r[k]):r[k]===v));return Promise.resolve({data:this.one?(a[0]||null):a,error:null,count:a.length})}
    then(a,b){return this.result().then(a,b)}
  }
  const channel={on(){return this},subscribe(){return this}};
  const sb={from:t=>new Query(t),rpc:async()=>({data:null,error:null}),channel:()=>channel,removeChannel:async()=>{},
    auth:{getUser:async()=>({data:{user},error:null}),getSession:async()=>({data:{session:{user}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})}};
  const loc={origin:'http://localhost:8000',protocol:'http:',hostname:'localhost',pathname:'/'+dir+'/',search:'',href:'http://localhost:8000/'+dir+'/',replace(v){this.href=v},reload(){}};
  const con={log(){},info(){},warn(){},error:(...a)=>{if(!String(a[0]).startsWith('✗'))errors.push(a.map(String).join(' '));}};
  const ctx={document:doc,location:loc,console:con,URL,URLSearchParams,Intl,Date,Math,Map,Set,Promise,JSON,Array,Object,String,Number,Boolean,RegExp,Error,
    navigator:{userAgent:'test',clipboard:{writeText:async()=>{}}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k),get length(){return storage.size},key:i=>[...storage.keys()][i]},
    supabase:{createClient:()=>sb},tailwind:{},performance:{now:()=>0},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},
    requestAnimationFrame:()=>1,IntersectionObserver:class{observe(){}unobserve(){}},MutationObserver:class{observe(){}disconnect(){}},
    URLSearchParams,addEventListener(){},scrollTo(){},matchMedia:()=>({matches:false,addEventListener(){}})};
  ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
  const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for(const m of scripts){
    if(/application\/ld\+json/.test(m[1]))continue;
    const src=m[1].match(/\bsrc="([^"]+)"/)?.[1];let code=m[2],name=dir+'/inline';
    if(src){
      if(/^https?:/.test(src))continue;
      const local=src.split('?')[0];
      name=local.startsWith('/')?local.slice(1):path.posix.normalize(dir+'/'+local);
      if(!fs.existsSync(path.join(root,name))){errors.push('Missing script '+name);continue;}
      code=fs.readFileSync(path.join(root,name),'utf8');
    }
    try{vm.runInContext(code,ctx,{filename:name});}catch(e){errors.push(name+': '+e.stack);}
  }
  for(const fn of events.DOMContentLoaded||[])try{fn()}catch(e){errors.push(e.stack)}
  return {ctx,ids,errors,doc};
}
test('client discovery, service details and instructor profile share the portrait',async()=>{
  const {ctx,ids,errors}=boot('client',true);
  for(let i=0;i<40;i++)await new Promise(r=>setImmediate(r));
  const instructor=vm.runInContext("S.instructors.get('coach-2')",ctx);
  const card=ctx.exploreCard(instructor,0);
  assert.match(card,/coach-card/);
  assert.match(card,/https:\/\/example.com\/coach.jpg/);
  const fallback=ctx.exploreCard({...instructor,avatar_url:null},0);
  assert.match(fallback,/coach-portrait/);
  assert.doesNotMatch(fallback,/<img/);
  const service=ctx.StrakaServiceLookup('service-1');
  const detail=ctx.StrakaServiceUI.detail(service);
  assert.match(detail,/data-service-instructor="coach-2"/);
  assert.match(detail,/https:\/\/example.com\/coach.jpg/);
  await ctx.show('inst','coach-2',true,true);
  assert.match(ids.get('v-inst').innerHTML,/coach-profile-hero/);
  assert.match(ids.get('v-inst').innerHTML,/https:\/\/example.com\/coach.jpg/);
  assert.deepEqual(errors,[]);
});
for(const role of ['instructor','client']){
  test(role+' renders existing services and programs',async()=>{
    const {ids,errors}=boot(role,true);
    for(let i=0;i<40;i++)await new Promise(r=>setImmediate(r));
    assert.deepEqual(errors,[]);
    if(role==='instructor'){
      assert.match(ids.get('cliGrid').innerHTML,/Client One/);
      assert.match(ids.get('svcGrid').innerHTML,/Strength Training/);
    }else assert.match(ids.get('v-subs').innerHTML,/Strength Training/);
  });
}
for(const role of ['instructor','client']){
  test(role+' renders its initial dashboard with an authenticated session',async()=>{
    const {ctx,ids,errors}=boot(role);
    for(let i=0;i<40;i++)await new Promise(r=>setImmediate(r));
    assert.deepEqual(errors,[]);
    if(role==='instructor'){
      assert.ok(ids.get('mastContent').innerHTML.includes('Test User'),'dashboard masthead rendered');
      assert.ok(ids.get('boardCells').innerHTML.length,'board rendered');
    }else{
      assert.ok(ids.get('v-subs').innerHTML.length,'subscriptions view rendered');
      assert.ok(ids.get('boot').removed,'loading overlay removed');
    }
  });
}
