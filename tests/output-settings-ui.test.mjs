import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';

test('Downloader Save action and History switch render their real enabled/disabled states',async()=>{
 const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
 try{
  const {default:Downloader}=await server.ssrLoadModule('/src/downloader/Downloader.tsx');
  const {initialSettings,contract}=await server.ssrLoadModule('/src/downloader/model.ts');
  const noop=()=>{};
  const media={title:'2026 Annual Review — FINAL (revised after board approval) 王秀英',source:'Fixture',duration:null,thumbnail:null,formats:[{id:'combined',ext:'mp4',video:true,audio:true,uncertain:true}]};
  const base={inspection:{id:1,media,source:{kind:"link",url:"https://example.test"}},settings:initialSettings,capabilities:{encoders:contract.encoders.map(e=>e.id)},url:'',folder:null,name:'Review',plan:{summary:'Output: MP4',uncertain:true},change:noop,setUrl:noop,inspect:noop,start:noop,cancel:noop};
  const view=c=>render(h(Downloader,{controller:c,onBrowserSetup:noop}));
  const html=view(base);
  assert.doesNotMatch(html,/Choose folder|id="download-name"|id="download-filename"|Plan details|Output: MP4/);
  assert.match(html,/<button[^>]*class="button button-primary"(?![^>]*disabled)[^>]*>Download MP4<\/button>/);
  assert.match(html,/Output Format/);
  assert.match(html,/<label[^>]*for="audio-setting"[^>]*>Audio setting<\/label><select[^>]*id="audio-setting"[^>]*><option value="keep" selected="">Keep audio<\/option><option value="mute">Mute audio<\/option>/);
  assert.doesNotMatch(view({...base,settings:{...initialSettings,mode:'audio',format:'mp3'}}),/id="audio-setting"/);
  const silent={...media,formats:media.formats.map(f=>({...f,audio:false,uncertain:false}))};
  assert.doesNotMatch(view({...base,inspection:{...base.inspection,media:silent}}),/id="audio-setting"/);
  assert.match(view({...base,pending:true,busy:true}),/<button[^>]*disabled=""[^>]*>Preparing…<\/button>/);
  const {default:HistorySetting}=await server.ssrLoadModule('/src/history/HistorySetting.tsx');
  const {history}=await server.ssrLoadModule('/src/history/store.ts');
  for(const [enabled,loading]of [[true,false],[false,false],[true,true]]){
   history.getSnapshot=()=>({records:[],enabled,loading});
   const markup=render(h(HistorySetting));
   assert.match(markup,/<label class="history-switch"><input[^>]*type="checkbox" role="switch"/);
   assert.equal(markup.includes('checked=""'),enabled);assert.equal(markup.includes('disabled=""'),loading);
   assert.ok(markup.includes('Save job history'));assert.ok(markup.includes('aria-hidden="true"'));
  }
 }finally{await server.close();}
});
