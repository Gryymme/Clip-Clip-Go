// Isolated production-render fixtures. No desktop control, real app data or registry.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
const baseline=process.argv.includes('--baseline'),out=path.resolve('.engine-cache/ui-110');await mkdir(out,{recursive:true});
function pngPixels(png){
 let pos=8,width,height,bpp;const data=[];
 while(pos<png.length){const n=png.readUInt32BE(pos),kind=png.toString('ascii',pos+4,pos+8),bytes=png.subarray(pos+8,pos+8+n);if(kind==='IHDR'){width=bytes.readUInt32BE();height=bytes.readUInt32BE(4);assert.equal(bytes[8],8);bpp=bytes[9]===6?4:3;assert.ok([2,6].includes(bytes[9]));}if(kind==='IDAT')data.push(bytes);pos+=n+12;}
 const packed=inflateSync(Buffer.concat(data)),stride=width*bpp,pixels=Buffer.alloc(height*stride);
 for(let y=0;y<height;y++){const filter=packed[y*(stride+1)];for(let x=0;x<stride;x++){const i=y*stride+x,a=x>=bpp?pixels[i-bpp]:0,b=y?pixels[i-stride]:0,c=y&&x>=bpp?pixels[i-stride-bpp]:0,p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);const predict=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):pa<=pb&&pa<=pc?a:pb<=pc?b:c;pixels[i]=(packed[y*(stride+1)+x+1]+predict)&255;}}
 return {width,height,bpp,pixels};
}
const contract=JSON.parse(await readFile('src-tauri/src/downloader/compatibility.json','utf8'));
const base={startedAt:1800000000000,finishedAt:1800000030000,summary:'WEBM · selected audio: Japanese ∙ Original',source:'Portfolio interview final mix.wav',output:null,failure:null,category:'video'};
const records=[{...base,id:'completed',task:'Downloader',title:'Q3 Board Deck — FINAL (revised) v12 [approved by legal].webm',status:'completed',output:'C:\\Fixture outputs\\Portfolio interview with original audio.webm'},
 {...base,id:'failed',task:'Converter',title:'Đặng Thị Ngọc Hân — 王秀英 — نور الهدى عبد الرحمن',status:'failed',failure:'Choose a different output destination and retry.'},
 {...base,id:'cancelled',task:'Images to PDF',title:'IMG_20250914_183022_HDR_portrait_edited_edited.HEIC',status:'cancelled'},
 {...base,id:'no-output',task:'Merge PDF',title:'Untitled',status:'completed'}];
const fixtureControls=`const mode=new URL(location.href).searchParams.get('data')||'worst';if(mode==='demo')fixture.records=[{...fixture.records[0],title:'Portfolio interview.webm'}];if(mode==='empty')fixture.records=[];if(mode==='one')fixture.records=fixture.records.slice(0,1);if(mode==='many')fixture.records=Array.from({length:500},(_,i)=>({...fixture.records[i%4],id:'fixture-'+i}));addEventListener('DOMContentLoaded',()=>{const n=document.createElement('div');n.id='fixture-data-switch';n.style.cssText='position:fixed;bottom:3px;left:50%;transform:translateX(-50%);z-index:9999;background:#333;color:white;padding:4px;border-radius:6px;font:11px system-ui';for(const [value,label] of [['demo','Demo data'],['worst','Worst case'],['empty','Empty'],['one','One'],['many','500 rows']]){const b=document.createElement('button');b.textContent=label;b.disabled=mode===value;b.onclick=()=>location.search='data='+value;n.append(b)}document.body.append(n)});`;
const boot=`localStorage.setItem('clipclipgo.theme','dark');window.isTauri=true;window.fixture={calls:[],phase:'ready',hold:false,records:${JSON.stringify(records)}};window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback(){return 1},unregisterCallback(){},async invoke(cmd,args){fixture.calls.push({cmd,args});const status=()=>({phase:fixture.phase,message:fixture.phase==='connected'?'Connected through an extension handshake.':'Bridge ready. Open the extension popup and click Connect.',candidate:null,published:false,browserChoice:{recommended:null,browsers:[],explanation:''},extensionId:'a'.repeat(32),bridgePresent:true,bridgeRecovery:{kind:'current',canRecover:false,extensionId:'a'.repeat(32),message:'Current'},extensionFolder:{path:${JSON.stringify('C:\\Users\\Fixture\\Documents\\Portfolio releases\\ClipClipGO\\extension')},source:'installation'}});if(cmd==='history_change')return {enabled:true,records:fixture.records};if(cmd==='history_thumbnail_cache')return [];if(cmd==='configure_engines')return {ready:true,formats:[],message:'Ready',ffmpegVersion:'fixture',ffprobeVersion:'fixture'};if(cmd==='download_capabilities')return {contract:${JSON.stringify(contract)},encoders:${JSON.stringify(contract.encoders.map(e=>e.id))},ytDlp:'fixture',deno:'fixture'};if(cmd==='companion_status')return status();if(cmd==='connect_browser_companion'){if(fixture.hold)await new Promise(r=>fixture.release=r);return status();}if(cmd==='history_open'||cmd==='browser_companion_action')return null;if(cmd==='history_delete')throw Error('Fixture: outputs are never deleted');return null;}};`;
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('content-type','text/html');res.end((await readFile('dist/index.html','utf8')).replace('<head>','<head><script>'+boot+fixtureControls+'</script>'));return;}const file=path.resolve('dist','.'+url.pathname);if(!file.startsWith(path.resolve('dist')+path.sep))throw Error();res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.ttf')?'font/ttf':'application/octet-stream');res.end(await readFile(file));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(path.join(out,'profile-'));
const child=spawn(process.env.SHELL_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--disable-extensions','--disable-background-networking','--no-first-run','--no-proxy-server','--enable-features=ElasticOverscroll','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});child.stderr.on('data',()=>{});
let ws;
try{
 let port;for(let n=0;n<100;n++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(port);
 ws=new WebSocket((await(await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
 const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>reject(Error(method+' timed out')),30000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params,sessionId}));});
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'}),{sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const run=async(expression)=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
 const until=e=>run(`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(${e}){clearInterval(t);resolve(true)}else if(++n>200){clearInterval(t);reject(${JSON.stringify(e)})}},20)})`);
 const wait=(ms=180)=>run(`new Promise(r=>setTimeout(r,${ms}))`);
 const nav=async page=>{await run(`[...document.querySelectorAll('.navigation-button')].find(n=>n.textContent===${JSON.stringify(page)}).click()`);await until(`document.querySelector('.navigation-button[aria-current="page"]').textContent===${JSON.stringify(page)}`);};
 const shot=async(name,clip)=>{const r=await cdp('Page.captureScreenshot',{format:'png',...(clip?{clip}: {})},sessionId);await writeFile(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));return Buffer.from(r.data,'base64');};
 await cdp('Emulation.setFocusEmulationEnabled',{enabled:true},sessionId);
 await cdp('Emulation.setDeviceMetricsOverride',{width:1100,height:740,deviceScaleFactor:1,mobile:false},sessionId);
 await cdp('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);await until("document.documentElement.dataset.startup==='ready'&&document.querySelectorAll('.queue-card').length===4");
 await run("document.fonts.ready");await nav('Settings');await wait(800);
 if(process.argv.includes('--modal-only')){
  await nav('Downloader');await wait(800);
  const results=[];
  for(const theme of ['dark','light'])for(const glass of [false,true]){
   await run(`document.documentElement.dataset.theme='${theme}';document.documentElement.toggleAttribute('data-glass',${glass});document.body.style.background='${theme==='dark'?'#181818':'#fafafa'}'`);await wait(180);
   const before=pngPixels(await shot(`dim-baseline-${theme}-${glass}`,{x:30,y:45,width:80,height:100,scale:1}));
   await run("window.blurFrames=[];window.checkModalFrames=()=>{const d=document.querySelector('dialog[open]');if(!d)return;const b=getComputedStyle(d,'::backdrop');blurFrames.push([b.backdropFilter,b.filter,...[document.documentElement,document.body,document.querySelector('.app-shell'),document.querySelector('main'),document.querySelector('.page-content')].filter(Boolean).map(n=>getComputedStyle(n).filter)]);requestAnimationFrame(checkModalFrames)};[...document.querySelectorAll('button')].find(b=>b.textContent==='Browser companion setup').click()");
   await until("document.querySelector('dialog[open]')");await run('checkModalFrames()');await wait(180);
   const copy=await run("(()=>{const rows=[...document.querySelectorAll('.companion-steps>li')];return {text:[rows[0].querySelector('p').textContent,rows[1].querySelector('p').textContent,rows[2].querySelector('label').textContent,rows[3].querySelector('p').textContent],bold:rows.slice(0,2).map(n=>[...n.querySelectorAll('strong')].map(b=>b.textContent)),help:document.querySelector('#companion-id-help').textContent}})()");
   assert.deepEqual(copy.text,["Open your browser's extensions page, then enable developer mode.",'Choose load unpacked.','Copy the extension ID from the extension page and paste it on the text box below.','Keep the ClipClipGO app running, then open the extension popup and click Connect.']);
   assert.deepEqual(copy.bold,[['extensions','developer mode'],['load unpacked']]);assert.equal(copy.help,'Find the extension’s ID below its name: 32 lowercase letters (a–p).');
   const dim=await run("(()=>{const d=document.querySelector('dialog');return {color:getComputedStyle(d,'::backdrop').backgroundColor,surface:getComputedStyle(d).backgroundColor}})()");
   assert.ok(!dim.surface.includes('rgba'));const c=dim.color.match(/[0-9.]+/g).map(Number);assert.deepEqual(c.slice(0,3),[0,0,0]);assert.ok(c[3]>0&&c[3]<1);
   const after=pngPixels(await shot(`dim-open-${theme}-${glass}`,{x:30,y:45,width:80,height:100,scale:1}));let error=0;
   for(let n=0;n<before.width*before.height;n++)for(let k=0;k<3;k++)error+=Math.abs(after.pixels[n*after.bpp+k]-before.pixels[n*before.bpp+k]*(1-c[3]));
   error/=before.width*before.height*3;assert.ok(error<2,'rendered page is not a sharp neutral-black dim: '+error);
   await run("document.querySelector('dialog .setup-dialog-heading button').click()");await until("!document.querySelector('dialog')");
   const frames=await run('blurFrames');assert.ok(frames.length>3);assert.ok(frames.every(f=>f.every(v=>v==='none')),'modal-induced blur during transition');
   results.push({theme,glass,frames:frames.length,renderedDimmingMeanError:error});
  }
  await writeFile(path.join(out,'modal-refinements.json'),JSON.stringify(results,null,2));console.log('Dim-only modal rendering/transitions and exact setup copy passed.',results);
 }else{
 const oldMain=await run("window.originalMain=document.querySelector('main');true");
 for(let n=0;n<12;n++){
  await cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x:760,y:260,deltaX:0,deltaY:n%2?-1200:1200},sessionId);
  await nav(n%2?'Settings':'History');
 }
 await nav('Settings');await wait(900);await run("document.querySelector('main').scrollTop=0;document.querySelector('.main-scrollport')?.scrollTo(0,0)");await wait(200);
 const scroll=await run("(()=>{const m=document.querySelector('main'),s=document.querySelector('.main-scrollport')||m,h=document.querySelector('h1');return {sameScrollOwner:m===originalMain,headings:document.querySelectorAll('h1').length,title:h.textContent,scrollTop:s.scrollTop,overscroll:getComputedStyle(s).overscrollBehavior,animations:document.querySelector('.page-content').getAnimations().length}})()");
 assert.equal(scroll.headings,1);assert.equal(scroll.title,'Settings');assert.equal(scroll.scrollTop,0);
 const rendered=pngPixels(await shot(baseline?'baseline-settings':'settings-scroll-regression'));
 const bounds=await run("(()=>{const m=document.querySelector('main').getBoundingClientRect(),h=document.querySelector('h1').getBoundingClientRect();return {x:h.left,y:m.top+1,bottom:h.top-2}})()");const colors=new Set();
 for(let y=Math.ceil(bounds.y);y<Math.floor(bounds.bottom);y++)for(let x=Math.ceil(bounds.x);x<Math.ceil(bounds.x)+180;x++){const i=(y*rendered.width+x)*rendered.bpp;colors.add(rendered.pixels.subarray(i,i+3).toString('hex'));}
 scroll.headingPaddingColors=colors.size;assert.equal(colors.size,1,'stale glyph pixels in the heading top-padding strip');
 if(baseline){await writeFile(path.join(out,'baseline.json'),JSON.stringify(scroll,null,2));console.log('Baseline:',scroll);}
 else {
  assert.equal(scroll.sameScrollOwner,true);assert.equal(scroll.animations,0);
  // UI checks below intentionally operate on the actual production components.
  await nav('History');await wait(800);
  assert.equal(await run("[...document.querySelectorAll('.history-disclosure')].every(b=>b.getAttribute('aria-expanded')==='false')"),true);
  await run("document.querySelector('.history-disclosure').click()");await wait(180);
  assert.equal(await run("document.querySelector('.history-card-details').hidden"),false);
  const preview=await run("(()=>{const p=document.querySelector('.history-card .file-preview').getBoundingClientRect();return [p.width,p.height]})()");assert.deepEqual(preview,[88,80]);
  await shot('history-expanded');
  await run("document.querySelector('.history-card details summary').click()");await wait(180);
  assert.equal(await run("document.querySelector('.history-disclosure').getAttribute('aria-expanded')"),'true');
  await run("document.querySelector('.history-card .queue-actions button').click()");await wait(50);
  assert.equal(await run("document.querySelector('.history-disclosure').getAttribute('aria-expanded')"),'true');assert.ok(await run("fixture.calls.some(c=>c.cmd==='history_open')"));
  assert.equal(await run("document.querySelectorAll('.history-card')[1].querySelector('.queue-state').textContent"),'Failed');
  assert.equal(await run("[...document.querySelectorAll('.history-card')[1].querySelectorAll('.queue-actions button')].slice(0,2).every(b=>b.disabled)"),true);
  for(let n=0;n<7;n++)await run("document.querySelector('.history-disclosure').click()");await wait(220);
  await run("document.querySelector('.history-disclosure').focus()");
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13},sessionId);await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);await wait(180);
  assert.equal(await run("document.querySelector('.history-disclosure').getAttribute('aria-expanded')"),'true');
  await run("(()=>{const t=document.querySelector('.history-card h3'),r=document.createRange();r.selectNodeContents(t);getSelection().removeAllRanges();getSelection().addRange(r);t.click()})()");
  assert.equal(await run("document.querySelector('.history-disclosure').getAttribute('aria-expanded')"),'true');await run('getSelection().removeAllRanges()');
  await run("document.querySelector('.history-card [aria-label=\"Source paths\"]').focus();document.querySelector('.history-card').click()");await wait(180);
  assert.equal(await run("document.querySelector('.history-card-details').inert&&document.activeElement===document.querySelector('.history-disclosure')"),true);
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);await run("document.querySelector('.history-disclosure').click()");
  assert.equal(await run("document.querySelector('.history-card-details').getAnimations().length"),0);await run("document.querySelector('.history-disclosure').click()");
  await cdp('Emulation.setEmulatedMedia',{features:[]},sessionId);
  await shot('history-collapsed');
  await nav('Settings');await nav('History');assert.equal(await run("document.querySelector('.history-disclosure').getAttribute('aria-expanded')"),'false');
  await nav('Downloader');await run("(()=>{const i=document.querySelector('#media-url');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'https://example.test/portfolio');i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Browser companion setup').click()");await until("document.querySelector('dialog[open]')");await wait(200);
  assert.equal(await run("document.querySelector('h1').textContent"),'Online Video Downloader');
  assert.equal(await run("document.querySelectorAll('.companion-steps>li').length"),4);
  assert.equal(await run("(document.querySelector('.companion-connection-status').textContent.match(/Bridge ready/g)||[]).length"),1);
  assert.equal(await run("new Set([...document.querySelectorAll('.companion-steps>li>p:first-child,.companion-steps label')].map(n=>getComputedStyle(n).fontSize)).size"),1);
  const row=await run("(()=>{const i=document.querySelector('#companion-extension-id').getBoundingClientRect(),b=document.querySelector('.companion-id-row button').getBoundingClientRect();return [Math.abs(i.top-b.top)<3,i.width>b.width]})()");assert.deepEqual(row,[true,true]);
  assert.equal(await run("document.querySelector('.companion-steps>li:nth-child(4)>p').textContent"),'Keep the ClipClipGO app running, then open the extension popup and click Connect.');
  await run("[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Copy address').click()");await until("document.querySelector('.companion-steps>li .copy-feedback')");
  assert.ok(await run("document.querySelector('.companion-steps>li .copy-feedback').textContent.includes('Copied chrome://extensions/')"));
  await run("[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Copy folder path').click()");await until("document.querySelector('.companion-steps>li:nth-child(2) .copy-feedback')");
  for(const theme of ['dark','light'])for(const glass of [false,true]){
   await run(`document.documentElement.dataset.theme=${JSON.stringify(theme)};document.documentElement.toggleAttribute('data-glass',${glass})`);await wait(160);
   assert.ok(await run("!getComputedStyle(document.querySelector('dialog')).backgroundColor.includes('rgba')"));await shot('setup-'+theme+(glass?'-glass':''));
  }
  const before=await run("fixture.calls.filter(c=>c.cmd==='connect_browser_companion').length");
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:8,y:8},sessionId);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:8,y:8},sessionId);await until("!document.querySelector('dialog')");
  assert.equal(await run("fixture.calls.filter(c=>c.cmd==='connect_browser_companion').length"),before);assert.equal(await run("document.querySelector('#media-url').value"),'https://example.test/portfolio');
  await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Browser companion setup').click()");await until("document.querySelector('dialog[open]')");await wait(180);
  const inside=await run("(()=>{const r=document.querySelector('dialog').getBoundingClientRect();return {x:r.left+30,y:r.top+110}})()");
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...inside},sessionId);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:8,y:8},sessionId);await wait(200);assert.equal(await run("!!document.querySelector('dialog[open]')"),true);
  await run("fixture.hold=true;document.querySelector('.companion-id-row button').click()");await until("document.querySelector('dialog .setup-dialog-heading button').disabled");
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:8,y:8},sessionId);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:8,y:8},sessionId);await wait(180);assert.equal(await run("!!document.querySelector('dialog[open]')"),true);
  await run('fixture.hold=false;fixture.release()');await until("!document.querySelector('dialog .setup-dialog-heading button').disabled");
  await cdp('Emulation.setDeviceMetricsOverride',{width:640,height:580,deviceScaleFactor:1,mobile:false},sessionId);await wait(180);
  assert.equal(await run("document.querySelector('.companion-dialog-content').scrollWidth<=document.querySelector('.companion-dialog-content').clientWidth+1"),true);await shot('setup-narrow');
  assert.equal(await run("(()=>{const h=document.querySelector('.setup-dialog-heading'),y=h.getBoundingClientRect().top;document.querySelector('.companion-dialog-content').scrollTop=1000;return h.getBoundingClientRect().top===y})()"),true);
  await run("document.querySelector('dialog .setup-dialog-heading button').click()");await until("!document.querySelector('dialog')");
  await nav('History');await wait(200);await cdp('Emulation.setDeviceMetricsOverride',{width:480,height:740,deviceScaleFactor:1,mobile:false},sessionId);await wait(180);
  assert.equal(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"),true);await shot('history-narrow-worst-case');
  const removalCalls=await run("fixture.calls.filter(c=>c.cmd==='history_delete'||c.cmd==='remove_browser_bridge'||c.cmd==='history_change'&&c.args?.change?.action==='clear').length");
  await run("[...document.querySelector('.history-card').querySelectorAll('button')].find(b=>b.ariaLabel==='Remove from History').click()");await until("document.querySelector('dialog[open]')");await wait(180);
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:8,y:8},sessionId);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:8,y:8},sessionId);await until("!document.querySelector('dialog')");
  await run("document.querySelector('.section-heading-row button').click()");await until("document.querySelector('dialog[open]')");await wait(180);
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:8,y:8},sessionId);await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:8,y:8},sessionId);await until("!document.querySelector('dialog')");
  await nav('Settings');await run("[...document.querySelectorAll('button')].find(b=>b.ariaLabel==='Remove Desktop Bridge').click()");await until("document.querySelector('dialog[open]')");await wait(180);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27},sessionId);await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27},sessionId);await until("!document.querySelector('dialog')");
  assert.equal(await run("fixture.calls.filter(c=>c.cmd==='history_delete'||c.cmd==='remove_browser_bridge'||c.cmd==='history_change'&&c.args?.change?.action==='clear').length"),removalCalls);
  for(const [mode,count] of [['demo',1],['empty',0],['one',1],['many',40]]){
   await cdp('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/?data=${mode}`},sessionId);
   await until(`document.documentElement.dataset.startup==='ready'&&document.querySelectorAll('.history-card').length===${count}`);
   if(mode==='many')assert.ok(await run("document.querySelector('.queue-pagination').textContent.includes('13')"));
   assert.equal(await run("[...document.querySelectorAll('.history-disclosure')].every(n=>n.getAttribute('aria-expanded')==='false')"),true);
  }
  await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:740,deviceScaleFactor:1,mobile:false},sessionId);await wait(150);
  assert.equal(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"),true);await shot('history-320-below-native-minimum');
  await writeFile(path.join(out,'results.json'),JSON.stringify({scroll,history:true,setup:true,opaqueAllThemes:true,backdrop:true,downloaderStatePreserved:true},null,2));console.log('Production UI checks passed.');
 }
 }
}finally{ws?.close();child.kill();server.close();}
