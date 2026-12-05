import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {prepareMainDocument} from '../scripts/vite-main-startup.ts';
import {afterMainCommit} from '../src/mainStartup.ts';
const source=await readFile('public/startup.js','utf8');
const launcher = stripTypeScriptTypes(await readFile('src/startup.ts','utf8'))
 .replace("import('./main')", 'loadMain()').replace('export {};', '');
function fixture({show, reload = () => {}} = {}){
 const docListeners=new Map(),listeners=new Map(),frames=new Map(),timers=new Map(),runs=[];let id=0,removed=0,now=0;
 const button=()=>({disabled:false,textContent:'Retry',addEventListener(_name,fn){this.click=fn;},focus(){}});
 const nodes={'startup-retry':button(),'startup-error':{hidden:true}};
 const splash={contains:()=>false,remove(){removed++;},animate:animate};
 const root={inert:true,animate:animate};
 function animate(keyframes,options){let resolve;const finished=new Promise(r=>resolve=r);const run={keyframes,options,finished,resolve,cancelled:false,cancel(){this.cancelled=true;}};runs.push(run);return run;}
 const document={hidden:false,addEventListener(name,fn){docListeners.set(name,fn);},removeEventListener(name){docListeners.delete(name);},documentElement:{dataset:{}},activeElement:null,getElementById:id=>id==='root'?root:id==='startup-splash'?splash:nodes[id],querySelector:()=>null};
 const reduced={matches:false,addEventListener(_name,fn){this.change=fn;},removeEventListener(){}};
 const event=class {constructor(type, options){this.type=type;this.detail=options?.detail;}};
 const window={
  __TAURI_INTERNALS__:show ? {invoke:show} : undefined,
  addEventListener(name,fn){listeners.set(name,fn);},
  removeEventListener(name){listeners.delete(name);},
  dispatchEvent(event){listeners.get(event.type)?.(event);},
 };
 runInNewContext(source,{document,window,performance:{now:()=>now},matchMedia:()=>reduced,requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms,at:now+ms});return id;},clearTimeout:id=>timers.delete(id),Event:event,ErrorEvent:class{},HTMLScriptElement:class{},location:{reload}});
 const start = loadMain => runInNewContext('(async () => {\n'+launcher+'\n})()', {window, CustomEvent:event, loadMain});
 return {window,start,visibility(hidden){document.hidden=hidden;docListeners.get('visibilitychange')?.();},async paint(){await Promise.resolve();this.frame();this.frame();},advance(ms){now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}},document,root,nodes,reduced,runs,listeners,timers,get removed(){return removed;},ready(){listeners.get('clipclipgo:shell-ready')?.();},frame(){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn());}};
}
test('bounded startup evidence distinguishes import errors, deadline and lost paint without storing secrets',async()=>{
 const f=fixture();f.listeners.get('clipclipgo:startup-stage')({detail:'application-import'});
 f.listeners.get('clipclipgo:startup-failed')({detail:{stage:'application-import',error:new ReferenceError("Cannot access 'private https://media.test/?token=secret' before initialization")}});
 const evidence=f.window.clipclipgoStartupDiagnostics;
 assert.equal(evidence.failure.stage,'application-import');assert.equal(evidence.failure.category,'initialization-order');
 assert.ok(!JSON.stringify(evidence).match(/https|private|token|secret/));assert.ok(Object.isFrozen(evidence));assert.ok(Object.isFrozen(evidence.failure));
 const waiting=fixture();waiting.ready();waiting.advance(15000);assert.equal(waiting.window.clipclipgoStartupDiagnostics.failure.stage,'readiness-deadline');assert.equal(waiting.window.clipclipgoStartupDiagnostics.shellReady,true);assert.equal(waiting.window.clipclipgoStartupDiagnostics.paintObserved,false);
});
test('shell readiness is idempotent, crossfades opacity only and releases interception once',async()=>{
 const f=fixture();assert.equal(f.root.inert,true);f.ready();f.ready();await f.paint();f.advance(1999);assert.equal(f.runs.length,0);f.advance(1);
 assert.equal(f.runs.length,2);assert.equal(f.root.inert,true);assert.equal(f.timers.size,0);
 for(const run of f.runs){assert.equal(run.options.duration,240);assert.ok(run.keyframes.every(frame=>Object.keys(frame).every(key=>key==='opacity')));run.resolve();}
 await new Promise(setImmediate);
 assert.equal(f.removed,1);assert.equal(f.root.inert,false);f.ready();assert.equal(f.removed,1);
});
test('stalled startup and bundle failure stay actionable and cannot be dismissed by stale readiness',()=>{
 for(const fail of [f=>[...f.timers.values()][0].fn(),f=>f.listeners.get('clipclipgo:startup-failed')()]){
  const f=fixture();fail(f);f.ready();f.frame();f.frame();assert.equal(f.document.documentElement.dataset.startup,'failed');assert.equal(f.nodes['startup-error'].hidden,false);assert.equal(f.root.inert,true);assert.equal(f.removed,0);
 }
});
test('reduced motion preserves the visible minimum and settles a running fade',async()=>{
 for(const initial of [true,false]){const f=fixture();f.reduced.matches=initial;f.ready();await f.paint();f.advance(1999);assert.equal(f.removed,0);f.advance(1);if(!initial){f.reduced.matches=true;f.reduced.change();}assert.equal(f.removed,1);assert.equal(f.root.inert,false);assert.ok(f.runs.every(run=>run.cancelled));}
});
test('initial document ships branding and failure controls before the lightweight launcher',async()=>{
 const html=await readFile('index.html','utf8'),mark=await readFile('src/components/BrandMark.tsx','utf8');
 assert.ok(html.indexOf('id="startup-splash"')<html.indexOf('src="/src/startup.ts"'));
 assert.ok(html.indexOf('src="/startup-theme.js"')<html.indexOf('id="root"'));
 assert.ok(!html.includes('startup-close'));
 assert.ok(html.includes(mark.match(/const chevron = '([^']+)'/)[1]));
 for(const file of ['startup.css','startup-theme.js','startup.js','fonts/montserrat/Montserrat-Variable.ttf'])assert.ok((await readFile('public/'+file)).length>0);
 const config=JSON.parse(await readFile('src-tauri/tauri.conf.json','utf8')),cap=JSON.parse(await readFile('src-tauri/capabilities/main.json','utf8'));
 assert.equal(config.app.windows.length,1);assert.equal(config.app.windows[0].visible,false);assert.ok(cap.permissions.includes('core:window:allow-show'));
});
test('early themes agree with saved light/dark/glass preferences and safely resolve System',async()=>{
 const script=await readFile('public/startup-theme.js','utf8');
 for(const saved of ['light','dark','glass-light','glass-dark','system','invalid',null,'blocked'])for(const dark of [false,true]){
  const document={hidden:false,addEventListener(name,fn){docListeners.set(name,fn);},removeEventListener(name){docListeners.delete(name);},documentElement:{dataset:{}}};
  runInNewContext(script,{document,matchMedia:()=>({matches:dark}),localStorage:{getItem(){if(saved==='blocked')throw Error();return saved;}}});
  assert.equal(document.documentElement.dataset.theme,['light','dark','glass-light','glass-dark'].includes(saved)?saved.endsWith('dark')?'dark':'light':dark?'dark':'light');
 }
});

test('launch positioning runs in native setup before the hidden window is shown',async()=>{
 const main=await readFile('src-tauri/src/main.rs','utf8'),boot=await readFile('public/startup.js','utf8');
 assert.ok(main.indexOf('startup_position::center(&window)?')<main.indexOf('runtime.start('));
 assert.equal((main.match(/startup_position::center/g)||[]).length,1);
 assert.ok(boot.includes("invoke('plugin:window|show')"));
});

test('a new Sign PDF window is centered before showing and an open editor is only brought forward',async()=>{
 const source=await readFile('src-tauri/src/sign_pdf.rs','utf8');
 const opening=source.slice(source.indexOf('pub async fn open_sign_pdf'),source.indexOf('pub fn sign_pdf_document'));
 assert.match(opening,/if let Some\(editor\) = app\.get_webview_window\(LABEL\) \{\s*bring_forward\(&editor\);\s*return Ok\(\(\)\);/);
 assert.ok(opening.indexOf('.visible(false)')<opening.indexOf('center_on_monitor'));
 assert.ok(opening.indexOf('center_on_monitor')<opening.indexOf('editor.show()'));
 assert.match(opening,/\.current_monitor\(\)[^]*\.or_else\(\|\| editor\.primary_monitor\(\)/);
});

test('slow readiness and time before the first paint do not bypass the visible minimum',async()=>{
 const early=fixture();early.advance(5000);early.ready();await early.paint();early.advance(1999);assert.equal(early.runs.length,0);early.advance(1);assert.equal(early.runs.length,2);
 const slow=fixture();await slow.paint();slow.advance(2500);assert.equal(slow.runs.length,0);slow.ready();slow.ready();assert.equal(slow.runs.length,2);
});

test('hiding before dismissal restarts the conservative visible interval on restore',async()=>{
 const f=fixture();f.ready();await f.paint();f.advance(1000);f.visibility(true);f.advance(2500);assert.equal(f.runs.length,0);f.visibility(false);f.frame();f.frame();f.advance(1999);assert.equal(f.runs.length,0);f.advance(1);assert.equal(f.runs.length,2);
});


const defer = () => {
 let resolve, reject;
 const promise = new Promise((yes, no) => {resolve=yes;reject=no;});
 return {promise,resolve,reject};
};

test('main launcher waits for acknowledged native show and a visible splash paint', async () => {
 const shown = defer();
 let imports = 0, mounts = 0;
 const f = fixture({show(command, args) {
  assert.equal(command,'plugin:window|show');
  assert.equal(args.label,'main');
  return shown.promise;
 }});
 const launch = f.start(async () => {
  imports++;
  return {mountMain(){mounts++;f.ready();}};
 });
 f.visibility(false);
 f.advance(12000);
 await f.paint();
 assert.equal(imports,0);
 shown.resolve();
 await new Promise(setImmediate);
 await f.paint();
 await launch;
 assert.equal(imports,1);
 assert.equal(mounts,1);
 f.advance(1999);
 assert.equal(f.runs.length,0);
 f.advance(1);
 assert.equal(f.runs.length,2);
});

test('valid near-deadline readiness leaves the full two-second visible minimum',async()=>{
 const shown=defer();
 const f=fixture({show:()=>shown.promise});
 const launch=f.start(async()=>({mountMain(){f.ready();}}));
 f.advance(14999);
 shown.resolve();
 await new Promise(setImmediate);
 await f.paint();
 await launch;
 f.advance(1);
 assert.equal(f.window.clipclipgoStartupDiagnostics.failure,null);
 f.advance(1998);
 assert.equal(f.runs.length,0);
 f.advance(1);
 assert.equal(f.runs.length,2);
});

test('deadline retires unresolved imports and immediate or delayed Retry requests one reload', async () => {
 for (const delay of [0,12000]) {
  const lateModule=defer();
  let reloads=0, retired=0, oldMounts=0, newMounts=0;
  const old=fixture({reload:()=>{reloads++;}});
  old.listeners.set('clipclipgo:startup-retired',()=>retired++);
  const first=old.start(()=>lateModule.promise);
  await old.paint();
  await new Promise(setImmediate);
  assert.equal(old.window.clipclipgoStartupDiagnostics.stage,'application-import');
  old.advance(15000);
  assert.equal(old.window.clipclipgoStartupDiagnostics.failure.stage,'readiness-deadline');
  if (delay) {
   old.advance(delay);
   lateModule.resolve({mountMain(){oldMounts++;}});
   await first;
  }
  old.nodes['startup-retry'].click();
  old.nodes['startup-retry'].click();
  assert.equal(reloads,1);
  assert.equal(old.nodes['startup-retry'].disabled,true);
  assert.equal(old.nodes['startup-retry'].textContent,'Retrying…');
  assert.equal(old.window.clipclipgoStartupDiagnostics.phase,'retrying');
  assert.equal(retired,1);
  lateModule.resolve({mountMain(){oldMounts++;}});
  await first;
  old.ready();
  assert.equal(oldMounts,0);

  const next=fixture();
  const retry=next.start(async()=>({mountMain(){newMounts++;next.ready();}}));
  await next.paint();
  await retry;
  next.advance(2000);
  assert.equal(newMounts,1);
  assert.equal(next.runs.length,2);
 }
});

test('an unresolved show cannot load main after retirement, and a thrown reload stays actionable', async()=>{
 const shown=defer();
 const f=fixture({show:()=>shown.promise,reload(){throw Error('Reload denied');}});
 let imports=0;
 const start=f.start(async()=>{imports++;});
 f.advance(15000);
 f.nodes['startup-retry'].click();
 assert.equal(f.nodes['startup-retry'].disabled,false);
 assert.equal(f.window.clipclipgoStartupDiagnostics.failure.stage,'retry-reload');
 shown.resolve();
 await f.paint();
 await start;
 assert.equal(imports,0);
});

test('cold main HTML waits for Vite preparation once, while editor HTML stays independent', async()=>{
 const plugin=prepareMainDocument();
 const css=defer(), staticImports=defer();
 const requests=[];
 let drains=0, ready=false, editorReady=false;
 plugin.configureServer({
  config:{logger:{info(){},warn(){}}},
  transformRequest(url){requests.push(url);return url.endsWith('.css') ? css.promise : Promise.resolve({});},
  waitForRequestsIdle(){drains++;return staticImports.promise;},
 });
 const first=plugin.transformIndexHtml.handler('',{path:'/'}).then(()=>{ready=true;});
 const retry=plugin.transformIndexHtml.handler('',{path:'/index.html'});
 await plugin.transformIndexHtml.handler('',{path:'/sign-pdf.html'}).then(()=>{editorReady=true;});
 assert.equal(editorReady,true);
 assert.equal(ready,false);
 assert.deepEqual(requests,['/src/startup.ts','/src/main.tsx','/src/styles.css']);
 css.resolve({});
 await new Promise(setImmediate);
 assert.equal(drains,1);
 assert.equal(ready,false);
 staticImports.resolve();
 await Promise.all([first,retry]);
 assert.equal(ready,true);
 await plugin.transformIndexHtml.handler('',{path:'/'});
 assert.equal(requests.length,3);
 assert.equal(plugin.apply,'serve');
});

test('a failed dev preparation releases the document and allows fresh preparation on Retry',async()=>{
 const plugin=prepareMainDocument();
 let fail=true, warnings=0, entries=0;
 plugin.configureServer({
  config:{logger:{info(){},warn(){warnings++;}}},
  async transformRequest(url) {
   if (url !== '/src/main.tsx') return {};
   entries++;
   if (fail) throw Error('broken application module');
   return {};
  },
  async waitForRequestsIdle(){},
 });
 await plugin.transformIndexHtml.handler('',{path:'/'});
 assert.equal(warnings,1);
 fail=false;
 await plugin.transformIndexHtml.handler('',{path:'/'});
 assert.equal(entries,2);
 assert.equal(warnings,1);
});

test('main native services start once on shell commit and skip a retired document', async()=>{
 const originalDocument=globalThis.document, originalWindow=globalThis.window;
 try {
  const target=new EventTarget();
  const dataset={startup:'loading'};
  globalThis.document={documentElement:{dataset}};
  globalThis.window=target;
  let starts=0;
  afterMainCommit(()=>{starts++;void Promise.reject(Error('Optional service unavailable')).catch(()=>{});});
  assert.equal(starts,0);
  target.dispatchEvent(new Event('clipclipgo:shell-ready'));
  target.dispatchEvent(new Event('clipclipgo:shell-ready'));
  await new Promise(setImmediate);
  assert.equal(starts,1);

  afterMainCommit(()=>{starts++;});
  dataset.startup='failed';
  target.dispatchEvent(new Event('clipclipgo:shell-ready'));
  afterMainCommit(()=>{starts++;});
  assert.equal(starts,1);
 } finally {
  if (originalDocument === undefined) delete globalThis.document; else globalThis.document=originalDocument;
  if (originalWindow === undefined) delete globalThis.window; else globalThis.window=originalWindow;
 }
});

test('the editor document owns a separate entry without main startup scripts', async()=>{
 const editor=await readFile('sign-pdf.html','utf8');
 const editorEntry=await readFile('src/sign-pdf/main.tsx','utf8');
 assert.match(editor,/src="\/src\/sign-pdf\/main\.tsx"/);
 assert.doesNotMatch(editor,/startup(?:-theme)?\.js|\/src\/startup\.ts/);
 assert.doesNotMatch(editorEntry,/mainStartup|shell-ready|theme-runtime/);
});
