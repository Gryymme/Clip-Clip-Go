import test from 'node:test';
import assert from 'node:assert/strict';
import {themeController,themeKey} from '../src/theme.ts';
import {appearanceDriver} from '../src/nativeAppearance.ts';
function harness(saved=null){let listener,stored=saved;const applied=[];const media={matches:false,addEventListener:(_,f)=>listener=f,removeEventListener:(_,f)=>{if(listener===f)listener=null;}};const storage={getItem:()=>stored,setItem:(key,value)=>{assert.equal(key,themeKey);stored=value;}};return {applied,storage,media,change(dark){media.matches=dark;listener?.();},read:()=>stored,controller:()=>themeController(storage,media,t=>applied.push(t))};}
test('default system follows OS changes, persists system itself and cleans up listener',()=>{const h=harness(),c=h.controller();assert.equal(c.get(),'system');assert.equal(h.applied.at(-1),'light');h.change(true);assert.equal(h.applied.at(-1),'dark');c.set('system');assert.equal(h.read(),'system');c.dispose();const count=h.applied.length;h.change(false);assert.equal(h.applied.length,count);});
test('explicit overrides persist across controller restarts and ignore OS changes',()=>{const h=harness(),c=h.controller();c.set('light');h.change(true);assert.equal(h.applied.at(-1),'light');c.dispose();const next=h.controller();assert.equal(next.get(),'light');next.set('dark');h.change(false);assert.equal(h.applied.at(-1),'dark');next.set('system');assert.equal(h.applied.at(-1),'light');next.dispose();});
test('invalid or inaccessible preferences default safely and save errors remain observable',()=>{const h=harness('invalid');assert.equal(h.controller().get(),'system');const c=themeController({getItem(){throw Error();},setItem(){throw Error();}},h.media,()=>{});assert.equal(c.get(),'system');assert.equal(c.set('dark'),false);assert.equal(c.get(),'dark');c.dispose();});

test('both explicit glass variations persist and remain independent of the OS theme',()=>{
 for(const [value,resolved] of [['glass-light','light'],['glass-dark','dark']]){
  const h=harness(),c=h.controller();c.set(value);h.change(resolved==='light');assert.equal(h.applied.at(-1),resolved);c.dispose();
  const restored=h.controller();assert.equal(restored.get(),value);assert.equal(h.applied.at(-1),resolved);restored.dispose();
 }
});

test('native mutations serialize and stale glass completion cannot expose solid-mode transparency',async()=>{
 const pending=[],calls=[],commits=[];
 const apply=appearanceDriver((dark,glass)=>{calls.push({dark,glass});return new Promise(resolve=>pending.push(resolve));},active=>commits.push(active));
 apply('light',true);apply('dark',true);apply('dark',false);
 assert.equal(calls.length,1);assert.deepEqual(commits,[false]);
 pending.shift()(true);await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{dark:false,glass:true},{dark:true,glass:false}]);assert.deepEqual(commits,[false]);
 pending.shift()(false);await new Promise(r=>setImmediate(r));assert.deepEqual(commits,[false,false]);
});

test('unavailable or failed backdrop falls back and can recover on a later refresh',async()=>{
 const commits=[];let result='failure';
 const apply=appearanceDriver(async()=>{if(result==='failure')throw Error('unavailable');return result==='success';},value=>commits.push(value));
 apply('light',true);await new Promise(r=>setImmediate(r));
 result='unsupported';apply('dark',true);await new Promise(r=>setImmediate(r));
 result='success';apply('dark',true);await new Promise(r=>setImmediate(r));
 assert.deepEqual(commits,[false,false,true]);
});
