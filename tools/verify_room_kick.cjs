// Real page/CSS/module in Chromium; room/session data is a local fixture.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--no-zygote','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{const u=new URL(r.request().url());const f=path.join(process.cwd(),'public',u.pathname==='/'?'index.html':u.pathname);if(u.hostname!=='app.test'||!fs.existsSync(f))return r.abort();let body=fs.readFileSync(f);if(f.endsWith('index.html'))body=Buffer.from(body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''));await r.fulfill({body,contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':undefined});});
 await page.goto('https://app.test/');await page.evaluate(()=>{document.querySelector('#appSplash')?.remove();document.querySelector('#loginScreen').classList.add('hidden');document.querySelector('#mainApp').classList.remove('hidden');document.querySelectorAll('#mainApp>.card').forEach(e=>e.classList.add('hidden'));window.setInterval=()=>0;window.currentStudent={studentId:'me'};window.hsmEnsureStudentSession_=async()=>'test';window.hideAllStudentMainScreens_=()=>{};window.setActiveMenu=()=>{};window.HANSALMAE_CONFIG={apiUrl:'https://app.test/api'};});
 let code=fs.readFileSync('public/battle-rooms.js','utf8').replace("if(document.readyState==='loading')","window.arenaTest={init,accept,open:()=>root.classList.remove('hidden')};if(document.readyState==='loading')");await page.addScriptTag({content:code});await page.evaluate(()=>{arenaTest.init();arenaTest.open();});

 page.setDefaultTimeout(2300);
 const click=sel=>page.locator(sel).first().click();
 for(const width of [320,390,768])for(const game of ['festival','castle']){
  await page.setViewportSize({width,height:844});
  const s={id:game+width,me:'a',host:'a',title:'대전',status:'waiting',round:0,capacity:4,watchCount:1,watchers:[{name:'관전자',id:'w',visit:'w1'}],visits:{a:'a1',b:'b1'},members:['a','b'].map((id,seat)=>({id,name:'학생'+id,level:1,seat,side:seat?'red':'blue',online:true,score:0,image:'./images/emblems/title-chick.png'})),settings:{game,count:10,seconds:10,mode:'engToKor',start:1,end:1,title:'단어'},castle:{blue:1000,red:1000,stats:{}},chat:[],serverNow:new Date().toISOString()};
  await page.evaluate(s=>{window.calls=[];window.fetch=async(_,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true,json:async()=>({success:true,result:s})}};arenaTest.accept(s)},s);
  await click('[data-person="b"]');await click('[data-br="askKick"]');await click('.br-watch-row [data-br="dismiss"]');
  assert.equal(await page.evaluate(()=>calls.length),0);
  await click('[data-person="b"]');await click('[data-br="askKick"]');await click('[data-br="kick"]');
  assert.equal(await page.evaluate(()=>calls[0].action),'roomKick');
  if(game==='castle'){
   for(const status of ['waiting','playing']){
    await page.evaluate(s=>arenaTest.accept(s),{...s,status,preparing:true});
    await click('[data-br="watchers"]');await click('[data-br="askKick"]');await click('[data-br="kick"]');
    assert.equal(await page.evaluate(()=>calls.at(-1).payload.target),'w');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }
  }
  console.log('PASS',width,game);
 }
 assert.deepStrictEqual(errors,[]);await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
