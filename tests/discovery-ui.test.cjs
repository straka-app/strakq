const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'instructor/index.html'),'utf8');
test('assignment step offers searchable client portraits and a new-client option',()=>{
  const step=html.slice(html.indexOf('function wzStep1()'),html.indexOf('function wzStep2()'));
  let markup='';
  const el={addEventListener(){}};
  const ctx={WA:{step:1,clientId:'',newClient:null},S:{clients:[
    {id:'client-1',name:'Alex Smith',avatar_url:'https://example.com/alex.jpg',status:'active'}
  ],subs:[]},wzShell:s=>markup=s,$:()=>el,$$:()=>[],
    esc:s=>String(s??''),initials:()=> 'AS'};
  vm.createContext(ctx);vm.runInContext(step,ctx);ctx.wzStep1();
  assert.match(markup,/wzClientSearch/);
  assert.match(markup,/https:\/\/example.com\/alex.jpg/);
  assert.match(markup,/name="wzCl"/);
  assert.match(markup,/New client/);
});
test('mobile brand is visible and dashboard footer has no sign-out button',()=>{
  const css=fs.readFileSync(path.join(root,'instructor/console-ui.css'),'utf8');
  assert.match(css,/@media\(max-width:1023px\)[\s\S]*?\.topbar \.tbBrand\{display:inline-flex/);
  const footer=html.slice(html.indexOf('<footer class="pageFoot">'),html.indexOf('</footer>',html.indexOf('<footer class="pageFoot">')));
  assert.doesNotMatch(footer,/sign out/i);
});
