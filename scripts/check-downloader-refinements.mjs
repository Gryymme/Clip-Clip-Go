// Isolated headless regression fixtures. No desktop control, user data or real native commands.
import {build} from 'vite';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=path.resolve('.engine-cache/downloader-refinements');
await mkdir(root,{recursive:true});
const fixture=String.raw`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import Shell from '../../src/components/AppShell';import Disclosure from '../../src/components/Disclosure';
import Downloader from '../../src/downloader/Downloader';import {useDownloader} from '../../src/downloader/useDownloader';
import {JobStatus} from '../../src/converter/ConversionControls';import {contract} from '../../src/downloader/model';
const original={id:'en',language:'en-US',name:'English (United States) (original)',original:true,isDefault:true,descriptive:false,dubbed:false};
const dub={...original,id:'ta',language:'ta',name:'தமிழ் (dubbed)',original:false,isDefault:false,dubbed:true};
const f=(id,extra)=>({id,ext:'webm',video:false,audio:false,uncertain:false,vcodec:null,acodec:null,height:null,width:null,fps:null,bitrate:null,size:null,approximateSize:false,sampleRate:48000,channels:2,...extra});
const media={title:'Realistic metadata fixture',source:'Fixture',thumbnail:null,duration:5,audioTracks:[original,dub],defaultAudioTrack:'en',formats:[f('a-ta',{audio:true,acodec:'aac',audioTrack:'ta',bitrate:320}),f('v-webm',{video:true,vcodec:'vp9',height:1080,fps:30}),f('a-en',{audio:true,acodec:'opus',audioTrack:'en',bitrate:128}),f('combined',{video:true,audio:true,vcodec:'h264',acodec:'aac',audioTrack:'ta',ext:'mp4',height:360,fps:30})]};
window.nativeCalls=[];let inspectionId=1,kind='Demo data';
const selectedMedia=()=>{if(kind==='Empty')return {...media,formats:[],audioTracks:[],defaultAudioTrack:null};if(kind==='One')return {...media,audioTracks:[original],formats:media.formats.filter(f=>!f.audioTrack||f.audioTrack==='en')};if(kind!=='Worst case')return media;const audioTracks=[original,...Array.from({length:8},(_,i)=>({...dub,id:'ta'+i,name:'Commentary '+(i+1)+' — Đặng Thị Ngọc Hân'}))];return {...media,title:'王秀英 — 2026 Annual review (approved) '.repeat(4),audioTracks,formats:[...media.formats.filter(f=>!f.audioTrack||f.audioTrack==='en'),...audioTracks.slice(1).map(t=>f('a-'+t.id,{audio:true,acodec:'aac',audioTrack:t.id,bitrate:128}))]};};
window.__TAURI_INTERNALS__={async invoke(cmd,args={}){nativeCalls.push({cmd,args});
 if(cmd==='download_capabilities')return {contract,encoders:contract.encoders.map(e=>e.id),ytDlp:'fixture',deno:'fixture'};
 if(['download_status','inspect_download','inspect_browser_download'].includes(cmd))return {id:inspectionId++,revision:1,stage:'ready',message:'Ready',media:selectedMedia(),browserSource:null};
 if(cmd==='plan_download'){if(!selectedMedia().formats.length)throw Error('No supported source stream is available.');const s=args.settings;const t=selectedMedia().audioTracks.find(t=>t.id===s.audioTrack);const recommended=s.videoSource==='combined'?'mp4':s.audioTrack==='en'||!s.keepAudio?'webm':'mkv';return {recommendedFormat:s.mode==='video'?recommended:null,sources:['v-webm','a-'+s.audioTrack],videoSource:'v-webm',audioSource:'a-'+s.audioTrack,audioTrack:t,copyVideo:true,copyAudio:true,summary:'Output: '+s.format.toUpperCase()+' · Audio: verbose metadata',uncertain:false};}
 throw Error('Unexpected isolated native command: '+cmd);
}};
function Fixture(){const c=useDownloader(true),[page,setPage]=useState('Downloader'),[rows,setRows]=useState(1),[phase,setPhase]=useState('running');
 window.controller=c;window.choosePage=setPage;window.more=()=>setRows(r=>r+4);window.phase=setPhase;window.chooseData=async name=>{kind=name;await c.inspectBrowser('fixture');};
 const job={id:50,phase,format:'pdf',percent:25,pagesTotal:4,pagesDone:1,message:'Processing page 1',inputPath:'C:/isolated/source.pdf',destination:'C:/isolated/output.pdf'};
 return <><Shell activePage={page} onNavigate={setPage}>{page==='Downloader'?<Downloader controller={c}/>:<><Disclosure className="outer"><summary>Supported formats</summary><button id="grow" onClick={()=>setRows(r=>r+4)}>More content</button>{Array.from({length:rows},(_,i)=><p key={i}>Row {i+1}</p>)}<Disclosure className="inner"><summary>Nested details</summary><input id="nested-input" className="text-input" aria-label="Nested input"/></Disclosure></Disclosure><input id="outline" className="text-input" aria-label="Outline"/><select id="reference-select" aria-label="Reference"><option>Regular option</option></select><button className="button button-secondary" id="reference-button">Reference button</button><JobStatus controller={{job,cancel:()=>{},cancelling:false,lastEntry:{id:'old',status:'completed'}}}/></>}</Shell><label id="fixture-controls">Data <select onChange={e=>void window.chooseData(e.target.value)}>{['Demo data','Worst case','Empty','One'].map(n=><option key={n}>{n}</option>)}</select></label></>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);`;
await writeFile(path.join(root,'fixture.tsx'),fixture);
await build({configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},esbuild:{jsx:'automatic'},build:{outDir:root,emptyOutDir:false,lib:{entry:path.join(root,'fixture.tsx'),formats:['es'],fileName:()=> 'fixture.js'}}});
const css=(await readdir('dist/assets')).find(f=>f.endsWith('.css'));
const server=createServer(async(req,res)=>{try{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/'){res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/${css}"><style>#fixture-controls{position:fixed;bottom:0;right:0;z-index:999;background:#202020}#fixture-controls select{display:inline;width:auto}</style></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>`);return;}
 const file=pathname==='/fixture.js'?path.join(root,'fixture.js'):path.resolve('dist','.'+pathname);
 if(!file.startsWith(path.resolve('dist')+path.sep)&&file!==path.join(root,'fixture.js'))throw Error('Invalid fixture path');
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'font/ttf');res.end(await readFile(file));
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
 const until=expression=>run(`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(${expression}){clearInterval(t);resolve(true);}else if(++n>150){clearInterval(t);reject('Condition timed out: '+${JSON.stringify(expression)});}},20);})`);
 const wait=()=>run('new Promise(r=>setTimeout(r,200))');
 console.log('Headless renderer connected');
 await cdp('Page.enable',{},sessionId);
 await cdp('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false},sessionId);
 await cdp('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 await until("window.controller?.plan&&controller.settings.format==='webm'");
 assert.equal(await run('controller.settings.audioTrack'),'en');
 assert.deepEqual(await run("[...document.querySelector('#audio-track').options].map(o=>o.textContent)"),['English (US) ∙ Original','Tamil']);
 await run("controller.change({audioTrack:'ta'})");await until("controller.plan&&controller.settings.format==='mkv'");
 await run("controller.change({format:'mp4'})");await until("controller.plan&&controller.settings.format==='mp4'");
 await run("controller.change({audioTrack:'en',videoSource:'combined'})");await until("controller.plan&&controller.settings.audioTrack==='en'");assert.equal(await run('controller.settings.format'),'mp4');
 await run("controller.change({mode:'audio'})");await until("controller.plan&&controller.settings.mode==='audio'");
 const sizing=await run("(()=>{const a=document.querySelector('#download-format').getBoundingClientRect(),b=document.querySelector('#download-mode').getBoundingClientRect();return {a:a.width,b:b.width,parent:document.querySelector('#download-format').closest('.download-fields').getBoundingClientRect().width};})()");
 assert.ok(Math.abs(sizing.a-sizing.b)<1&&sizing.a<sizing.parent*.75,JSON.stringify(sizing));
 await run("controller.change({mode:'video'})");await until("controller.plan&&controller.settings.mode==='video'");assert.equal(await run('controller.settings.format'),'mp4');
 // Reinspection releases only the container override; both input paths retain native audio identity.
 await run("controller.inspectBrowser('fixture')");await until("controller.plan&&controller.settings.format==='webm'");
 await run("controller.setUrl('https://example.test/public')");await wait();await run('controller.inspect()');await until("controller.plan&&controller.settings.format==='webm'");
 assert.equal(await run('controller.settings.audioTrack'),'en');
 const inspections=await run("nativeCalls.filter(x=>x.cmd.startsWith('inspect_')).length");
 await run("choosePage('Converter')");await wait();
 assert.equal(await run("document.querySelectorAll('.process-status').length"),1);
 assert.equal(await run("document.querySelector('.process-status [role=status]').textContent"),'Processing page 1');
 // Native keyboard activation, nested focus, dynamic height, rapid retargeting.
 await cdp('Page.bringToFront',{},sessionId);
 await run("document.querySelector('.outer summary').focus()");
 await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'},sessionId);await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
 await until("document.querySelector('.outer summary').getAttribute('aria-expanded')==='true'");
 await run('more()');await wait();assert.equal(await run("document.querySelector('.outer>.disclosure-panel').style.height"),'');
 await run("document.querySelector('.inner summary').click()");await wait();
 assert.equal(await run("(()=>{const p=document.querySelector('.outer>.disclosure-panel');return p.clientHeight>=p.scrollHeight-1;})()"),true);
 await run("document.querySelector('#nested-input').focus();document.querySelector('.outer summary').click()");
 assert.equal(await run("document.querySelector('.outer>.disclosure-panel').inert"),true);
 assert.equal(await run("document.activeElement===document.querySelector('.outer summary')"),true);await wait();
 assert.equal(await run("document.querySelector('.outer').open"),false);
 assert.equal(await run("document.querySelector('.outer>.disclosure-panel').getBoundingClientRect().height"),0);
 await run("for(let n=0;n<5;n++)document.querySelector('.outer summary').click()");await wait();assert.equal(await run("document.querySelector('.outer').open"),true);
 // Text size, resting/error/disabled borders, blue keyboard focus, opaque/acrylic palettes.
 for(const theme of ['dark','light','glass-dark','glass-light']){
  await run(`document.documentElement.dataset.theme=${JSON.stringify(theme.endsWith('light')?'light':'dark')};document.documentElement.toggleAttribute('data-glass',${theme.startsWith('glass')});document.activeElement?.blur()`);await wait();
  const styles=await run("(()=>{const s=id=>getComputedStyle(document.querySelector(id));return {select:s('#reference-select').fontSize,summary:s('.outer summary').fontSize,weight:s('#reference-select').fontWeight,family:s('#reference-select').fontFamily,input:s('#outline').borderColor,dropdown:s('#reference-select').borderColor,button:s('#reference-button').borderColor};})()");
  assert.equal(styles.select,styles.summary);assert.equal(styles.weight,'400');assert.match(styles.family,/Montserrat/);assert.equal(styles.input,styles.button);assert.equal(styles.dropdown,styles.button);
  await run("document.querySelector('#outline').setAttribute('aria-invalid','true')");await wait();
  assert.equal(await run("(()=>{const e=document.querySelector('#outline'),p=document.createElement('i');p.style.color='var(--color-error)';document.body.append(p);const same=getComputedStyle(e).borderColor===getComputedStyle(p).color;p.remove();return same;})()"),true);
  await run("document.querySelector('#outline').removeAttribute('aria-invalid');document.querySelector('#outline').disabled=true;document.querySelector('#reference-select').disabled=true");await wait();
  assert.equal(await run("getComputedStyle(document.querySelector('#outline')).borderColor===getComputedStyle(document.querySelector('#reference-select')).borderColor"),true);
  await run("document.querySelector('#outline').disabled=false;document.querySelector('#reference-select').disabled=false");
 }
 await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
 await run("document.querySelector('#outline').focus()");assert.equal(await run("getComputedStyle(document.querySelector('#outline')).outlineWidth"),'3px');
 // Navigation is immediate; ownership and IPC inspection counts remain stable.
 const sidebar=await run("document.querySelector('.sidebar').getBoundingClientRect().x");
 await run("choosePage('Images to PDF')");await until("document.querySelector('h1').textContent==='Images to PDF'");
 assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),1);
 // Modal top-layer geometry must not inherit the content's entrance transform.
 const dialog=await run("(()=>{const d=document.createElement('dialog');d.id='motion-probe';d.textContent='Isolated modal';document.querySelector('.page-content').append(d);d.showModal();const r=d.getBoundingClientRect();return {x:r.x,y:r.y};})()");await wait();
 const settledDialog=await run("(()=>{const d=document.querySelector('#motion-probe'),r=d.getBoundingClientRect();d.close();d.remove();return {x:r.x,y:r.y};})()");assert.deepEqual(dialog,settledDialog);
 assert.equal(await run("document.querySelector('.sidebar').getBoundingClientRect().x"),sidebar);
 await run("choosePage('Merge PDF')");await until("document.querySelector('h1').textContent==='Merge PDF'");
 assert.ok(await run("document.querySelector('.page-content').getAnimations().length<=1"));await wait();
 assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),0);
 assert.equal(await run("nativeCalls.filter(x=>x.cmd.startsWith('inspect_')).length"),inspections);
 assert.equal(await run('controller.settings.audioTrack'),'en');
 await run("phase('succeeded')");await until("!document.querySelector('.process-status')");
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
 await run("choosePage('Converter')");await until("document.querySelector('h1').textContent==='Converter'");assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),0);
 await run("document.querySelector('.outer summary').click()");assert.equal(await run("document.querySelector('.outer>.disclosure-panel').getAnimations().length"),0);
 // Development-only break-ui toggle, realistic extremes, narrow/zoom/RTL.
 // 640 CSS px at scale 2 represents a 1280 px viewport at 200% browser zoom.
 await run("choosePage('Downloader')");await until("document.querySelector('#download-format')");
 await run("controller.change({audioTrack:'ta'})");await until("controller.plan&&controller.settings.audioTrack==='ta'");
 assert.deepEqual(await run("[...document.querySelector('#exact-audio').options].map(o=>o.value)"),['auto','combined','a-ta']);
 assert.deepEqual(await run("[...document.querySelectorAll('.download-streams tbody tr')].map(r=>r.firstElementChild.textContent)"),['v-webm','combined','a-ta','a-en']);
 await run("document.querySelector('main').scrollTop=100;controller.change({audioTrack:'en'})");await until("controller.plan&&controller.settings.audioTrack==='en'");assert.equal(await run("document.querySelector('main').scrollTop"),100);
 for(const data of ['Empty','One','Demo data','Worst case']){await run(`chooseData(${JSON.stringify(data)})`);await until('controller.inspection!==null');await wait();}
 for(const [width,zoom,rtl] of [[320,1,false],[1600,1,false],[640,2,false],[640,1,true]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:zoom,mobile:false},sessionId);
  await run(`document.documentElement.style.zoom=1;document.documentElement.dir=${JSON.stringify(rtl?'rtl':'ltr')}`);await wait();
  const overflow=await run("(()=>{const m=document.querySelector('main'),r=m.getBoundingClientRect();return {scroll:m.scrollWidth,client:m.clientWidth,items:[...m.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>r.right+1).slice(0,6).map(e=>({tag:e.tagName,id:e.id,cls:e.className,width:e.getBoundingClientRect().width,text:e.textContent.slice(0,70)}))};})()");
  if(overflow.scroll>overflow.client+1){const shot=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(root,'overflow.png'),Buffer.from(shot.data,'base64'));}
  assert.ok(overflow.scroll<=overflow.client+1,`Overflow at ${width}/${zoom}/${rtl}: ${JSON.stringify(overflow)}`);
 }
 const shot=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(root,'worst-case.png'),Buffer.from(shot.data,'base64'));
 const report={R1:true,R2:true,R3:true,R4:true,R5:true,R6:true,R7:true,R8:true,R9:true,limits:'Isolated frontend/native mocks; real compatibility covered by Rust tests. Native OS option menus, DWM and listening require manual checks.'};
 await writeFile(path.join(root,'results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{ws?.close();child.kill();await new Promise(r=>server.close(r));}
