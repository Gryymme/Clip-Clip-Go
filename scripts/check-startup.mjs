// Local headless fixtures only: no desktop control, installed app, or personal profile.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
const dev=process.argv.includes('--dev');const vite=dev?await(await import('vite')).createServer({server:{middlewareMode:true,watch:null,hmr:false}}):null;
const root=path.resolve('.engine-cache/startup');await mkdir(root,{recursive:true});
const contract=JSON.parse(await readFile('src-tauri/src/downloader/compatibility.json','utf8'));
let hold=true,broken=false;const blocked=[];
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/'){
  const bootstrap=`window.bootErrors=[];addEventListener('error',e=>bootErrors.push(String(e.error?.stack||e.message)));addEventListener('unhandledrejection',e=>bootErrors.push(String(e.reason?.stack||e.reason)));localStorage.setItem('clipclipgo.theme',${JSON.stringify(url.searchParams.get('theme')||'system')});window.nativeCalls=[];window.__TAURI_EVENT_PLUGIN_INTERNALS__={registerListener(){},unregisterListener(){}};requestAnimationFrame(()=>requestAnimationFrame(()=>window.firstSplashFrame=performance.now()));new MutationObserver(()=>{if(document.documentElement.dataset.startup==='finishing')window.startupFadeAt??=performance.now();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-startup']});window.isTauri=true;window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback(){return 1;},unregisterCallback(){},async invoke(cmd,args){nativeCalls.push(cmd);if(cmd==='history_change'&&${url.searchParams.has('optionalFailure')})throw Error('Fixture History unavailable');if(cmd==='companion_status'&&${url.searchParams.has('optionalFailure')})throw Error('Fixture bridge unavailable');if(cmd==='history_change')return {records:[{id:'startup-record',task:'Downloader',title:'Saved Cookie recipe?',status:'completed',startedAt:1,finishedAt:2,summary:'WEBM',source:'media.test',output:'C:\\Fixture outputs\\final.webm',failure:null,category:'video',diagnostics:{version:1,items:[{stage:'downloading',engine:'yt-dlp',exitCode:0,selectedIds:['137']}]}}],enabled:true};if(cmd==='history_thumbnail_cache')return [];if(cmd==='configure_engines')return ${url.searchParams.has('handoff')?JSON.stringify({ready:true,formats:[],message:'Ready'}):'new Promise(()=>{})'};if(cmd==='download_capabilities')return {contract:${JSON.stringify(contract)},encoders:[],ytDlp:'fixture',deno:'fixture'};if(cmd==='companion_status')return {phase:'connected',message:'Connected',candidate:${url.searchParams.has('handoff')?"{id:'incoming',pageUrl:'https://example.test/watch',frameUrl:'https://example.test/watch',mediaUrl:'https://example.test/movie.mp4',mediaType:'direct',title:'Received browser media',frameId:0,documentId:'test',navigationId:'test',observedAt:Date.now(),expiresAt:Date.now()+60000,context:{referer:null}}":'null'},published:false,browserChoice:{browsers:[],explanation:''}};if(cmd==='download_status')return null;if(cmd==='inspect_browser_download')throw Error('Isolated fixture: handoff retained');return null;}};window.removals=0;new MutationObserver(rows=>{for(const row of rows)for(const n of row.removedNodes)if(n.id==='startup-splash')removals++;}).observe(document.documentElement,{subtree:true,childList:true});`;
  res.setHeader('Content-Type','text/html');const html=(await readFile(dev?'index.html':'dist/index.html','utf8')).replace('<head>','<head><script>'+bootstrap+'</script>');res.end(dev?await vite.transformIndexHtml('/',html):html);return;
 }
 if(dev){if(url.pathname==='/src/startup.ts'){if(broken){res.statusCode=404;res.end();return;}if(hold)await new Promise(r=>blocked.push(r));}vite.middlewares(req,res,()=>{res.statusCode=404;res.end();});return;}
 const file=path.resolve('dist','.'+url.pathname);if(!file.startsWith(path.resolve('dist')+path.sep))throw Error();
 if(url.pathname.startsWith('/assets/')&&url.pathname.endsWith('.js')){if(broken){res.statusCode=404;res.end();return;}if(hold)await new Promise(r=>blocked.push(r));}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.ttf')?'font/ttf':'application/octet-stream');res.end(await readFile(file));
 }catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(path.join(root,'profile-'));
// Sandbox renderer startup is unavailable here; this fresh, isolated process serves only local fixtures.
const child=spawn(process.env.SHELL_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--disable-gpu','--disable-extensions','--no-proxy-server','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
child.stderr.on('data',()=>{});
let ws;
try{
 let port;for(let n=0;n<100;n++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.ok(port,'Headless fixture renderer failed to start');
 ws=new WebSocket((await(await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
 const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>reject(Error(method+' timed out')),30000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params,sessionId}));});
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'}),{sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const run=async(expression)=>{const result=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);assert.ok(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));return result.result.value;};
 const until=expression=>run(`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(${expression}){clearInterval(t);resolve(true);}else if(++n>1000){clearInterval(t);reject('Condition timed out: '+${JSON.stringify(expression)});}},20);})`);
 const wait=()=>run('new Promise(r=>setTimeout(r,200))');
 console.log('Headless renderer connected');
 await cdp('Page.enable',{},sessionId);

 await cdp('Emulation.setDeviceMetricsOverride',{width:1100,height:740,deviceScaleFactor:1,mobile:false},sessionId);
 const navigate=async query=>{await cdp('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/?${query}`},sessionId);await until("nativeCalls.includes('plugin:window|show')");};
 if(process.argv.includes('--probe')){
  hold=false;
  for(const query of ['theme=glass-dark','theme=light&optionalFailure']){
   await navigate(query);await until("['ready','failed'].includes(document.documentElement.dataset.startup)");
   const evidence=await run("({diagnostics:clipclipgoStartupDiagnostics,errors:bootErrors,cards:document.querySelectorAll('.job-card').length,headings:[...document.querySelectorAll('h1')].map(n=>n.textContent),minimum:startupFadeAt-firstSplashFrame})");
   console.log('Startup runtime evidence:',evidence);assert.equal(evidence.diagnostics.phase,'ready');assert.deepEqual(evidence.errors,[]);assert.ok(evidence.minimum>=2000);assert.deepEqual(evidence.headings,['History']);
   assert.equal(await run("nativeCalls.filter(c=>c==='configure_engines').length"),1);
  }
  broken=true;await navigate('theme=dark');await until("document.documentElement.dataset.startup==='failed'");
  console.log('Fatal import evidence:',await run('clipclipgoStartupDiagnostics'));broken=false;
  await run("setTimeout(()=>document.querySelector('#startup-retry').click(),100);true");await new Promise(r=>setTimeout(r,300));await until("document.documentElement.dataset.startup==='ready'");
  assert.equal(await run("nativeCalls.filter(c=>c==='configure_engines').length"),1);assert.deepEqual(await run('bootErrors'),[]);console.log('Actual Retry reload reached ready once.');
 }else{
 await navigate('theme=glass-dark');
 assert.equal(await run("document.querySelector('#startup-splash')!==null&&!document.querySelector('.app-shell')"),true);
 assert.equal(await run("getComputedStyle(document.querySelector('#startup-splash')).backgroundColor"),'rgb(24, 24, 24)');
 assert.equal(await run("document.querySelector('#root').inert"),true);
 assert.equal(await run("document.querySelectorAll('#startup-splash svg use').length"),3);
 assert.equal(await run("document.querySelector('#startup-close')"),null);
 for(const [theme,width,scale,rtl] of [['light',320,1,false],['dark',1600,1,false],['light',640,2,true]]){
  await run(`window.bootErrors=[];addEventListener('error',e=>bootErrors.push(String(e.error?.stack||e.message)));addEventListener('unhandledrejection',e=>bootErrors.push(String(e.reason?.stack||e.reason)));localStorage.setItem('clipclipgo.theme',${JSON.stringify(theme)})`);
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:740,deviceScaleFactor:scale,mobile:false},sessionId);
  // Reload exercises the real early theme bootstrap before the bundle is available.
  await navigate('theme='+theme);await run(`document.documentElement.dir=${JSON.stringify(rtl?'rtl':'ltr')}`);
  const bounds=await run("(()=>{const l=document.querySelector('.startup-logo').getBoundingClientRect(),b=document.querySelector('.startup-brand').getBoundingClientRect();return {centerX:l.x+l.width/2,centerY:l.y+l.height/2,w:innerWidth,h:innerHeight,brandBottom:b.bottom,logoBottom:l.bottom,brandTop:b.top,overflow:document.documentElement.scrollWidth>innerWidth};})()");
  assert.ok(Math.abs(bounds.centerX-bounds.w/2-6)<1&&Math.abs(bounds.centerY-bounds.h/2+16)<1);assert.ok(bounds.logoBottom<bounds.brandTop&&bounds.brandBottom<bounds.h);assert.equal(bounds.overflow,false);
  const colors=await run("[...document.querySelectorAll('.startup-logo use')].map(e=>getComputedStyle(e).fill)");assert.equal(colors[0],theme==='dark'?'rgb(242, 242, 242)':'rgb(32, 32, 32)');assert.equal(colors[2],'rgb(66, 133, 244)');
  const shot=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(root,theme+'-'+width+'.png'),Buffer.from(shot.data,'base64'));
  const fonts=await run("Promise.all([document.fonts.load('600 32px Montserrat'),document.fonts.load('300 10px Montserrat')]).then(rows=>rows.every(row=>row.length>0))");assert.equal(fonts,true);
 }
 hold=false;blocked.splice(0).forEach(r=>r());await until("document.documentElement.dataset.startup==='finishing'||document.documentElement.dataset.startup==='failed'");console.log('Runtime errors:',await run('bootErrors'));assert.notEqual(await run('document.documentElement.dataset.startup'),'failed');assert.equal(await run("document.querySelector('#root').inert"),true);assert.equal(await run("document.getAnimations().filter(a=>a.effect.getTiming().duration===240).every(a=>a.effect.getKeyframes().every(f=>!('transform' in f)))"),true);await until("document.documentElement.dataset.startup==='ready'");
 assert.equal(await run("document.querySelector('h1').textContent"),'History');
 assert.equal(await run("document.querySelector('#root').inert"),false);
 assert.equal(await run("nativeCalls.filter(c=>c==='configure_engines').length"),1);
 assert.equal(await run('removals'),1);await run("dispatchEvent(new Event('clipclipgo:shell-ready'))");assert.equal(await run('removals'),1);
 // The deliberately unresolved engine/optional work never prevented shell readiness.
 await run("[...document.querySelectorAll('nav button')].find(b=>b.textContent==='Converter').click()");await until("document.querySelector('h1').textContent==='File Converter'");
 assert.deepEqual(await run("document.querySelector('.page-content').getAnimations().map(a=>a.effect.getTiming().duration).sort((a,b)=>a-b)"),[420,720]);
 assert.equal(await run("document.querySelector('.page-content').getAnimations().every(a=>a.effect.getKeyframes().every(f=>!('filter' in f)&&!('backdropFilter' in f)))"),true);
 assert.equal(await run("getComputedStyle(document.querySelector('.page-content')).filter"),'none');
 await navigate('handoff&theme=dark');await until("document.documentElement.dataset.startup==='ready'");
 assert.equal(await run("document.querySelector('h1').textContent"),'Online Video Downloader');assert.ok(await run('startupFadeAt-firstSplashFrame>=2000'),'Splash minimum must precede the additional fade');
 assert.equal(await run("nativeCalls.filter(c=>c==='inspect_browser_download').length"),1);
 assert.equal(await run("nativeCalls.filter(c=>c==='configure_engines').length"),1);
 assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),0);
 // A real initial-document error state remains actionable even if the main module is delayed.
 broken=true;await navigate('theme=dark');await until("document.documentElement.dataset.startup==='failed'");broken=false;
 assert.equal(await run("document.documentElement.dataset.startup"),'failed');assert.equal(await run("document.querySelector('#startup-error').hidden"),false);assert.equal(await run("document.activeElement.id"),'startup-retry');
 await run("dispatchEvent(new Event('clipclipgo:shell-ready'))");assert.equal(await run("document.documentElement.dataset.startup"),'failed');
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-color-scheme',value:'dark'}]},sessionId);
 hold=true;await navigate('theme=system');assert.equal(await run('document.documentElement.dataset.theme'),'dark');
 hold=false;blocked.splice(0).forEach(r=>r());await until("document.documentElement.dataset.startup==='ready'");assert.equal(await run("document.getAnimations().length"),0);
 const results={delayedBundle:true,earlyTheme:true,brandingAndResponsive:true,noSplashCloseControl:true,readyOnce:true,optionalWorkNonblocking:true,failureActions:true,handoffAndSingleMount:true,fadeOnlyAndLaterNavigation:true,reducedMotion:true};
 await writeFile(path.join(root,'results.json'),JSON.stringify(results,null,2));console.log(results);
 }
}finally{hold=false;blocked.splice(0).forEach(r=>r());ws?.close();child.kill();await new Promise(r=>server.close(r));await vite?.close();}
