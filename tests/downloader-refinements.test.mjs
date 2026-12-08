import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {audioTrackLabel,orderedSources,sourceLabel,inspectionSettings,changeSettings,contract} from '../src/downloader/model.ts';
const track={id:'one',language:'en-US',name:'English (United States) (original)',original:true,isDefault:true,descriptive:false,dubbed:false};
test('R1 concise metadata labels preserve honest regions and track distinctions',()=>{
 assert.equal(audioTrackLabel(track),'English (US) ∙ Original');
 assert.equal(audioTrackLabel({...track,language:'de-DE',original:false}),'German (DE)');
 assert.equal(audioTrackLabel({...track,language:'en',original:false}),'English');
 for(const language of [null,'und','unknown','not a tag'])assert.equal(audioTrackLabel({...track,language,original:false}),'Unknown language');
 assert.equal(audioTrackLabel({...track,language:'pt_BR',original:false}),'Portuguese (BR)');
 assert.equal(audioTrackLabel({...track,language:'en-US-desc',descriptive:true}),'English (US) ∙ Original ∙ Audio description');
 const peers=[{...track,id:'a',name:null},{...track,id:'b',name:null}];
 assert.notEqual(audioTrackLabel(peers[0],peers),audioTrackLabel(peers[1],peers));
 const named=[{...track,id:'a',name:'English (United States) (original)'},{...track,id:'b',name:'English (Commentary)'}];
 assert.equal(audioTrackLabel(named[0],named),'English (US) ∙ Original ∙ Track 1');
 assert.equal(audioTrackLabel(named[1],named),'English (US) ∙ Original ∙ Commentary');
 const german=[{...track,id:'a',language:'de-DE',name:'Deutsch (Deutschland)'},{...track,id:'b',language:'de-DE',name:'Deutsch (Kommentar)'}];
 assert.equal(audioTrackLabel(german[0],german),'German (DE) ∙ Original ∙ Track 1');
 assert.deepEqual(track,{id:'one',language:'en-US',name:'English (United States) (original)',original:true,isDefault:true,descriptive:false,dubbed:false});
});
test('R4 stable ID sorting puts combined and video-only before audio and unknown',()=>{
 const formats=[{id:'audio',audio:true,video:false,bitrate:999},{id:'low',video:true,audio:false,height:360},{id:'combined',video:true,audio:true,height:1080},{id:'unknown',video:false,audio:false,uncertain:true},{id:'tie',audio:true,video:false,bitrate:999}];
 assert.deepEqual(orderedSources(formats).map(f=>f.id),['combined','low','audio','tie','unknown']);
 assert.equal(formats[0].id,'audio');assert.match(sourceLabel(formats[3]),/Stream type unknown/);
 const selected='low';assert.equal(orderedSources(formats).find(f=>f.id===selected),formats[1]);
});
test('R1/R2 formatting and container edits never change selected track identity',()=>{
 const media={formats:[{video:true,audio:false}],audioTracks:[track],defaultAudioTrack:track.id};
 let settings=inspectionSettings(media);
 for(const format of ['webm','mkv','mp4']){settings=changeSettings(settings,{format},contract.encoders.map(e=>e.id));audioTrackLabel(track);assert.equal(settings.audioTrack,track.id);}
});
test('feature status cards retain stages, progress, cancel and errors without active Queue summaries or empty cards',async()=>{
 const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
 try{
  const {JobStatus}=await server.ssrLoadModule('/src/converter/ConversionControls.tsx');
  const view=controller=>render(h(JobStatus,{controller}));
  assert.equal(view({job:null,lastEntry:null}),'');
  assert.equal(view({job:{phase:'succeeded'},lastEntry:{status:'completed'}}),'');
  const waiting=view({job:null,lastEntry:{status:'waiting',title:'Disposable fixture',type:'Images to PDF'}});
  assert.match(waiting,/class="process-status"/);assert.match(waiting,/Added to Queue/);assert.match(waiting,/role="status"/);
  for(const type of ['Converter','Images to PDF','Merge PDF']){
   for(const status of ['running','cancelling']){
    const lastEntry={status,title:'Disposable fixture',type};
    assert.equal(view({job:null,lastEntry}),'');
    const active=view({job:{phase:status,format:'pdf',message:'Processing fixture pages',percent:30,pagesTotal:2,pagesDone:1,inputPath:'fixture',destination:'fixture-out'},lastEntry,cancel:()=>{},cancelling:status==='cancelling'});
    assert.match(active,/conversion-job workflow-section process-status/);assert.match(active,/role="status"/);assert.match(active,/<progress/);assert.match(active,/Processing fixture pages/);assert.match(active,/Cancel conversion|Cancelling/);
    assert.ok(!active.includes('queue-notice')&&!active.includes('See Queue for session results'));
   }
  }
  const {FeatureResultCard}=await server.ssrLoadModule('/src/queue/FeatureResult.tsx');
  const result={id:'result',type:'Converter',title:'Fixture',source:'C:\\Source.wav',destination:'',status:'failed',stage:'Retry this failed conversion',percent:null};
  const failed=render(h('ul',null,h(FeatureResultCard,{entry:result})));
  assert.match(failed,/role="alert"[^>]*>Retry this failed conversion/);
  const completed=render(h('ul',null,h(FeatureResultCard,{entry:{...result,status:'completed',destination:'C:\\Output.flac'}})));
  assert.match(completed,/role="status"[^>]*>Output saved/);
 assert.match(completed,/job-card-details" hidden=""[\s\S]*C:\\Output.flac/);
  assert.match(completed,/>Open output<\/button>/);
  const {default:Downloader,DownloadStatus}=await server.ssrLoadModule('/src/downloader/Downloader.tsx');
  const {initialSettings}=await server.ssrLoadModule('/src/downloader/model.ts');
  const controller={settings:initialSettings,url:'',folder:null,change(){},cancel(){},error:'Retry this failed download',job:{stage:'downloading',message:'Receiving selected source',percent:25,progressKind:'exact',bytes:100,total:400,speed:20},lastEntry:{status:'running',title:'Fixture',type:'Downloader'}};
  const active=render(h(DownloadStatus,{controller}));
  assert.match(active,/process-status/);assert.match(active,/Receiving selected source/);assert.match(active,/<progress/);assert.match(active,/>Cancel<\/button>/);assert.ok(!active.includes('queue-notice'));
  const full=render(h(Downloader,{controller}));assert.match(full,/role="alert"[\s\S]*Retry this failed download/);
  const idle=render(h(Downloader,{controller:{...controller,job:null,error:null}}));assert.ok(!idle.includes('process-status'));
 }finally{await server.close();}
});
