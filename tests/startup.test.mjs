import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const source=await readFile('public/startup.js','utf8');
function fixture(){
 const docListeners=new Map(),listeners=new Map(),frames=new Map(),timers=new Map(),runs=[];let id=0,removed=0,now=0;
 const button=()=>({addEventListener(){},focus(){}});
 const nodes={'startup-retry':button(),'startup-error':{hidden:true}};
 const splash={contains:()=>false,remove(){removed++;},animate:animate};
 const root={inert:true,animate:animate};
 function animate(keyframes,options){let resolve;const finished=new Promise(r=>resolve=r);const run={keyframes,options,finished,resolve,cancelled:false,cancel(){this.cancelled=true;}};runs.push(run);return run;}
 const document={hidden:false,addEventListener(name,fn){docListeners.set(name,fn);},removeEventListener(name){docListeners.delete(name);},documentElement:{dataset:{}},activeElement:null,getElementById:id=>id==='root'?root:id==='startup-splash'?splash:nodes[id],querySelector:()=>null};
 const reduced={matches:false,addEventListener(_name,fn){this.change=fn;},removeEventListener(){}};
 const window={addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
 runInNewContext(source,{document,window,performance:{now:()=>now},matchMedia:()=>reduced,requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms,at:now+ms});return id;},clearTimeout:id=>timers.delete(id),ErrorEvent:class{},HTMLScriptElement:class{},location:{reload(){}}});
 return {window,visibility(hidden){document.hidden=hidden;docListeners.get('visibilitychange')?.();},async paint(){await Promise.resolve();this.frame();this.frame();},advance(ms){now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}},document,root,nodes,reduced,runs,listeners,timers,get removed(){return removed;},ready(){listeners.get('clipclipgo:shell-ready')?.();},frame(){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn());}};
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

test('slow readiness and time before the first paint do not bypass the visible minimum',async()=>{
 const early=fixture();early.advance(5000);early.ready();await early.paint();early.advance(1999);assert.equal(early.runs.length,0);early.advance(1);assert.equal(early.runs.length,2);
 const slow=fixture();await slow.paint();slow.advance(2500);assert.equal(slow.runs.length,0);slow.ready();slow.ready();assert.equal(slow.runs.length,2);
});

test('hiding before dismissal restarts the conservative visible interval on restore',async()=>{
 const f=fixture();f.ready();await f.paint();f.advance(1000);f.visibility(true);f.advance(2500);assert.equal(f.runs.length,0);f.visibility(false);f.frame();f.frame();f.advance(1999);assert.equal(f.runs.length,0);f.advance(1);assert.equal(f.runs.length,2);
});
