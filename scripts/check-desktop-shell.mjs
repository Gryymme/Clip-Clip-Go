// Isolated headless presentation checks, following the existing layout tooling.
// No installed app, user browser profile, native dialogs, or desktop control.
import {build} from 'vite';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const root=path.resolve('.engine-cache/desktop-shell');
await mkdir(root,{recursive:true});
const assets=await readdir('dist/assets'),css=assets.find(x=>x.endsWith('.css'));
assert.ok(css,'Build the frontend first with npm --ignore-scripts run build');
const provenance=JSON.parse(await readFile('public/fonts/plus-jakarta-sans/provenance.json'));
for(const [file,hash] of Object.entries(provenance.sha256)) {
 const bytes=await readFile(`dist/fonts/plus-jakarta-sans/${file}`);
 assert.equal(bytes.subarray(0,4).toString(),'wOF2');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
}
assert.match(await readFile('dist/fonts/plus-jakarta-sans/OFL.txt','utf8'),/SIL OPEN FONT LICENSE/);
const restoredPreview=process.env.CLIPCLIPGO_THUMBNAIL_FIXTURE?JSON.parse(await readFile(process.env.CLIPCLIPGO_THUMBNAIL_FIXTURE,'utf8')):null;
const fixtureSource=`import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {savedThumbnails,thumbnailCache,browserThumbnailStorage,nativeThumbnailStorage} from '../../src/history/thumbnailCache';
import {history as fixtureHistory} from '../../src/history/store';
import Shell from '../../src/components/AppShell';
import {SetupDialog} from '../../src/companion/CompanionPanel';
import {HistoryRemoveDialog as RemoveDialog} from '../../src/history/RemoveDialog';
import {displayPath} from '../../src/pathDisplay';
const slash=String.fromCharCode(92);window.removalPaths=[slash+slash+'?'+slash+'C:'+slash+'Fixture'+slash+"District one and two aren't that similar_王秀英_".repeat(5)+'.mp4',slash+slash+'?'+slash+'UNC'+slash+'server'+slash+'share'+slash+'page002.png'];window.removalDisplayPaths=window.removalPaths.map(displayPath);
import {QueueView} from '../../src/queue/JobList';
window.nativeRestoredPreview=${JSON.stringify(restoredPreview)};
window.readNativeRestoredPreview=async()=>{const row=window.nativeRestoredPreview;return thumbnailCache({get:async()=>row,list:async()=>[],put:async()=>{},remove:async()=>{}}).get(row.key);};
const base={id:'1',type:'Converter',title:'Meeting notes → PDF',source:'C:/Projects/notes.md',destination:'C:/Projects/notes.pdf',status:'waiting',stage:'Waiting',percent:null};
const worst=['waiting','running','cancelling','completed','failed','cancelled'].map((status,i)=>({...base,id:String(i),status,title:i===0?'J':i===1?'王秀英 · Đặng Thị Ngọc Hân · 🦊 Fox':'2026 Annual review — FINAL (revised after board approval) v12 [approved by legal].pdf',source:i===0?'':'C:/Projects/RegionalPlanningCommitteePublicProceedingsArchive/2026/ApprovedDeliverables/IMG_20260914_183022_HDR_portrait_edited_edited.png',destination:'C:/Projects/RegionalPlanningCommitteePublicProceedingsArchive_FinalApprovedBoardReview2026_v12.pdf',stage:status==='failed'?'The queued source is missing or inaccessible. Inspect or select it again.':status,percent:status==='running'?null:0}));
const fixtures={'Demo data':[base],'Worst case':worst,'Empty':[],'One':[base],'1,000 jobs':Array.from({length:1000},(_,i)=>({...base,id:String(i)}))};
const historyProbe={...base,id:'thumb-one',historyThumbnailId:'thumb-one',historyOutput:'C:/Fixture/published.png',status:'completed',thumbnail:{category:'image',state:{status:'idle',path:''}}};
fixtures['History probe']=[historyProbe];
window.prepareThumbnailProbe=async()=>{
 sessionStorage.setItem('thumbnail-test-ids',JSON.stringify(['thumb-one','thumb-two']));await fixtureHistory.change({action:'load'});
 const png=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const p=c.getContext('2d');p.fillStyle='#4285f4';p.fillRect(0,0,w,h);p.fillStyle='#ff0000';p.fillRect(0,0,w/3,h/3);return {dataUrl:c.toDataURL('image/png'),width:w,height:h};};
 const portrait=png(24,72),landscape=png(96,24);
 fixtures['Thumbnail probe']=[portrait,landscape].map((image,i)=>({...base,id:'crop-'+i,status:'completed',thumbnail:{category:'image',state:{status:'ready',path:'',image}}}));
 fixtures['Thumbnail probe'].push({...base,id:'icon-placeholder'});
 sessionStorage.setItem('thumbnail-test-png',portrait.dataUrl);await savedThumbnails.put('thumb-one',portrait);await savedThumbnails.put('thumb-two',portrait);window.chooseData('Thumbnail probe');
};
window.pruneThumbnailProbe=async()=>{window.chooseData('Empty');sessionStorage.setItem('thumbnail-test-ids',JSON.stringify(['thumb-two']));await fixtureHistory.change({action:'remove',id:'thumb-one'});await savedThumbnails.drain();const reopened=thumbnailCache(nativeThumbnailStorage());return {one:await reopened.get('thumb-one'),two:await reopened.get('thumb-two')};};
function Fixture(){const params=new URLSearchParams(location.search);const [data,setData]=useState(params.get('data')||'Worst case');const [page,setPage]=useState('History');const [dialog,setDialog]=useState(false);const [remove,setRemove]=useState(false);window.openRemoval=()=>setRemove(true);window.chooseData=setData;window.choosePage=setPage;window.dialogCloseCount??=0;const worst=data==='Worst case';const controller={status:{phase:'connected',message:worst?'Connected through an extension handshake. 王秀英 · Đặng Thị Ngọc Hân · 🦊 Fox':'Connected',candidate:null,published:false,browserChoice:{recommended:null,browsers:[],explanation:''},extensionId:'abcdefghijklmnopabcdefghijklmnop',extensionFolder:{source:'development',path:worst?'C:/Projects/RegionalPlanningCommitteePublicProceedingsArchive/2026/ApprovedDeliverables/ClipClipGO-Desktop-Companion-Development-Workspace/browser-companion/extension':'C:/Projects/ClipClipGO/extension'}},error:null,pending:false,connect:async()=>{},action:async()=>true,setup:async()=>{},remove:async()=>{},dismiss:async()=>{}};return <>{remove&&<RemoveDialog onClosed={()=>setRemove(false)} record={{id:'fixture',task:'Converter',title:'Fixture',status:'completed',startedAt:1,finishedAt:2,summary:'PNG',source:'source.pdf',output:'C:/Fixture',failure:null,category:'image',publishedFiles:[{path:window.removalPaths[0],size:1,modified:1},{path:window.removalPaths[1],size:1,modified:1}]}}/>}<Shell activePage={page} onNavigate={setPage}><button id="open-setup-fixture" className="button button-secondary" onClick={()=>setDialog(true)}>Open setup dialog fixture</button><QueueView entries={fixtures[data]} cancel={()=>{}} move={()=>{}} remove={()=>{}} clear={()=>{}} open={()=>{}}/>{dialog&&<SetupDialog controller={controller} onClose={()=>{window.dialogCloseCount++;setDialog(false);}}/>}</Shell><div id="fixture-controls"><label>Data <select value={data} onChange={e=>{setData(e.target.value);params.set('data',e.target.value);history.replaceState(null,'','?'+params);}}>{Object.keys(fixtures).map(name=><option key={name}>{name}</option>)}</select></label></div></>}
createRoot(document.getElementById('root')).render(<Fixture/>);`;
// The ignored fixture is the only place synthetic data/toggles are introduced.
const fixtureEntry=path.join(root,'fixture.tsx');
// Relative imports are resolved from .engine-cache/desktop-shell.
await writeFile(fixtureEntry,fixtureSource);
await build({configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},esbuild:{jsx:'automatic'},build:{outDir:root,emptyOutDir:false,lib:{entry:fixtureEntry,formats:['es'],fileName:()=> 'fixture.js'},minify:false}});
await writeFile(path.join(root,'preview.html'),`<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><title>Desktop shell stress fixtures — frontend only</title><style>${(await readFile('dist/assets/'+css,'utf8')).replaceAll('/fonts/','../../public/fonts/')}#fixture-controls{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:99;padding:8px;background:#eee;color:#111;font:12px system-ui}</style></head><body><div id="root"></div><script type="module">${(await readFile(path.join(root,'fixture.js'),'utf8')).replaceAll('</script','<\\/script')}</script></body></html>`);
const bootstrap=`window.isTauri=true;window.nativeLog=[];window.testCandidate=null;const callbacks=new Map(),listeners=new Map();let callbackId=0;
window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback(fn){const id=++callbackId;callbacks.set(id,fn);return id;},unregisterCallback(id){callbacks.delete(id);},async invoke(cmd,args={}){nativeLog.push({cmd,args});
 if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return ++callbackId;}
 if(cmd==='plugin:event|unlisten')return;
 if(cmd==='plugin:window|close'){const callback=callbacks.get(listeners.get('queue-close-requested'));callback?.({event:'queue-close-requested',id:1,payload:null});return;}
 if(cmd.startsWith('plugin:window|'))return;
 if(cmd==='set_appearance')return args.glass && window.effectAvailable!==false;
 // Mock IPC persistence only. Native disk restore is exercised separately below.
 if(cmd==='history_thumbnail_cache'){const rows=JSON.parse(sessionStorage.getItem('native-thumbnail-cache')||'{}'),op=args.change;if(op.action==='get')return rows[op.key]??null;if(op.action==='list')return Object.values(rows).map(({key,bytes,at})=>({key,bytes,at}));if(op.action==='put')rows[op.row.key]=op.row;if(op.action==='remove')delete rows[op.key];sessionStorage.setItem('native-thumbnail-cache',JSON.stringify(rows));return null;}
 if(cmd==='history_delete'){if(window.recycleFails)throw Error('Mock locked output; record retained');return {enabled:true,records:[]};}
 if(cmd==='history_removal_paths')return window.removalPaths;
 if(cmd==='history_change'){const ids=JSON.parse(sessionStorage.getItem('thumbnail-test-ids')||'[]');const rows=JSON.parse(sessionStorage.getItem('native-thumbnail-cache')||'{}');for(const key of Object.keys(rows))if(!ids.includes(key))delete rows[key];sessionStorage.setItem('native-thumbnail-cache',JSON.stringify(rows));return {enabled:true,records:ids.map(id=>({id}))};}
 if(cmd==='companion_status')return {phase:'connected',message:'Connected',candidate:window.testCandidate,published:false,browserChoice:{recommended:null,browsers:[],explanation:''},extensionId:null};
 if(['queue_counts','confirm_queue_close','history_flush_done'].includes(cmd))return;
 throw Error('Unavailable in isolated fixture: '+cmd);
}};
window.firstHeading=null;new MutationObserver(()=>{window.firstHeading??=document.querySelector('h1')?.textContent;}).observe(document.documentElement,{subtree:true,childList:true});`;
const server=createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');let body,file;
  if(url.pathname==='/fixture.js')file=path.join(root,'fixture.js');
  else if(url.pathname==='/fixtures') {
   body=`<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/${css}"><style>#fixture-controls{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:99;background:#eee;color:#111;padding:4px 8px;border-radius:8px;font:12px system-ui}#fixture-controls select{display:inline;width:auto;font:inherit;min-height:24px;padding:2px}</style></head><body><div id="root"></div><script>${bootstrap}</script><script type="module" src="/fixture.js"></script></body></html>`;
  } else if(url.pathname==='/') {
   const saved=['system','light','dark','glass-light','glass-dark'].includes(url.searchParams.get('theme'))?url.searchParams.get('theme'):'dark';
   body=(await readFile('dist/index.html','utf8')).replace('<head>',`<head><script>localStorage.setItem('clipclipgo.page','Converter');${url.searchParams.has('restore')?'':`localStorage.setItem('clipclipgo.theme','${saved}');`}${bootstrap}</script>`);
  } else {
   file=path.resolve('dist','.'+decodeURIComponent(url.pathname));
   if(!file.startsWith(path.resolve('dist')+path.sep))throw Error('Invalid path');
  }
  if(file)body=await readFile(file);
  const ext=file?path.extname(file):'.html';res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.html':'text/html'})[ext]||'application/octet-stream');res.end(body);
 } catch {res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const profile=await mkdtemp(path.join(root,'profile-'));
const child=spawn(process.env.SHELL_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--disable-gpu','--disable-extensions','--no-proxy-server','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank',
],{windowsHide:true,stdio:'ignore'});
let ws;const results=[];
try {
 let port;
 for(let i=0;i<100;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.ok(port,'Isolated headless renderer did not start');
 const version=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();ws=new WebSocket(version.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
 function cdp(method,params={},sessionId){return new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(Error(method+' timed out'));},30000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params,sessionId}));});}
 async function evaluate(sessionId,expression){const result=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);assert.ok(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));return result.result.value;}
 async function open(url,width=1100,height=740){const {targetId}=await cdp('Target.createTarget',{url:'about:blank'}),{sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false},sessionId);await cdp('Page.navigate',{url:origin+url},sessionId);await evaluate(sessionId,`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(document.querySelector('h1')){clearInterval(t);resolve(true);}else if(++n>200){clearInterval(t);reject('App mount timeout');}},25);})`);return {targetId,sessionId};}
 // Actual IndexedDB in the isolated app origin: no real History/storage is read.
 {const {targetId,sessionId}=await open('/fixtures');
 await evaluate(sessionId,`(async()=>{await window.prepareThumbnailProbe();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));})()`);
 const crop=await evaluate(sessionId,`(()=>{const cards=[...document.querySelectorAll('.queue-card')];return {images:cards.slice(0,2).map(card=>{const n=card.querySelector('img'),f=n.parentElement,s=getComputedStyle(n),b=n.getBoundingClientRect(),r=f.getBoundingClientRect();return {cover:s.objectFit,center:s.objectPosition,fill:Math.abs(b.width-r.width)<.1&&Math.abs(b.height-r.height)<.1,rounded:s.borderRadius===getComputedStyle(f).borderRadius&&getComputedStyle(f).overflow==='hidden'};}),icon:cards[2].querySelector('.file-preview .icon').getBoundingClientRect().width};})()`);
 for(const image of crop.images){assert.equal(image.cover,'cover');assert.equal(image.center,'50% 50%');assert.equal(image.fill,true);assert.equal(image.rounded,true);}assert.equal(crop.icon,32);
 await evaluate(sessionId,`window.chooseData('Empty')`);
 await evaluate(sessionId,`window.chooseData('History probe')`);
 const restoredExpression=`new Promise((resolve,reject)=>{let i=0;const t=setInterval(()=>{const image=document.querySelector('.queue-card img');if(image&&image.complete&&image.naturalWidth){clearInterval(t);resolve(image.src===sessionStorage.getItem('thumbnail-test-png'));}else if(++i>150){clearInterval(t);reject('Persisted thumbnail did not render');}},25);})`;
 assert.equal(await evaluate(sessionId,restoredExpression),true,'History must show the same Queue pixels after clearing Queue');
 await cdp('Page.navigate',{url:origin+'/fixtures?data=History%20probe'},sessionId);
 assert.equal(await evaluate(sessionId,restoredExpression),true,'History pixels survive storage/module reinitialization');
 const pruned=await evaluate(sessionId,`window.pruneThumbnailProbe()`);assert.equal(pruned.one,null);assert.ok(pruned.two?.dataUrl);
 await cdp('Target.closeTarget',{targetId});}
 const fontProbe=await open('/fixtures');
 const fonts=await evaluate(fontProbe.sessionId,`(async()=>{const results=[];for(const family of ['Montserrat','Plus Jakarta Sans'])for(const weight of (family==='Montserrat'?[300,400,600]:[400,600,700])){const faces=await document.fonts.load(weight+' 16px "'+family+'"');results.push({family,weight,loaded:faces.length>0&&faces.every(f=>f.status==='loaded')});}return results;})()`);
 assert.ok(fonts.every(f=>f.loaded),JSON.stringify(fonts));
 assert.deepEqual(await readFile('dist/fonts/montserrat/Montserrat-Variable.ttf'),await readFile('public/fonts/montserrat/Montserrat-Variable.ttf'));
 assert.match(await readFile('dist/fonts/montserrat/OFL.txt','utf8'),/SIL OPEN FONT LICENSE/);
 const restored=await evaluate(fontProbe.sessionId,`(()=>{document.documentElement.style.setProperty('--font-sans','"Plus Jakarta Sans", system-ui, sans-serif');return [...document.querySelectorAll('.app-shell button,.app-shell h1,.app-shell h2')].every(el=>getComputedStyle(el).fontFamily.includes('Plus Jakarta Sans'));})()`);
 assert.equal(restored,true,'One shared token must restore Jakarta on headings and controls');
 const buttonMotion=await evaluate(fontProbe.sessionId,`(()=>{const buttons=[...document.querySelectorAll('.window-button,.button')];return {durations:buttons.map(b=>getComputedStyle(b).transitionDuration),hover:matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)').matches,box:(()=>{const r=document.querySelector('.window-minimize').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()};})()`);
 assert.ok(buttonMotion.durations.every(d=>d.split(',').every(v=>Math.abs(parseFloat(v)-.1)<.001)),'Desktop actions and window icons share 100ms transitions');
 if(buttonMotion.hover){
  const {x,y}=buttonMotion.box;
  await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},fontProbe.sessionId);
  assert.ok(await evaluate(fontProbe.sessionId,`(async()=>{await new Promise(r=>setTimeout(r,130));return Math.abs(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.window-minimize')).transform).m42+1)<.05;})()`),'Hover lifts one pixel');
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x,y},fontProbe.sessionId);
  assert.ok(await evaluate(fontProbe.sessionId,`(async()=>{await new Promise(r=>setTimeout(r,130));return Math.abs(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.window-minimize')).transform).m11-.97)<.01;})()`),'Press scales to .97');
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x,y},fontProbe.sessionId);
 }
 await cdp('Target.closeTarget',{targetId:fontProbe.targetId});
 if(restoredPreview){
  const {targetId,sessionId}=await open('/fixtures',640,480);
  const loaded=await evaluate(sessionId,`(async()=>{const preview=await window.readNativeRestoredPreview();if(!preview)throw Error('Restored native row rejected');const image=new Image();image.src=preview.dataUrl;await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};})()`);
  assert.deepEqual(loaded,{width:restoredPreview.image.width,height:restoredPreview.image.height});await cdp('Target.closeTarget',{targetId});
 }
 const settle=`await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));`;
 for(const [width,height,text] of [[640,480,100],[1100,740,100],[640,480,200],[1100,740,200],[320,480,100],[2560,1440,100]]) {
  const {targetId,sessionId}=await open('/fixtures',width,height);
  for(const theme of ['light','dark','glass-light','glass-dark']) {
   const measured=await evaluate(sessionId,`(async()=>{document.documentElement.dataset.theme='${theme.endsWith('light')?'light':'dark'}';document.documentElement.toggleAttribute('data-glass',${theme.startsWith('glass')});document.documentElement.style.fontSize='${text}%';${settle}
    const rect=s=>document.querySelector(s).getBoundingClientRect();const sidebar=rect('.sidebar'),main=rect('main'),header=rect('.window-header'),footer=rect('.sidebar-footer'),settings=rect('.navigation-settings');
    const buttons=[...document.querySelectorAll('.navigation-button')];const before=sidebar.top;document.querySelector('main').scrollTop=500;${settle}
    const desktopFont=getComputedStyle(document.documentElement).getPropertyValue('--font-sans').split(',')[0].trim().replaceAll('\"','');const fields=[...document.querySelector('.app-shell').querySelectorAll('button,input,select,p,h1,h2,h3,summary')];
    const shell=rect('.app-shell'),brand=rect('.brand-name'),mark=rect('.brand-mark'),firstIcon=rect('.navigation-button .icon'),history=rect('.navigation-button');
    const inkLeft=firstIcon.left+firstIcon.width*3/24;const itemStyles=[...document.querySelectorAll('.navigation-group-start,.navigation-settings')].map(el=>getComputedStyle(el));
    const outerStyle=getComputedStyle(document.querySelector('.app-shell'));
    const oneOuterClip=outerStyle.borderRadius==='0px'&&outerStyle.clipPath==='none'&&outerStyle.maskImage==='none'&&outerStyle.boxShadow==='none'&&parseFloat(outerStyle.borderTopWidth)===0;
    const sharedBrandEdge=Math.abs(brand.left-mark.left)<1&&inkLeft-brand.left>=3&&inkLeft-brand.left<=5;
    const sidebarInsets={top:sidebar.top-shell.top,left:sidebar.left-shell.left,bottom:shell.bottom-sidebar.bottom};
    const equalSidebarInsets=Math.max(...Object.values(sidebarInsets))-Math.min(...Object.values(sidebarInsets))<.1;
    const scrollportAtEdge=Math.abs(main.right-innerWidth)<1&&Math.abs(main.bottom-innerHeight)<1&&main.top>=header.bottom;
    const thumb=getComputedStyle(document.querySelector('main'),'::-webkit-scrollbar-thumb'),track=getComputedStyle(document.querySelector('main'),'::-webkit-scrollbar-track'),arrows=getComputedStyle(document.querySelector('main'),'::-webkit-scrollbar-button');
    const rgba=s=>{const values=s.match(/[\\d.]+/g).map(Number);return [...values.slice(0,3),values[3]??1];};
    const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const bg=rgba(outerStyle.backgroundColor),fg=luminance(rgba(thumb.backgroundColor));
    const interactionColors=['--scrollbar-thumb-hover','--scrollbar-thumb-active'].map(name=>{const raw=getComputedStyle(document.documentElement).getPropertyValue(name).trim(),hex=raw.length===4?'#'+[...raw.slice(1)].map(c=>c+c).join(''):raw;return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));});
    const interactionContrast=Math.min(...interactionColors.flatMap(color=>[0,255].map(under=>{const a=luminance(color),b=luminance(bg.slice(0,3).map(v=>v*bg[3]+under*(1-bg[3])));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05); })));
    const thumbContrast=Math.min(...[0,255].map(under=>{const value=luminance(bg.slice(0,3).map(v=>v*bg[3]+under*(1-bg[3])));return (Math.max(fg,value)+.05)/(Math.min(fg,value)+.05);}));
    const weight=el=>getComputedStyle(el).fontWeight;const fontRoles=weight(document.querySelector('h1'))==='600'&&weight(document.querySelector('.brand-name'))==='600'&&buttons.every(b=>weight(b)==='400')&&[...document.querySelectorAll('.field-help')].every(p=>weight(p)==='300');
    const description=luminance(rgba(getComputedStyle(document.querySelector('.field-help')).color));const descriptionContrast=Math.min(...[0,255].map(under=>{const b=luminance(bg.slice(0,3).map(v=>v*bg[3]+under*(1-bg[3])));return (Math.max(description,b)+.05)/(Math.min(description,b)+.05);}));
    return {descriptionContrast,interactionContrast,fontRoles,sidebarInsets,equalSidebarInsets,scrollportAtEdge,minimalScrollbars:rgba(track.backgroundColor)[3]===0&&arrows.display==='none'&&parseFloat(getComputedStyle(document.querySelector('main'),'::-webkit-scrollbar').width)>=10,thumbContrast,oneOuterClip,order:buttons.map(b=>b.textContent),overflow:document.documentElement.scrollWidth>innerWidth||document.querySelector('main').scrollWidth>document.querySelector('main').clientWidth+1,fixedSidebar:before===rect('.sidebar').top,headerClear:header.bottom<=main.top&&header.left>=sidebar.right,sidebarAtInset:Math.abs(sidebar.top-shell.top-parseFloat(getComputedStyle(document.querySelector('.app-shell')).paddingTop))<1,brandingAligned:sharedBrandEdge,brandingStacked:mark.bottom<brand.top&&history.top-brand.bottom>=20,groupSeparated:buttons[2].getBoundingClientRect().top-buttons[1].getBoundingClientRect().bottom>=24,spacingOnly:itemStyles.every(s=>parseFloat(s.borderTopWidth)===0&&parseFloat(s.borderBottomWidth)===0),settingsAnchored:settings.bottom<=footer.top+1&&settings.top>=sidebar.top,mainScrollable:document.querySelector('main').scrollHeight>document.querySelector('main').clientHeight,fontLoaded:[...document.fonts].filter(f=>f.family===desktopFont&&f.status==='loaded').length,families:fields.every(el=>getComputedStyle(el).fontFamily.replaceAll('\"','').startsWith(desktopFont)),iconsSquare:[...document.querySelectorAll('.navigation-button svg')].every(el=>Math.abs(el.getBoundingClientRect().width-el.getBoundingClientRect().height)<.1),navScrollable:document.querySelector('.navigation-scroll').scrollHeight>document.querySelector('.navigation-scroll').clientHeight};})()`);
   assert.deepEqual(measured.order,['History','Queue','Downloader','Converter','Images to PDF','Merge PDF','Settings']);
   for(const key of ['fontRoles','equalSidebarInsets','scrollportAtEdge','minimalScrollbars','oneOuterClip','fixedSidebar','headerClear','sidebarAtInset','brandingAligned','brandingStacked','groupSeparated','spacingOnly','settingsAnchored','families','iconsSquare'])assert.equal(measured[key],true,`${width}×${height} ${text}% ${theme}: ${key}`);
   assert.equal(measured.overflow,false,JSON.stringify({width,height,text,theme,...measured}));assert.ok(measured.fontLoaded>=1);assert.ok(measured.interactionContrast>=3);assert.ok(measured.descriptionContrast>=4.5,JSON.stringify({theme,descriptionContrast:measured.descriptionContrast}));assert.ok(measured.thumbContrast>=1.2&&measured.thumbContrast<3,JSON.stringify({theme,contrast:measured.thumbContrast}));
   if(width===640&&text===200)assert.equal(measured.navScrollable,true);
   results.push({kind:'shell',width,height,text,theme,...measured});
  }
  // Retarget rapidly across both groups and bottom Settings; then resize/scroll.
  const alignment=await evaluate(sessionId,`(async()=>{for(const page of ['Queue','Downloader','Merge PDF','Settings']){window.choosePage(page);${settle}}await new Promise(r=>setTimeout(r,220));const a=document.querySelector('[aria-current=page]').getBoundingClientRect(),b=document.querySelector('.navigation-highlight').getBoundingClientRect();return Math.abs(a.top-b.top)<1&&Math.abs(a.left-b.left)<1&&Math.abs(a.width-b.width)<1;})()`);
  assert.equal(alignment,true,'Settings highlight must align after rapid navigation');
  if(width===1100&&text===100) {
   const screenshot=await cdp('Page.captureScreenshot',{format:'png'},sessionId);
   await writeFile(path.join(root,'shell-preview.png'),Buffer.from(screenshot.data,'base64'));
  }
  await cdp('Emulation.setDeviceMetricsOverride',{width:width===1100?640:1100,height,deviceScaleFactor:1,mobile:false},sessionId);
  assert.equal(await evaluate(sessionId,`(async()=>{${settle}const a=document.querySelector('[aria-current=page]').getBoundingClientRect(),b=document.querySelector('.navigation-highlight').getBoundingClientRect();return Math.abs(a.top-b.top)<1&&Math.abs(a.left-b.left)<1&&Math.abs(a.width-b.width)<1;})()`),true,'Highlight must track resizing');
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
  assert.equal(await evaluate(sessionId,`(async()=>{window.choosePage('History');${settle}return document.querySelector('.navigation-highlight').getAnimations().length;})()`),0,'Reduced motion must not slide the highlight');
  for(const data of ['Demo data','Empty','One','1,000 jobs']) {
   const count=await evaluate(sessionId,`(async()=>{window.chooseData('${data}');${settle}return document.querySelectorAll('.queue-card').length;})()`);
   assert.equal(count,data==='Empty'?0:data==='1,000 jobs'?40:1);
  }
  await cdp('Target.closeTarget',{targetId});
 }
 // Removal modal uses mocked IPC only; no filesystem deletion occurs.
 for(const theme of ['light','dark','glass-light','glass-dark'])for(const text of [100,200]){const {targetId,sessionId}=await open('/fixtures',640,480);
 await evaluate(sessionId,`document.documentElement.dataset.theme='${theme.endsWith('light')?'light':'dark'}';document.documentElement.toggleAttribute('data-glass',${theme.startsWith('glass')});document.documentElement.style.fontSize='${text}%'`);
 for(const action of ['Close','Escape','Remove from list','Delete file']){
  await evaluate(sessionId,`(async()=>{window.nativeLog.length=0;document.querySelector('#open-setup-fixture').focus();window.openRemoval();${settle}const n=document.querySelector('dialog');n.getAnimations({subtree:true}).forEach(a=>a.finish());})()`);
  const layout=await evaluate(sessionId,`(()=>{const n=document.querySelector('dialog'),body=n.querySelector('.companion-dialog-content'),header=n.querySelector('header'),footer=n.querySelector('footer'),buttons=[...footer.querySelectorAll('button')],rect=footer.getBoundingClientRect();const before=header.getBoundingClientRect().top;body.scrollTop=body.scrollHeight;return {title:header.querySelector('h2').textContent,labels:buttons.map(b=>b.getAttribute('aria-label')??b.textContent),paragraphs:body.querySelectorAll('p').length,names:[...body.querySelectorAll('li')].map(n=>n.textContent),expected:window.removalDisplayPaths,selectable:[...body.querySelectorAll('li')].every(n=>getComputedStyle(n).userSelect==='text'&&getComputedStyle(n).overflowWrap==='anywhere'),focusSafe:document.activeElement!==buttons[1]&&n.contains(document.activeElement),headerFixed:header.getBoundingClientRect().top===before,rightAligned:Math.abs(buttons[1].getBoundingClientRect().right-(rect.right-parseFloat(getComputedStyle(footer).paddingRight)))<1,contained:body.scrollWidth<=body.clientWidth+1&&footer.getBoundingClientRect().bottom<=n.getBoundingClientRect().bottom};})()`);
  assert.equal(layout.title,'Delete File');assert.deepEqual(layout.labels,['Remove from list','Delete file']);assert.equal(layout.paragraphs,0);assert.equal(layout.names.length,2);assert.deepEqual(layout.names,layout.expected);assert.equal(layout.selectable,true);assert.ok(layout.names[0].startsWith('C:'+String.fromCharCode(92)));assert.ok(layout.names[1].startsWith(String.fromCharCode(92).repeat(2)+'server'));assert.ok(layout.names.every(n=>!n.startsWith(String.fromCharCode(92).repeat(2)+'?')));for(const key of ['focusSafe','headerFixed','rightAligned','contained'])assert.equal(layout[key],true,JSON.stringify({theme,text,...layout}));
  const result=await evaluate(sessionId,`(async()=>{const n=document.querySelector('dialog');const b='${action}'==='Close'?n.querySelector('[aria-label=\"Close Delete File\"]'):[...n.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')??b.textContent)==='${action}');if('${action}'==='Escape'){n.dispatchEvent(new Event('cancel',{cancelable:true}));}else{b.click();b.click();}await new Promise(r=>setTimeout(r,240));return {calls:nativeLog.filter(x=>x.cmd==='history_delete'||x.cmd==='history_change'),closed:!document.querySelector('dialog'),focusRestored:document.activeElement===document.querySelector('#open-setup-fixture'),overflow:document.documentElement.scrollWidth>innerWidth};})()`);
  assert.equal(result.focusRestored,true);assert.equal(result.closed,true,action);assert.equal(result.overflow,false);
  assert.equal(result.calls.filter(c=>c.cmd==='history_delete').length,action.startsWith('Delete')?1:0);
  if(['Close','Escape'].includes(action))assert.equal(result.calls.length,0);
 }
 await evaluate(sessionId,`(async()=>{window.recycleFails=true;window.openRemoval();${settle}document.querySelector('dialog').getAnimations({subtree:true}).forEach(a=>a.finish());[...document.querySelectorAll('dialog button')].find(b=>b.textContent.startsWith('Delete')).click();await new Promise(r=>setTimeout(r,50));})()`);
 assert.equal(await evaluate(sessionId,`Boolean(document.querySelector('dialog[open] [role=alert]'))`),true);
 await cdp('Target.closeTarget',{targetId});}
 // Actual modal DOM: fixed header + internal scroll, opaque/translucent surfaces,
 // focus containment/restoration and sampled closing frames. No native APIs run.
 for(const [width,height,text] of [[640,480,100],[1100,740,100],[640,480,200]])for(const theme of ['light','dark','glass-light','glass-dark'])for(const reduced of [false,true]) {
  const {targetId,sessionId}=await open('/fixtures',width,height);
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]},sessionId);
  const modal=await evaluate(sessionId,`(async()=>{
    const root=document.documentElement;root.dataset.theme='${theme.endsWith('light')?'light':'dark'}';root.toggleAttribute('data-glass',${theme.startsWith('glass')});root.style.fontSize='${text}%';
    const opener=document.querySelector('#open-setup-fixture');opener.focus();opener.click();${settle}
    const node=document.querySelector('.companion-dialog');const opening=node.getAnimations({subtree:true});await Promise.all(opening.map(a=>{a.finish();return a.finished;}));
    const content=node.querySelector('.companion-dialog-content'),header=node.querySelector('.setup-dialog-heading'),main=document.querySelector('main');
    const headerTop=header.getBoundingClientRect().top,headerHeight=header.offsetHeight;content.scrollTop=content.scrollHeight;${settle}
    const geometry={width:node.offsetWidth,height:node.offsetHeight,contentWidth:content.clientWidth,headerTop:header.offsetTop,headerHeight,scrollTop:content.scrollTop,mainScroll:main.scrollTop};
    opener.focus();let focusReturns=0;opener.addEventListener('focus',()=>focusReturns++);
    const style=getComputedStyle(node),backdrop=getComputedStyle(node,'::backdrop');
    const desktopFont=getComputedStyle(root).getPropertyValue('--font-sans').split(',')[0].trim().replaceAll('\"','');
    const measured={fontInherited:[node,...node.querySelectorAll('button,input,select,textarea,p,h2,h3')].every(el=>getComputedStyle(el).fontFamily.replaceAll('\"','').startsWith(desktopFont)),scrollbarContained:content.getBoundingClientRect().right<node.getBoundingClientRect().right&&content.getBoundingClientRect().bottom<node.getBoundingClientRect().bottom,modal:node.matches(':modal'),focusContained:node.contains(document.activeElement),headerFixed:Math.abs(header.getBoundingClientRect().top-headerTop)<.1,innerScrollable:content.scrollHeight>content.clientHeight,onlyInnerScroll:node.scrollHeight<=node.clientHeight+1,surface:style.backgroundColor,headerSurface:getComputedStyle(header).backgroundColor,blur:backdrop.backdropFilter,modalBlur:style.backdropFilter,openingAnimations:opening.length,centerOrigin:style.transformOrigin,cssAnimation:style.animationName};
    const close=node.querySelector('[aria-label="Close browser companion setup"]');close.click();const exits=node.getAnimations({subtree:true});exits.forEach(a=>a.pause());
    close.click();node.dispatchEvent(new Event('cancel',{cancelable:true}));measured.singleExit=exits.length===node.getAnimations({subtree:true}).length&&exits.every((a,i)=>a===node.getAnimations({subtree:true})[i]);
    measured.exitEffects=exits.map(a=>({target:a.effect.target.tagName,pseudo:a.effect.pseudoElement,timing:a.effect.getTiming(),frames:a.effect.getKeyframes()}));measured.samples=[];
    if(exits.length){const duration=Number(exits[0].effect.getTiming().duration);for(const time of [0,duration/2,duration-1]){exits.forEach(a=>a.currentTime=time);const rect=node.getBoundingClientRect(),s=getComputedStyle(node);measured.samples.push({centerX:rect.x+rect.width/2,centerY:rect.y+rect.height/2,width:node.offsetWidth,height:node.offsetHeight,contentWidth:content.clientWidth,headerTop:header.offsetTop,headerHeight:header.offsetHeight,scrollTop:content.scrollTop,opacity:Number(s.opacity),translateY:new DOMMatrixReadOnly(s.transform).m42});}await Promise.all(exits.map(a=>{a.finish();return a.finished;}));}
    ${settle}measured.closed=!document.querySelector('.companion-dialog');measured.closeCount=window.dialogCloseCount;measured.focusReturns=focusReturns;measured.focusRestored=document.activeElement===opener;measured.mainStable=main.scrollTop===geometry.mainScroll;measured.geometry=geometry;
    // Close during the entrance and repeat Close/Escape: no jump to opacity=1.
    opener.click();await new Promise(r=>requestAnimationFrame(r));const early=document.querySelector('.companion-dialog');measured.earlyAnimations=early.getAnimations({subtree:true}).length;early.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=30;});const earlyOpacity=Number(getComputedStyle(early).opacity);early.querySelector('button').click();const earlyExits=early.getAnimations({subtree:true});earlyExits.forEach(a=>{a.pause();a.currentTime=0;});measured.earlyJump=Math.abs(Number(getComputedStyle(early).opacity)-earlyOpacity);early.dispatchEvent(new Event('cancel',{cancelable:true}));if(earlyExits.length)await Promise.all(earlyExits.map(a=>{a.finish();return a.finished;}));${settle}measured.repeatedCloseCount=window.dialogCloseCount;
    return measured;
  })()`);
  const context=`${width}×${height} ${text}% ${theme} reduced=${reduced}`;
  for(const key of ['fontInherited','scrollbarContained','modal','focusContained','headerFixed','innerScrollable','onlyInnerScroll','singleExit','closed','focusRestored','mainStable'])assert.equal(modal[key],true,`${context}: ${key} ${JSON.stringify(modal)}`);
  assert.equal(modal.closeCount,1,context);assert.equal(modal.repeatedCloseCount,2,context);assert.equal(modal.focusReturns,1,context);assert.ok(modal.earlyJump<.03,context);
  assert.equal(modal.cssAnimation,'none');assert.equal(modal.modalBlur,'none');assert.equal(modal.earlyAnimations,reduced?0:2,context);
  for(const effect of modal.exitEffects)assert.ok(effect.timing.duration>=100&&effect.timing.duration<=250,`${context}: CSS seconds must be converted to WAAPI milliseconds`);
  const alpha=color=>color.startsWith('rgba')?Number(color.match(/,\s*([\d.]+)\)$/)[1]):1;
  assert.equal(alpha(modal.headerSurface),0,`${context}: header must share the modal surface`);
  if(theme.startsWith('glass')){assert.ok(alpha(modal.surface)>0&&alpha(modal.surface)<1);assert.match(modal.blur,/blur/);}else{assert.equal(alpha(modal.surface),1);assert.equal(modal.blur,'none');}
  for(let i=0;i<modal.samples.length;i++) {
   const sample=modal.samples[i];
   for(const key of ['width','height','contentWidth','headerTop','headerHeight','scrollTop'])assert.equal(sample[key],modal.geometry[key],`${context}: stable ${key}`);
   assert.ok(Math.abs(sample.centerX-modal.samples[0].centerX)<.1&&Math.abs(sample.centerY-modal.samples[0].centerY)<.1,`${context}: center origin`);
   assert.equal(sample.translateY,0,`${context}: no slide`);if(i)assert.ok(sample.opacity<=modal.samples[i-1].opacity,`${context}: monotonic fade ${JSON.stringify({samples:modal.samples,effects:modal.exitEffects})}`);
  }
  results.push({kind:'dialog',width,height,text,theme,reduced,...modal});await cdp('Target.closeTarget',{targetId});
 }
 // Settings labels are presentation only: exercise the real production control,
 // storage, native mapping, System media changes, and restoration on reload.
 {
  const {targetId,sessionId}=await open('/?theme=system');
  await evaluate(sessionId,`(async()=>{document.querySelector('.navigation-settings button').click();${settle}})()`);
  const expected={system:'System Default',light:'Light (Opaque)',dark:'Dark (Opaque)','glass-light':'Light','glass-dark':'Dark'};
  const labels=await evaluate(sessionId,`Object.fromEntries([...document.querySelector('#theme').options].map(option=>[option.value,option.textContent]))`);
  assert.deepEqual(labels,expected);
  const optionOrder=await evaluate(sessionId,`[...document.querySelector('#theme').options].map(option=>option.value)`);
  assert.deepEqual(optionOrder,['system','glass-light','glass-dark','light','dark']);
  const mapping=[];
  for(const value of ['light','dark','glass-light','glass-dark','system']) {
   const state=await evaluate(sessionId,`(async()=>{const control=document.querySelector('#theme');control.value='${value}';control.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,200));const help=getComputedStyle(document.querySelector('#theme-help')),status=document.querySelector('.settings-categories>section>.field-help[role=status]');return {stored:localStorage.getItem('clipclipgo.theme'),native:nativeLog.filter(x=>x.cmd==='set_appearance').at(-1).args,systemDark:matchMedia('(prefers-color-scheme:dark)').matches,helperMatches:!status||['fontSize','lineHeight','color'].every(key=>getComputedStyle(status)[key]===help[key])};})()`);
   assert.equal(state.stored,value);assert.deepEqual(state.native,{dark:value==='system'?state.systemDark:value.endsWith('dark'),glass:(value==='system'||value.startsWith('glass-'))});assert.equal(state.helperMatches,true);mapping.push({value,...state});
  }
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]},sessionId);
  assert.deepEqual(await evaluate(sessionId,`(async()=>{await new Promise(r=>setTimeout(r,200));return nativeLog.filter(x=>x.cmd==='set_appearance').at(-1).args;})()`),{dark:true,glass:true});
  await cdp('Page.navigate',{url:origin+'/?restore=1'},sessionId);
  const restored=await evaluate(sessionId,`new Promise(resolve=>{const timer=setInterval(()=>{if(document.querySelector('h1')){clearInterval(timer);resolve({stored:localStorage.getItem('clipclipgo.theme'),theme:document.documentElement.dataset.theme,glass:document.documentElement.hasAttribute('data-glass')});}},25);})`);
  assert.deepEqual(restored,{stored:'system',theme:'dark',glass:true});results.push({kind:'appearance',labels,mapping,restored});await cdp('Target.closeTarget',{targetId});
 }
 // Native keyboard scrolling and forced-color fallback in the isolated renderer.
 {
  const {targetId,sessionId}=await open('/fixtures',640,480);
  const sidebarTopBefore=await evaluate(sessionId,`document.querySelector('.sidebar').getBoundingClientRect().top`);
  await evaluate(sessionId,`document.querySelector('main').focus();document.querySelector('main').scrollTop=0`);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34},sessionId);
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34},sessionId);
  const keyboard=await evaluate(sessionId,`(async()=>{await new Promise(r=>setTimeout(r,250));return {scrolled:document.querySelector('main').scrollTop>0,sidebarTop:document.querySelector('.sidebar').getBoundingClientRect().top};})()`);
  assert.equal(keyboard.scrolled,true);assert.equal(keyboard.sidebarTop,sidebarTopBefore);
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]},sessionId);
  const contrast=await evaluate(sessionId,`(async()=>{${settle}const style=getComputedStyle(document.querySelector('main'));return {forced:matchMedia('(forced-colors:active)').matches,color:style.scrollbarColor,width:style.scrollbarWidth};})()`);
  assert.deepEqual(contrast,{forced:true,color:'auto',width:'auto'});results.push({kind:'scrolling',keyboard,contrast});await cdp('Target.closeTarget',{targetId});
 }
 // Actual production entry, with native IPC replaced only in this test server.
 for(const saved of ['dark','glass-light']) {
  const {targetId,sessionId}=await open('/?theme='+saved);
  const initial=await evaluate(sessionId,`(async()=>{${settle}return {first:firstHeading,current:document.querySelector('h1').textContent,theme:document.documentElement.dataset.theme,glass:document.documentElement.hasAttribute('data-glass')};})()`);
  assert.equal(initial.first,'History');assert.equal(initial.current,'History');assert.equal(initial.theme,saved==='dark'?'dark':'light');assert.equal(initial.glass,saved==='glass-light');
  const controls=await evaluate(sessionId,`(async()=>{document.querySelector('[aria-label="Minimize window"]').click();document.querySelector('[aria-label="Close window"]').click();await new Promise(r=>setTimeout(r,50));return nativeLog.map(x=>x.cmd);})()`);
  assert.ok(controls.includes('plugin:window|minimize'));assert.ok(controls.includes('plugin:window|close'));assert.ok(controls.includes('confirm_queue_close'));
  const dragging=await evaluate(sessionId,`(async()=>{nativeLog.length=0;document.querySelector('.window-close svg').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:1}));document.querySelector('.window-drag-region').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:1}));document.querySelector('.window-drag-region').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,detail:2}));await new Promise(r=>setTimeout(r,20));return nativeLog.map(x=>x.cmd);})()`);
  assert.deepEqual(dragging,['plugin:window|start_dragging'],'Controls and double-click must not initiate native dragging');
  const icons=await evaluate(sessionId,`(()=>{const history=document.querySelector('.navigation-button svg path'),gear=document.querySelector('.navigation-settings svg');return {hands:history.getAttribute('d').split('Z')[1],gear:gear.querySelector('path').getAttribute('d'),circle:[...gear.querySelectorAll('circle')].map(c=>[c.getAttribute('cx'),c.getAttribute('cy'),c.getAttribute('r')])};})()`);
  const extensionHtml=await readFile('browser-companion/extension/popup.html','utf8');
  const extensionGear=extensionHtml.match(/id="settings-open"[\s\S]*?<path d="([^"]+)"/)[1];
  assert.equal(icons.gear,extensionGear);assert.deepEqual(icons.circle,[['11','12','3']]);assert.equal(icons.hands,'M12 7v5l3 2');
  const handoff=await evaluate(sessionId,`(async()=>{window.testCandidate={id:'shell-test-media',pageUrl:'https://example.test/watch',frameUrl:'https://example.test/watch',mediaUrl:'https://example.test/video.mp4',mediaType:'direct',title:'Received browser media',width:null,height:null,frameId:0,documentId:'test',navigationId:'test',observedAt:Date.now(),expiresAt:Date.now()+60000,context:{referer:null}};await new Promise(r=>setTimeout(r,2300));return document.querySelector('h1').textContent;})()`);
  assert.equal(handoff,'Downloader');results.push({production:true,saved,initial,controls,handoff});
  await cdp('Target.closeTarget',{targetId});
 }
 await writeFile(path.join(root,'report.json'),JSON.stringify({method:'Isolated headless renderer; actual production CSS/fonts and entry, source shell with ignored stress-data fixture; mocked native IPC, no native visual verification',results},null,2));
 console.log(`${results.filter(r=>r.kind==='shell').length} shell and ${results.filter(r=>r.kind==='dialog').length} dialog layout/theme/motion cases, fixture collections, highlight alignment, production History/handoff/close wiring, and bundled font hashes/loading passed.`);
 console.log(`Dev-only Demo data / Worst case / Empty / One / 1,000 jobs preview: ${path.join(root,'preview.html')}`);
 await cdp('Browser.close');
} finally {ws?.close();child.kill();await new Promise(resolve=>server.close(resolve));}
