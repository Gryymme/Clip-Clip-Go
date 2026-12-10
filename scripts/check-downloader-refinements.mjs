// Isolated headless regression fixtures. No desktop control, user data or real native commands.
import {build} from 'vite';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=path.resolve('.engine-cache/downloader-refinements');
await mkdir(root,{recursive:true});
const fixture=String.raw`
import React,{useEffect,useState} from 'react';import {createRoot} from 'react-dom/client';
import Shell from '../../src/components/AppShell';import Disclosure from '../../src/components/Disclosure';
import Downloader from '../../src/downloader/Downloader';import {useDownloader} from '../../src/downloader/useDownloader';
import FeatureResult from '../../src/queue/FeatureResult';
import {JobStatus} from '../../src/converter/ConversionControls';import {contract} from '../../src/downloader/model';
const original={id:'en',language:'en-US',name:'English (United States) (original)',original:true,isDefault:true,descriptive:false,dubbed:false};
const dub={...original,id:'ta',language:'ta',name:'தமிழ் (dubbed)',original:false,isDefault:false,dubbed:true};
const f=(id,extra)=>({id,ext:'webm',video:false,audio:false,uncertain:false,vcodec:null,acodec:null,height:null,width:null,fps:null,bitrate:null,size:null,approximateSize:false,sampleRate:48000,channels:2,...extra});
const media={title:'Realistic metadata fixture',source:'Fixture',thumbnail:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',duration:5,audioTracks:[original,dub],defaultAudioTrack:'en',formats:[f('a-ta',{audio:true,acodec:'aac',audioTrack:'ta',bitrate:320}),f('v-webm',{video:true,vcodec:'vp9',height:1080,fps:30}),f('a-en',{audio:true,acodec:'opus',audioTrack:'en',bitrate:128}),f('combined',{video:true,audio:true,vcodec:'h264',acodec:'aac',audioTrack:'ta',ext:'mp4',height:360,fps:30})]};
window.nativeCalls=[];let inspectionId=1,kind='Demo data',current=null,transfer=null;
const originalUrl='https://example.test/public';
const candidate=id=>({id,pageUrl:'https://example.test/page',mediaUrl:'https://example.test/manifest',mediaType:'hls',title:'Candidate '+id,expiresAt:Date.now()+600000});
window.releaseInspection=()=>{current={...current,stage:'ready',revision:2};};
window.updateTransfer=change=>{transfer={...transfer,...change,revision:transfer.revision+1};};
window.finishDownload=()=>updateTransfer({stage:'succeeded',message:'Saved'});
const selectedMedia=()=>{if(kind==='Empty')return {...media,formats:[],audioTracks:[],defaultAudioTrack:null};if(kind==='One')return {...media,audioTracks:[original],formats:media.formats.filter(f=>!f.audioTrack||f.audioTrack==='en')};if(kind!=='Worst case')return media;const audioTracks=[original,...Array.from({length:8},(_,i)=>({...dub,id:'ta'+i,name:'Commentary '+(i+1)+' — Đặng Thị Ngọc Hân'}))];return {...media,title:'王秀英 — 2026 Annual review (approved) '.repeat(4),audioTracks,formats:[...media.formats.filter(f=>!f.audioTrack||f.audioTrack==='en'),...audioTracks.slice(1).map(t=>f('a-'+t.id,{audio:true,acodec:'aac',audioTrack:t.id,bitrate:128}))]};};
window.__TAURI_INTERNALS__={async invoke(cmd,args={}){nativeCalls.push({cmd,args});
 if(cmd==='download_capabilities')return {contract,encoders:contract.encoders.map(e=>e.id),ytDlp:'fixture',deno:'fixture'};
 if(cmd==='download_status')return args.id===undefined?current:transfer;
 if(cmd==='cancel_download'){
  if(args.id!==current?.id)throw Error('Wrong operation cancelled.');
  current={...current,stage:'cancelled',revision:current.revision+1};
  return null;
 }
 if(cmd==='inspect_download'||cmd==='inspect_browser_download'){
  const browserSource=cmd==='inspect_browser_download'?candidate(args.id):null;
  const m=selectedMedia(),name=browserSource?browserSource.id:args.url;
  current={id:inspectionId++,revision:1,stage:window.holdInspection?'inspecting':'ready',message:'Inspecting',media:{...m,title:name==='fixture'||name===originalUrl?m.title:'Retrieved '+name},browserSource,percent:null,bytes:null,speed:null,total:null};
  return current;
 }
 if(cmd==='plan_download'){if(current?.id!==args.inspectionId)throw Error('Inspect again.');if(!current.media.formats.length)throw Error('No supported source stream is available.');const s=args.settings;const t=current.media.audioTracks.find(t=>t.id===s.audioTrack);const recommended=s.videoSource==='combined'?'mp4':s.audioTrack==='en'||!s.keepAudio?'webm':'mkv';return {recommendedFormat:s.mode==='video'?recommended:null,sources:['v-webm','a-'+s.audioTrack],videoSource:'v-webm',audioSource:'a-'+s.audioTrack,audioTrack:t,copyVideo:true,copyAudio:true,summary:'Output: '+s.format.toUpperCase()+' · Audio: verbose metadata',uncertain:false};}
 if(cmd==='choose_download_folder')return await new Promise(resolve=>{window.resolveSave=resolve;});
 if(cmd==='prepare_download'){if(current?.id!==args.inspectionId)throw Error('Wrong source submitted.');return {ticket:1,destination:'C:\Fixtures\chosen.webm',sourceHost:'fixture'};}
 if(cmd==='start_download'){
  transfer={id:10000,revision:1,stage:window.holdOutput?'downloading':'succeeded',message:'Receiving media',destination:'C:\\Fixtures\\chosen.webm',percent:50,bytes:512,total:1024,speed:null,eta:12};
  return transfer;
 }
 if(cmd==='discard_download')return null;
 throw Error('Unexpected isolated native command: '+cmd);
}};
function Fixture(){const [received,setReceived]=useState(null),c=useDownloader(true,received?.id),[page,setPage]=useState('Downloader'),[rows,setRows]=useState(1),[phase,setPhase]=useState('running');
 const initial=React.useRef(false);
 useEffect(()=>{c.setUrl(originalUrl);},[]);
 useEffect(()=>{if(c.capabilities&&c.url&&!initial.current){initial.current=true;void c.inspect();}},[c.capabilities,c.url]);
 window.controller=c;window.receive=id=>setReceived(id?candidate(id):null);window.choosePage=setPage;window.more=()=>setRows(r=>r+4);window.phase=setPhase;window.chooseData=async name=>{kind=name;await c.inspectBrowser('fixture');};
 const job={id:50,phase,format:'pdf',percent:25,pagesTotal:4,pagesDone:1,message:'Processing page 1',inputPath:'C:/isolated/source.pdf',destination:'C:/isolated/output.pdf'};
 return <><Shell activePage={page} onNavigate={setPage}>{page==='Downloader'?<><FeatureResult type="Downloader"/><Downloader controller={c} onBrowserSetup={()=>{}} companion={{status:{phase:'connected',candidate:received},dismiss:()=>setReceived(null)}}/></>:<><Disclosure className="outer"><summary>Supported formats</summary><button id="grow" onClick={()=>setRows(r=>r+4)}>More content</button>{Array.from({length:rows},(_,i)=><p key={i}>Row {i+1}</p>)}<Disclosure className="inner"><summary>Nested details</summary><input id="nested-input" className="text-input" aria-label="Nested input"/></Disclosure></Disclosure><input id="outline" className="text-input" aria-label="Outline"/><select id="reference-select" aria-label="Reference"><option>Regular option</option></select><button className="button button-secondary" id="reference-button">Reference button</button><JobStatus controller={{job,cancel:()=>{},cancelling:false,lastEntry:{id:'old',status:'completed'}}}/></>}</Shell><label id="fixture-controls">Data <select onChange={e=>void window.chooseData(e.target.value)}>{['Demo data','Worst case','Empty','One'].map(n=><option key={n}>{n}</option>)}</select></label></>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);`;
await writeFile(path.join(root,'fixture.tsx'),fixture);
await build({configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},esbuild:{jsx:'automatic'},build:{outDir:root,emptyOutDir:false,lib:{entry:path.join(root,'fixture.tsx'),formats:['es'],fileName:()=> 'fixture.js'}}});
const server=createServer(async(req,res)=>{try{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/'){res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><style>#fixture-controls{position:fixed;bottom:0;right:0;z-index:999;background:#202020}#fixture-controls select{display:inline;width:auto}</style></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>`);return;}
 const file=pathname==='/fixture.js'?path.join(root,'fixture.js'):pathname==='/styles.css'?path.resolve('src/styles.css'):path.resolve('public','.'+pathname);
 if(!file.startsWith(path.resolve('public/fonts')+path.sep)&&file!==path.join(root,'fixture.js')&&file!==path.resolve('src/styles.css'))throw Error('Invalid fixture path');
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'font/woff2');res.end(await readFile(file));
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
 const headerGeometry=`(()=>{const options=document.querySelector('.download-options'),footer=options.parentElement,card=options.closest('.file-container');
  const header=card.querySelector('.file-summary-header'),preview=header.querySelector('.file-preview').getBoundingClientRect();
  const content=header.querySelector('.file-summary-content').getBoundingClientRect(),actions=header.querySelector('.file-summary-actions').getBoundingClientRect();
  const rtl=document.documentElement.dir==='rtl',top=card.getBoundingClientRect().top,divider=footer.getBoundingClientRect(),row=header.getBoundingClientRect();
  return {offset:preview.top-top,height:divider.height,aligned:options.firstElementChild.textContent==='Output Format'&&
    getComputedStyle(footer).borderTopWidth==='1px'&&Math.abs((top+divider.top)-(preview.top+preview.bottom))<2&&
    (rtl?preview.left>=content.right:preview.right<=content.left)&&Math.abs((rtl?actions.left-row.left:actions.right-row.right))<1};})()`;
 async function checkExpandedSettings(){
  const short=await run(headerGeometry);
  await run("document.querySelector('.download-options summary').click()");await wait();
  const tall=await run(headerGeometry);
  assert.ok(short.aligned&&tall.aligned&&tall.height>short.height&&tall.offset===short.offset,JSON.stringify({short,tall}));
  await run("document.querySelector('.download-options summary').click()");await wait();
 }
 async function checkAudioControlOrder(){
  assert.deepEqual(await run(`(()=>{const quality=document.querySelector('#source-quality'),audio=document.querySelector('#audio-setting');
   return [quality.parentElement.nextElementSibling===audio.parentElement,audio.labels[0].textContent,[...audio.options].map(option=>option.textContent)];})()`),
   [true,'Audio setting',['Keep audio','Mute audio']]);
 }
 async function chooseAudio(value){
  await run(`(()=>{const select=document.querySelector('#audio-setting');select.value='${value}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const keep=value==='keep';
  await until(`controller.plan&&controller.settings.keepAudio===${keep}`);
  assert.equal(await run("nativeCalls.findLast(call=>call.cmd==='plan_download').args.settings.keepAudio"),keep);
 }
 console.log('Headless renderer connected');
 await cdp('Page.enable',{},sessionId);
 await cdp('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false},sessionId);
 await cdp('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 await until("window.controller?.plan&&controller.settings.format==='webm'");
 assert.equal(await run('controller.settings.audioTrack'),'en');
 assert.deepEqual(await run("[...document.querySelector('#audio-track').options].map(o=>o.textContent)"),['English (US) ∙ Original','Tamil']);
 await run("controller.change({audioTrack:'ta'})");await until("controller.plan&&controller.settings.format==='mkv'");
 assert.equal(await run("document.querySelector('#audio-setting').value"),'keep');
 const browserActions="[...document.querySelectorAll('.browser-entry .file-summary-actions button')].map(button=>button.textContent)";
 assert.ok(await run(`(()=>{const card=document.querySelector('.browser-entry .file-container'),heading=card.querySelector('h2'),status=card.querySelector('.connection-pill');
  return heading.nextElementSibling===status&&getComputedStyle(heading).marginBottom==='0px'&&getComputedStyle(status).marginTop==='4px'&&card.textContent.includes('Browser companion setup');})()`));
 assert.deepEqual(await run(browserActions),['Browser companion setup']);
 await chooseAudio('mute');
 assert.equal(await run("document.querySelector('#audio-track')===null"),true);
 await chooseAudio('keep');
 assert.equal(await run("controller.settings.audioTrack"),'ta');
 await run("controller.change({format:'mp4'})");await until("controller.plan&&controller.settings.format==='mp4'");
 await run("controller.change({audioTrack:'en',videoSource:'combined'})");await until("controller.plan&&controller.settings.audioTrack==='en'");assert.equal(await run('controller.settings.format'),'mp4');
 await run("controller.change({mode:'audio'})");await until("controller.plan&&controller.settings.mode==='audio'");
 assert.equal(await run("document.querySelector('#audio-setting')===null"),true);
 const sizing=await run("(()=>{const a=document.querySelector('#download-format').getBoundingClientRect(),b=document.querySelector('#download-mode').getBoundingClientRect();return {a:a.width,b:b.width,parent:document.querySelector('#download-format').closest('.download-fields').getBoundingClientRect().width};})()");
 assert.ok(Math.abs(sizing.a-sizing.b)<1&&sizing.a<sizing.parent*.75,JSON.stringify(sizing));
 await run("controller.change({mode:'video'})");await until("controller.plan&&controller.settings.mode==='video'");assert.equal(await run('controller.settings.format'),'mp4');
 // Reinspection releases only the container override; both input paths retain native audio identity.
 await run("controller.inspectBrowser('fixture')");await until("controller.plan&&controller.settings.format==='webm'");
 await run("controller.setUrl('https://example.test/public');window.holdInspection=true");await wait();await run('controller.inspect()');
 await until("document.querySelector('.download-link-card .file-summary-footer [role=status]')?.textContent==='Fetching Media'");
 assert.ok(await run("!document.querySelector('.browser-entry .inspection-status, progress')"));
 assert.equal(await run("getComputedStyle(document.querySelector('.inspection-spinner')).animationName"),'inspection-spin');
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
 assert.equal(await run("getComputedStyle(document.querySelector('.inspection-spinner')).animationName"),'none');
 await cdp('Emulation.setEmulatedMedia',{features:[]},sessionId);
 const inspectionCancel="document.querySelector('.inspection-status button[aria-label=\"Cancel inspection\"]')";
 const rightAligned=`(()=>{const button=${inspectionCancel},row=button.closest('.inspection-status');return Math.abs(button.getBoundingClientRect().right-row.getBoundingClientRect().right)<1&&button.getBoundingClientRect().left>row.querySelector('p').getBoundingClientRect().right;})()`;
 assert.ok(await run(rightAligned));
 await run(`window.cancelledLink=controller.inspectionJob.id;${inspectionCancel}.click()`);
 await until("!document.querySelector('.inspection-status')");
 assert.ok(await run("nativeCalls.some(c=>c.cmd==='cancel_download'&&c.args.id===cancelledLink)&&!controller.inspection"));
 await run("controller.inspect()");await until("controller.inspectionJob?.id>cancelledLink");
 await run("window.holdInspection=false;releaseInspection()");await until("controller.plan&&controller.settings.format==='webm'");
 assert.equal(await run('controller.settings.audioTrack'),'en');
 assert.ok(await run("document.querySelector('#download-mode').closest('section[aria-label]').ariaLabel==='Media Link'"));
 assert.ok(await run("!!document.querySelector('section[aria-label=\"Media Link\"] img')"));
 await checkAudioControlOrder();
 await checkExpandedSettings();
 // A replacement browser candidate wins over a late native inspection and owns its eventual Save.
 await run("window.holdInspection=true;receive('older')");await until("controller.busy");
 await until("document.querySelector('.browser-entry .file-summary-footer [role=status]')?.textContent==='Fetching Media'");
 assert.ok(await run("!document.querySelector('.download-link-card .inspection-status, progress')"));
 await run("receive('newer')");await until("!document.querySelector('.inspection-status')");await run("releaseInspection()");
 await until("nativeCalls.some(c=>c.cmd==='inspect_browser_download'&&c.args.id==='newer')");
 await until("document.querySelector('.browser-entry .inspection-status [role=status]')?.textContent==='Fetching Media'");
 assert.deepEqual(await run(browserActions),['Browser companion setup']);
 assert.equal(await run("document.querySelector('#download-mode')===null"),true);
 assert.ok(await run("!document.querySelector('main').textContent.includes('Retrieved older')"));
 await run("window.holdInspection=false;releaseInspection()");await until("controller.plan&&controller.inspection.source.candidateId==='newer'");
 assert.equal(await run("document.querySelector('#download-mode').closest('section[aria-label]').ariaLabel"),'Browser Companion');
 assert.equal(await run("document.querySelector('section[aria-label=\"Browser Companion\"] h2').textContent"),'Retrieved newer');
 assert.deepEqual(await run(browserActions),['Download WEBM']);
 assert.ok(await run("!!document.querySelector('section[aria-label=\"Browser Companion\"] img')"));
 await checkAudioControlOrder();
 await checkExpandedSettings();
 assert.equal(await run("nativeCalls.some(c=>c.cmd==='prepare_download')"),false);
 await chooseAudio('mute');
 await chooseAudio('keep');
 await chooseAudio('mute');
 const submittedInspection=await run("controller.inspection.id");
 await run("document.querySelector('section[aria-label=\"Browser Companion\"] .file-summary-actions .button-primary').click()");
 await until("window.resolveSave&&controller.pending");
 await run("window.holdOutput=true;window.holdInspection=true;receive('after-save');resolveSave({folder:'C:\\\\Fixtures',name:'chosen'})");
 await until("nativeCalls.some(c=>c.cmd==='prepare_download')");
 const submission=await run("nativeCalls.find(c=>c.cmd==='prepare_download').args");
 assert.equal(submission.inspectionId,submittedInspection);
 assert.equal(submission.settings.format,'webm');
 assert.equal(submission.settings.keepAudio,false);
 assert.equal(submission.name,'chosen');
 await until("document.querySelector('.browser-entry .inspection-status')&&document.querySelector('.feature-progress-track')?.getAttribute('aria-valuenow')==='50'");
 assert.equal(await run("document.querySelector('.feature-progress-track').nextElementSibling.textContent"),'About 12 seconds remaining…');
 assert.ok(await run("!document.querySelector('.feature-active').textContent.includes('Receiving media')"));
 await run('updateTransfer({eta:1})');
 await until("document.querySelector('.feature-progress-track').nextElementSibling.textContent==='About 1 second remaining…'");
 await run("updateTransfer({stage:'finalizing',message:'Validating before publication…'})");
 await until("document.querySelector('.feature-progress-track').nextElementSibling.matches('.queue-actions')");
 assert.ok(await run("!document.querySelector('.feature-active').textContent.includes('Validating before publication')"));
 assert.ok(await run(rightAligned));
 assert.ok(await run(`(()=>{const active=document.querySelector('.feature-active .job-card'),source=document.querySelector('.download-link-card .file-container');
  const a=active.getBoundingClientRect(),b=source.getBoundingClientRect();return a.bottom<b.top&&Math.abs(a.left-b.left)<1&&Math.abs(a.right-b.right)<1;})()`));
 await run(`window.cancelledBrowser=controller.inspectionJob.id;${inspectionCancel}.click()`);
 await until("!document.querySelector('.inspection-status')&&document.querySelector('.active-operation-cancel')?.textContent==='Cancel'");
 assert.ok(await run("nativeCalls.filter(c=>c.cmd==='cancel_download').at(-1).args.id===cancelledBrowser&&cancelledBrowser!==10000"));
 await run("receive('after-cancel')");await until("controller.inspectionJob?.id>cancelledBrowser");
 await run("window.holdInspection=false;releaseInspection()");
 await until("controller.plan&&controller.inspection.source.candidateId==='after-cancel'");
 await run("finishDownload()");
 await until("document.querySelector('.feature-result h2')?.textContent==='Downloaded media'");
 assert.ok(await run("!document.querySelector('.browser-entry .button-primary').textContent.endsWith('again')"));
 assert.ok(await run("document.querySelector('.page-content').firstElementChild.matches('.feature-result')&&Boolean(document.querySelector('.page-header p'))"));
 await run("window.holdOutput=false;window.resolveSave=null;document.querySelector('.browser-entry .button-primary').click()");
 await until("window.resolveSave&&controller.pending");
 await run("resolveSave({folder:'C:\\\\Fixtures',name:'second'})");
 await until("document.querySelector('.browser-entry .button-primary')?.textContent==='Download WEBM again'");
 await chooseAudio('mute');
 assert.ok(await run("!document.querySelector('.browser-entry .button-primary').textContent.endsWith('again')"));
 await run("receive(null)");await wait();
 await run('controller.inspect()');await until("controller.plan&&controller.inspection.source.kind==='link'");
 assert.deepEqual(await run(browserActions),['Browser companion setup']);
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
 assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),2);
 // Modal top-layer geometry must not inherit the content's entrance transform.
 const dialog=await run("(()=>{const d=document.createElement('dialog');d.id='motion-probe';d.textContent='Isolated modal';document.querySelector('.page-content').append(d);d.showModal();const r=d.getBoundingClientRect();return {x:r.x,y:r.y};})()");await wait();
 const settledDialog=await run("(()=>{const d=document.querySelector('#motion-probe'),r=d.getBoundingClientRect();d.close();d.remove();return {x:r.x,y:r.y};})()");assert.deepEqual(dialog,settledDialog);
 assert.equal(await run("document.querySelector('.sidebar').getBoundingClientRect().x"),sidebar);
 await run("choosePage('Merge PDF')");await until("document.querySelector('h1').textContent==='Merge PDF'");
 await until("document.querySelector('.page-content').getAnimations().length===0");
 assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),0);
 assert.equal(await run("nativeCalls.filter(x=>x.cmd.startsWith('inspect_')).length"),inspections);
 assert.equal(await run('controller.settings.audioTrack'),'en');
 await run("phase('succeeded')");await until("!document.querySelector('.process-status')");
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
 await run("choosePage('Converter')");await until("document.querySelector('h1').textContent==='File Converter'");assert.equal(await run("document.querySelector('.page-content').getAnimations().length"),0);
 await run("document.querySelector('.outer summary').click()");assert.equal(await run("document.querySelector('.outer>.disclosure-panel').getAnimations().length"),0);
 // Development-only break-ui toggle, realistic extremes, narrow/zoom/RTL.
 // 640 CSS px at scale 2 represents a 1280 px viewport at 200% browser zoom.
 await run("choosePage('Downloader')");await until("document.querySelector('#download-format')");
 await run("controller.change({audioTrack:'ta'})");await until("controller.plan&&controller.settings.audioTrack==='ta'");
 assert.deepEqual(await run("[...document.querySelector('#exact-audio').options].map(o=>o.value)"),['auto','combined','a-ta']);
 assert.deepEqual(await run("[...document.querySelectorAll('.download-streams tbody tr')].map(r=>r.firstElementChild.textContent)"),['v-webm','combined','a-ta','a-en']);
 await run("document.querySelector('main').scrollTop=100;controller.change({audioTrack:'en'})");await until("controller.plan&&controller.settings.audioTrack==='en'");assert.equal(await run("document.querySelector('main').scrollTop"),100);
 for(const data of ['Empty','One','Demo data','Worst case']){await run(`chooseData(${JSON.stringify(data)})`);await until('controller.inspection!==null');await wait();}
 for(const [width,zoom,rtl,theme] of [[320,1,false,'light'],[320,1,false,'dark'],[1600,1,false,'light'],[640,2,false,'dark'],[640,1,true,'light']]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:zoom,mobile:false},sessionId);
  await run(`document.documentElement.style.fontSize=${JSON.stringify(zoom===2?'200%':'100%')};document.documentElement.dir=${JSON.stringify(rtl?'rtl':'ltr')};document.documentElement.dataset.theme='${theme}';document.documentElement.removeAttribute('data-glass')`);await wait();
  assert.ok((await run(headerGeometry)).aligned,theme);
  const overflow=await run("(()=>{const m=document.querySelector('main'),r=m.getBoundingClientRect();return {scroll:m.scrollWidth,client:m.clientWidth,items:[...m.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>r.right+1).slice(0,6).map(e=>({tag:e.tagName,id:e.id,cls:e.className,width:e.getBoundingClientRect().width,text:e.textContent.slice(0,70)}))};})()");
  if(overflow.scroll>overflow.client+1){const shot=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(root,'overflow.png'),Buffer.from(shot.data,'base64'));}
  assert.ok(overflow.scroll<=overflow.client+1,`Overflow at ${width}/${zoom}/${rtl}: ${JSON.stringify(overflow)}`);
 }
 const shot=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(root,'worst-case.png'),Buffer.from(shot.data,'base64'));
 const report={R1:true,R2:true,R3:true,R4:true,R5:true,R6:true,R7:true,R8:true,R9:true,limits:'Isolated frontend/native mocks; real compatibility covered by Rust tests. Native OS option menus, DWM and listening require manual checks.'};
 await writeFile(path.join(root,'results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{ws?.close();child.kill();await new Promise(r=>server.close(r));}
