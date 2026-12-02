// Real component render/interaction checks with isolated data and a private headless profile.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('.engine-cache/job-cards');await mkdir(out,{recursive:true});
const server=await createServer({configFile:false,cacheDir:path.join(out,'vite-cache'),server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime']},appType:'custom'});
server.middlewares.use(async(req,res,next)=>{if(!req.url?.startsWith('/__job-cards-fixture'))return next();res.setHeader('content-type','text/html');res.end(await server.transformIndexHtml('/__job-cards-fixture','<html data-theme="dark"><head><style>body{background:#181818}nav{height:48px}</style></head><body><div id="root"></div><script type="module" src="/tests/fixtures/job-cards.tsx"></script></body></html>'));});
await server.listen();const address=server.httpServer.address();console.log('Fixture server ready');
const profile=await mkdtemp(path.join(out,'profile-'));
const child=spawn(process.env.SHELL_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--disable-extensions','--disable-background-networking','--no-first-run','--no-proxy-server','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});child.stderr.on('data',()=>{});
let ws;
try{
 let port;for(let n=0;n<100;n++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(port);
 ws=new WebSocket((await(await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
 const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>reject(Error(method+' timed out')),30000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params,sessionId}));});
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'}),{sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const run=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
 const until=e=>run(`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(${e}){clearInterval(t);resolve(true)}else if(++n>200){clearInterval(t);reject(${JSON.stringify(e)})}},20)})`);
 const wait=(ms=180)=>run(`new Promise(r=>setTimeout(r,${ms}))`);
 const shot=async name=>{const r=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));};
 const load=async data=>{await cdp('Page.navigate',{url:`http://127.0.0.1:${address.port}/__job-cards-fixture?data=${data}`},sessionId);await until("window.fixture?.loaded&&document.querySelector('.session-queue')");await run('document.fonts.ready');};
 const card="document.querySelector('.job-card')";
 const expanded=`${card}.querySelector('.history-disclosure').getAttribute('aria-expanded')`;
 const toggle=`${card}.querySelector('.history-disclosure').click()`;
 const preview=`(()=>{const c=${card}.getBoundingClientRect(),r=${card}.querySelector('.file-preview').getBoundingClientRect();return [r.left-c.left,r.top-c.top,r.width,r.height]})()`;
 await cdp('Emulation.setFocusEmulationEnabled',{enabled:true},sessionId);
 await cdp('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false},sessionId);
 await cdp('Runtime.enable',{},sessionId);
 await load('worst');console.log('History fixtures rendered');
 assert.equal(await run("document.querySelector('.job-card h3').textContent"),'Secret Cookie recipe final.webm');
 assert.equal(await run("[...document.querySelectorAll('.history-disclosure')].every(b=>b.getAttribute('aria-expanded')==='false')"),true);
 const collapsed=await run(preview);assert.deepEqual(collapsed.slice(2),[88,80]);
 assert.equal(await run(`(()=>{const row=${card}.querySelector('.job-card-summary').getBoundingClientRect(),p=${card}.querySelector('.file-preview').getBoundingClientRect();return (p.top+p.height/2)-(row.top+row.height/2)})()`),-4);
 await shot('history-collapsed');await run(toggle);await wait();assert.deepEqual(await run(preview),collapsed,'thumbnail moved on expansion');
 assert.equal(await run(expanded),'true');await shot('history-expanded');
 assert.equal(await run(`${card}.querySelector('.download-diagnostics').open`),false);
 await run(`${card}.querySelector('.download-diagnostics summary').click()`);await wait();assert.equal(await run(expanded),'true');assert.deepEqual(await run(preview),collapsed);
 await run(`${card}.querySelector('.file-location summary').click()`);await wait();assert.equal(await run(expanded),'true');
 await run(`${card}.querySelector('.queue-actions button').click()`);assert.equal(await run(expanded),'true');assert.equal(await run("fixture.calls.at(-1).cmd"),'history_open');
 assert.equal(await run("document.querySelectorAll('.job-card')[1].querySelector('.download-diagnostics')===null"),true);
 await run(`(()=>{const r=document.createRange();r.selectNodeContents(${card}.querySelector('h3'));getSelection().removeAllRanges();getSelection().addRange(r);${card}.querySelector('h3').click()})()`);assert.equal(await run(expanded),'true');await run('getSelection().removeAllRanges()');
 await run(`${card}.querySelector('[aria-label="Source paths"]').focus();${card}.querySelector('.queue-card-heading').click()`);await wait();
 assert.equal(await run(`${card}.querySelector('.job-card-details').inert&&document.activeElement===${card}.querySelector('.history-disclosure')`),true);
 await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13},sessionId);await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);await wait();assert.equal(await run(expanded),'true');
 for(let n=0;n<8;n++)await run(toggle);await wait();assert.equal(await run(expanded),'true');assert.deepEqual(await run(preview),collapsed);
 // Read actual computed foreground/background colors, with alpha composited over each theme.
 const contrast=[];
 for(const theme of ['light','dark'])for(const glass of [false,true]){
  await run(`document.documentElement.dataset.theme='${theme}';document.documentElement.toggleAttribute('data-glass',${glass});document.body.style.background='${theme==='light'?'#fafafa':'#181818'}'`);
  const colors=await run(`(()=>{const c=${card};return {success:getComputedStyle(c.querySelector('.queue-state')).color,failure:getComputedStyle(document.querySelectorAll('.job-card')[1].querySelector('.queue-state')).color,surface:getComputedStyle(c).backgroundColor}})()`);
  const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number),luma=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  const surface=rgb(colors.surface),bg=theme==='light'?250:24,a=surface[3]??1,base=surface.slice(0,3).map(v=>v*a+bg*(1-a));
  for(const key of ['success','failure']){const f=luma(rgb(colors[key])),b=luma(base),ratio=(Math.max(f,b)+.05)/(Math.min(f,b)+.05);assert.ok(ratio>=4.5,`${theme}/${glass}/${key}: ${ratio}`);contrast.push({theme,glass,status:key,ratio});}
  await shot(`history-${theme}${glass?'-acrylic':''}`);
 }
 await run("fixture.view('Queue')");await until("document.querySelector('h1').textContent==='Queue'");
 assert.equal(await run("[...document.querySelectorAll('.history-disclosure')].every(b=>b.getAttribute('aria-expanded')==='false')"),true);
 const qPosition=await run(preview);assert.equal(await run(`${card}.querySelector('progress').value`),25);
 assert.equal(await run(`${card}.querySelector('.job-card-details').hidden`),true);assert.ok(await run(`${card}.querySelector('.job-card-summary').textContent.includes('Downloading selected source')`));
 await run(toggle);await wait();assert.deepEqual(await run(preview),qPosition);
 await run(`window.originalCard=${card};fixture.update()`);await until(`${card}.querySelector('progress').value===73`);
 assert.equal(await run(`${card}===originalCard&&${expanded}==='true'`),true);assert.equal(await run(`${card}.getAnimations().length`),0);
 assert.ok(await run(`${card}.querySelector('.download-diagnostics').textContent.includes('ERROR: extractor')`));
 await run(`${card}.querySelector('.download-diagnostics summary').click()`);await wait();assert.equal(await run(expanded),'true');
 await run(`${card}.querySelector('.queue-actions button').click()`);assert.equal(await run("fixture.calls.at(-1).cmd"),'cancel');assert.equal(await run(expanded),'true');
 assert.equal(await run(`${card}.querySelector('.queue-actions').textContent.includes('Remove')`),false);
 const waiting="document.querySelectorAll('.job-card')[1]";
 assert.equal(await run(`${waiting}.querySelector('.queue-actions').textContent.includes('Move up')`),true);
 await run(`[...${waiting}.querySelectorAll('button')].find(b=>b.textContent.startsWith('Move down')).click()`);assert.equal(await run("fixture.calls.at(-1).cmd"),'move');
 assert.deepEqual(await run('fixture.calls.at(-1).args'),{id:'queue-1',direction:1});
 await run(`[...${waiting}.querySelectorAll('button')].find(b=>b.textContent==='Remove').click()`);assert.deepEqual(await run('fixture.calls.at(-1)'),{cmd:'remove',args:'queue-1'});
 await run("[...document.querySelectorAll('.job-card')[4].querySelectorAll('button')].find(b=>b.textContent==='Open folder').click()");assert.deepEqual(await run('fixture.calls.at(-1)'),{cmd:'open',args:{id:'queue-4',folder:true}});
 assert.equal(await run("[...document.querySelectorAll('.job-card')[3].querySelectorAll('button')].find(b=>b.textContent==='Cancelling…').disabled"),true);
 assert.equal(await run("[...document.querySelectorAll('.job-card')[7].querySelectorAll('button')].some(b=>b.textContent==='Open output')"),false);
 await shot('queue-expanded-progress');
 // Card-only hover is a one-pixel transform and never changes sibling layout.
 await run('document.activeElement.blur()');const rect=await run(`(()=>{const r=${card}.getBoundingClientRect();return {x:r.right-8,y:r.top+15}})()`);
 const sibling=await run(`${waiting}.getBoundingClientRect().top`);await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',...rect},sessionId);await wait(140);
 assert.equal(await run(`getComputedStyle(${card}).transform`),'matrix(1, 0, 0, 1, 0, -1)');assert.equal(await run(`${waiting}.getBoundingClientRect().top`),sibling);
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);await wait(30);
 assert.equal(await run(`getComputedStyle(${card}).transform`),'none');await run(toggle);await run(toggle);assert.equal(await run(`${card}.querySelector('.job-card-details').getAnimations().length`),0);
 await cdp('Emulation.setEmulatedMedia',{features:[]},sessionId);
 for(const width of [640,320]){await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false},sessionId);await wait();assert.equal(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"),true);await shot('queue-'+width);}
 await run("document.documentElement.style.fontSize='200%'");await wait();assert.equal(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"),true);await shot('queue-320-large-text');
 await run("fixture.view('History')");await until("document.querySelector('h1').textContent==='History'");await run("fixture.view('Queue')");await until("document.querySelector('h1').textContent==='Queue'");assert.equal(await run(expanded),'false');
 for(const [mode,count] of [['demo',1],['empty',0],['one',1],['many',40]]){await load(mode);assert.equal(await run("document.querySelectorAll('.job-card').length"),count);if(mode==='many')assert.ok(await run("document.querySelector('.queue-pagination').textContent.includes('13')"));}
 await writeFile(path.join(out,'results.json'),JSON.stringify({titleFallback:true,thumbnailPositionStable:true,nestedInteraction:true,queueProgressStable:true,actions:true,hover:true,reducedMotion:true,responsive:true,contrast},null,2));
 console.log('History/Queue rendered card checks passed; reports/screenshots: '+out);
}finally{ws?.close();child.kill();await server.close();}
