const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'instructor/index.html'),'utf8');
const startup=html.slice(html.indexOf('async function initConsole() {'),html.indexOf('async function loadAllDashboardData()'));

for(const withAvatarHelper of [false,true]){
  test('instructor startup completes '+(withAvatarHelper?'with':'without')+' avatar helper',async()=>{
    const calls=[],errors=[];
    const user={id:'instructor-id',email:'coach@example.com'};
    const row={id:user.id,role:'instructor',onboarding_complete:true,full_name:'Coach'};
    const client={
      auth:{getUser:async()=>({data:{user}})},
      from:table=>({select(){return this},eq(){return this},
        single:async()=>({data:row}),maybeSingle:async()=>({data:table==='instructor_profiles'?{bio:'Coach bio'}:null})})
    };
    const ctx={supabaseClient:client,window:{location:{origin:'http://localhost:8000'},strakaDeadline:p=>p,showDashboardStatus:()=>{}},URL,
      S:{},profile:null,instructorProfile:null,currentUser:null,
      console:{error:(...a)=>errors.push(a)},toast:(...a)=>errors.push(a),
      loadAllDashboardData:async()=>calls.push('load'),bindGlobalEvents:()=>calls.push('bind'),renderAll:()=>calls.push('render'),hideBoot:()=>{},
      setupRealtimeSubscriptions:()=>calls.push('realtime'),tick:()=>calls.push('tick'),setInterval:()=>{}};
    if(withAvatarHelper)ctx.window.resolveInstructorAvatar=async(_user,p)=>p;
    vm.createContext(ctx);vm.runInContext(startup,ctx);
    await ctx.initConsole();
    assert.deepEqual(errors,[]);
    assert.deepEqual(calls,['bind','render','load','realtime','tick']);
    assert.equal(ctx.S.instructor.name,'Coach');
  });
}
test('client settings is reached from profile without a bottom tab',()=>{
  const client=fs.readFileSync(path.join(root,'clients/index.html'),'utf8');
  assert.doesNotMatch(client,/data-tab="settings"/);
  assert.doesNotMatch(client,/data-rail="settings"/);
  assert.match(client,/id="v-settings"/);
  assert.match(fs.readFileSync(path.join(root,'clients/profile-ui.js'),'utf8'),/data-go="settings:"/);
});
test('instructor manifest is present at its linked path',()=>{
  assert.match(html,/rel="manifest" href="\/instructor\/manifest.webmanifest"/);
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'instructor/manifest.webmanifest'),'utf8'));
  assert.equal(manifest.scope,'/instructor/');
  for(const icon of manifest.icons)assert.ok(fs.existsSync(path.join(root,icon.src)));
});
