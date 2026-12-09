import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {inspectionSettings,initialSettings,changeSettings,audioVariants,audioTrackLabel,settingsError,contract} from '../src/downloader/model.ts';
import {selectDownloadOutput} from '../src/downloader/destination.ts';
const original={id:'original-ja',language:'ja',name:'日本語',original:true,isDefault:false,descriptive:false,dubbed:false};
const dub={id:'dub-en',language:'en',name:'English dub',original:false,isDefault:true,descriptive:false,dubbed:true};
const audio=(id,track,codec='aac')=>({id,audioTrack:track,ext:'m4a',video:false,audio:true,uncertain:false,acodec:codec,vcodec:null,bitrate:128,height:null,fps:null,size:null,approximateSize:false});
const media={title:'An English title does not establish original language',source:'Fixture',duration:null,thumbnail:null,audioTracks:[original,dub],defaultAudioTrack:original.id,formats:[{...audio('video',null),video:true,audio:false,acodec:null,vcodec:'h264',height:1080,fps:30},audio('ja-aac',original.id),audio('ja-opus',original.id,'opus'),audio('en-aac',dub.id)]};
const encoders=contract.encoders.map(e=>e.id);
const ssrOptions={server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'};

test('native track default initializes both input flows without using UI language or format bitrate',()=>{
 for(const input of ['pasted','companion']){
  const s=inspectionSettings({...media,title:input==='companion'?'English browser title':media.title});
  assert.equal(s.audioTrack,original.id);assert.deepEqual(audioVariants(media,s).map(f=>f.id),['ja-aac','ja-opus']);
  assert.equal(settingsError(s,media,encoders),null);
 }
 assert.match(audioTrackLabel(original),/Japanese.*Original/);assert.doesNotMatch(audioTrackLabel(dub),/Original/);
 const unknown={...dub,name:null,language:null,isDefault:false,dubbed:false};assert.equal(audioTrackLabel(unknown),'Unknown language');
});

test('explicit track survives quality/container/mode/audio options and immutable Save submission',async()=>{
 let s=changeSettings(inspectionSettings(media),{audioTrack:dub.id},encoders);assert.equal(s.audioSource,'auto');
 for(const patch of [{videoSource:'video'},{format:'mkv'},{quality:'high'},{audioEncoder:'aac'},{keepAudio:false},{keepAudio:true},{mode:'audio'},{format:'m4a'},{mode:'video'}]){
  s=changeSettings(s,patch,encoders);assert.equal(s.audioTrack,dub.id,JSON.stringify(patch));
 }
 s=changeSettings(s,{audioSource:'en-aac'},encoders);s=changeSettings(s,{format:'mkv'},encoders);assert.equal(s.audioSource,'en-aac');
 assert.ok(settingsError({...s,audioSource:'ja-aac'},media,encoders),'Cross-track exact stream must be rejected');
 let finish;const pending=selectDownloadOutput({inspectionId:1,settings:s,title:'Fixture',source:'Fixture',name:'track'},()=>new Promise(r=>{finish=r;}));
 s.audioTrack=original.id;s.audioSource='ja-aac';finish({folder:'C:\\isolated',name:'chosen'});
 const queued=await pending;assert.equal(queued.settings.audioTrack,dub.id);assert.equal(queued.settings.audioSource,'en-aac');
});

test('audio selector uses existing form controls, groups encodings, supports long labels, and hides when unnecessary',async()=>{
 const server=await createServer(ssrOptions);
 try{
  const {default:Downloader}=await server.ssrLoadModule('/src/downloader/Downloader.tsx');
  const noop=()=>{},s=inspectionSettings(media);
  const url='https://example.test/media';
  const view=(m,settings=s,busy=false)=>render(h(Downloader,{controller:{inspection:{id:1,media:m,source:{kind:'link',url}},settings,capabilities:{encoders},url,folder:null,name:'fixture',plan:{summary:'Output MP4 · selected audio',uncertain:false,audioTrack:original},change:noop,setUrl:noop,inspect:noop,start:noop,cancel:noop,busy}}));
  const html=view(media);
  assert.match(html,/<label class="field-label" for="audio-track">Audio track<\/label>/);
  const select=html.match(/<select id="audio-track"[\s\S]*?<\/select>/)[0];
  assert.equal((select.match(/<option/g)||[]).length,2);assert.ok(select.includes('selected=""'));assert.ok(select.includes('Japanese'));assert.ok(select.includes('English'));
  const variants=html.match(/<select id="exact-audio"[\s\S]*?<\/select>/)[0];assert.ok(variants.includes('ja-aac')&&variants.includes('ja-opus'));assert.ok(!variants.includes('en-aac'));
  assert.ok(!view(media,{...s,keepAudio:false}).includes('id="audio-track"'));
  assert.ok(view(media,{...s,mode:'audio',format:'m4a',keepAudio:false}).includes('id="audio-track"'));
  assert.match(view(media,s,true),/<select id="audio-track"[^>]*disabled=""/);
  assert.ok(!view({...media,audioTracks:[original]}).includes('id="audio-track"'));
  assert.ok(!view({...media,audioTracks:undefined,defaultAudioTrack:undefined,formats:[audio('direct',null)]},{...initialSettings,mode:'audio',format:'m4a'}).includes('id="audio-track"'));
  const worst={...dub,name:'王秀英 — Long dubbed track <script>not markup</script> '.repeat(6)};
  const markup=view({...media,audioTracks:[original,worst,{...worst,id:'second-en',name:'Commentary'}]});assert.ok(markup.includes('&lt;script&gt;'));assert.ok(!markup.includes('<script>not markup'));
  assert.match(audioTrackLabel({...original,descriptive:true,original:false}),/Audio description/);
 }finally{await server.close();}
});

test('real Queue handoff retains native-selected audio summary and ticket across later desktop edits',async()=>{
 const server=await createServer(ssrOptions);
 const savedWindow=globalThis.window;
 try{
  // Keep isTauri false while importing: no session startup, listeners or real app-data writes.
  const {queue,submitDownload}=await server.ssrLoadModule('/src/queue/session.ts');
  let prepared,release;
  const gate=new Promise(r=>{release=r;});const calls=[];
  globalThis.window={__TAURI_INTERNALS__:{invoke:async(command,args)=>{
   calls.push(command);
   if(command==='prepare_download'){prepared=structuredClone(args);await gate;return {ticket:7,destination:'C:\\isolated\\fixture.mp4',sourceHost:'example.test',audioSummary:'Japanese · Original'};}
   if(command==='start_download')return {id:7,revision:0,stage:'succeeded',message:'Saved',percent:null,destination:null};
   if(command==='discard_download')return;
   if(command==='history_change')return {records:[],enabled:false};
   assert.fail(command);
  }}};
  const s=inspectionSettings(media),pending=submitDownload(1,s,'fixture','Fixture','Fixture');
  s.audioTrack=dub.id;s.format='webm';release();const id=await pending;
  for(let i=0;i<20&&!['completed','failed'].includes(queue.getSnapshot().find(e=>e.id===id)?.status);i++)await new Promise(r=>setImmediate(r));
  assert.equal(prepared.settings.audioTrack,original.id);const entry=queue.getSnapshot().find(e=>e.id===id);
  assert.match(entry.summary,/MP4.*Japanese.*Original/);assert.equal(entry.status,'completed');assert.ok(calls.includes('start_download'));
 }finally{globalThis.window=savedWindow;await server.close();}
});
