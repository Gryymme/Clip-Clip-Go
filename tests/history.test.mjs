import test from 'node:test';
import assert from 'node:assert/strict';
import {Scheduler} from '../src/queue/scheduler.ts';
import {filterHistory,recordFrom} from '../src/history/model.ts';
import {HistoryStore} from '../src/history/store.ts';
import {jobTitle,safeTitle,savedTitle} from '../src/history/title.ts';
import {readFileSync} from 'node:fs';
import {diagnosticSummary} from '../src/queue/diagnostics.ts';
const wait=()=>new Promise(r=>setImmediate(r));
const meta={type:'Converter',title:'Fixture',source:'C:\\private\\tone.wav',destination:'C:\\out.flac',summary:'FLAC'};
test('only new terminal execution attempts emit once; waiting removal is not History; failures cannot stall queue',async()=>{
 const queue=new Scheduler(),events=[];let release;
 queue.onTerminal(e=>{events.push(recordFrom(e));throw Error('storage failed');});
 queue.submit(meta,{run:()=>new Promise(r=>{release=r;})});
 const removed=queue.submit(meta,{run:async()=>assert.fail()});queue.remove(removed);
 queue.submit(meta,{run:async()=>{throw 'HTTP 403 https://cdn.test/a?signature=secret';}});
 const cancel=queue.submit(meta,{run:async signal=>{await new Promise(r=>signal.addEventListener('abort',r));throw Error('cancelled');}});
 release();for(let i=0;i<100&&events.length<2;i++)await wait();queue.cancel(cancel);
 for(let i=0;i<100&&events.length<3;i++)await wait();
 assert.deepEqual(events.map(r=>r.status),['completed','failed','cancelled']);assert.equal(new Set(events.map(r=>r.id)).size,3);
 const json=JSON.stringify(events);for(const secret of ['signature','cdn.test','private','HTTP 403'])assert.ok(!json.includes(secret));
 assert.equal(events[0].source,'tone.wav');assert.equal(events[1].output,null);queue.clearFinished();assert.equal(events.length,3);
});
test('strict persistence projection discards snapshots, diagnostics, context, preview blobs and remote URLs',()=>{
 const result=recordFrom({...meta,id:'q',attemptId:'attempt-1',startedAt:1,finishedAt:2,status:'failed',title:'https://cdn.test/?token=secret',sourceHost:'media.test',type:'Downloader',error:'Authorization: secret',download:{browserSource:{mediaUrl:'https://secret.test'},diagnostics:['raw']},thumbnail:{category:'video',state:{status:'ready',image:{dataUrl:'secret blob'}}}});
 const text=JSON.stringify(result);for(const secret of ['https','token','secret','diagnostics','browserSource','dataUrl'])assert.ok(!text.includes(secret));assert.equal(result.source,'media.test');
 assert.equal(recordFrom({...meta,status:'cancelled'}),null);
});
test('clear/remove/toggle are serialized behind pending writes; rejected storage never poisons later operations',async()=>{
 let release;const calls=[];let records=[],enabled=true,first=true;
 const store=new HistoryStore(async op=>{calls.push(op.action);if(first){first=false;await new Promise(r=>{release=r;});}if(op.action==='append'&&enabled)records.push(op.record);if(op.action==='clear')records=[];if(op.action==='remove')records=records.filter(r=>r.id!==op.id);if(op.action==='enabled')enabled=op.enabled;if(op.action==='fail')throw Error('private backend details');return {records:[...records],enabled};});
 const a=store.change({action:'append',record:{id:'one'}});await wait();const b=store.change({action:'remove',id:'one'});const c=store.change({action:'enabled',enabled:false});const d=store.change({action:'append',record:{id:'two'}});release();await Promise.all([a,b,c,d]);assert.deepEqual(store.getSnapshot().records,[]);assert.equal(store.getSnapshot().enabled,false);
 await store.change({action:'enabled',enabled:true});await store.change({action:'append',record:{id:'three'}});await store.change({action:'clear'});assert.deepEqual(store.getSnapshot().records,[]);
 await store.change({action:'fail'});assert.ok(store.getSnapshot().error);assert.ok(!store.getSnapshot().error.includes('private backend'));await store.change({action:'load'});assert.equal(store.getSnapshot().error,undefined);
 assert.deepEqual(calls.slice(0,4),['append','remove','enabled','append']);
});

test('title/filename search composes with task and terminal-status filters',()=>{
 const records=[{title:'2 PDFs → merged PDF',output:'C:\\Downloads\\王秀英 final.pdf',task:'Merge PDF',status:'completed'},{title:'Other',output:null,task:'Downloader',status:'failed'}];
 assert.equal(filterHistory(records,'FINAL','Merge PDF','completed').length,1);assert.equal(filterHistory(records,'王秀英','','').length,1);assert.equal(filterHistory(records,'','Downloader','failed').length,1);assert.equal(filterHistory(records,'missing','','').length,0);
});

test('PDF card titles use old output paths, publication manifests, and planned filenames',()=>{
 for(const task of ['Images to PDF','Merge PDF']){
  const legacy={task,title:'3 files → PDF',output:'C:\\Documents\\Résumé.PDF'};
  assert.equal(savedTitle(legacy),'Résumé.PDF');
  assert.equal(savedTitle({...legacy,output:null,publishedFiles:[{path:'//server/share/最終版.pdf'}]}),'最終版.pdf');
  assert.equal(savedTitle({...legacy,output:null}),legacy.title);
  const waiting={type:task,title:legacy.title,source:'C:\\Documents\\Input.pdf',status:'waiting',destination:'C:\\Downloads\\Planned version.pdf'};
  assert.equal(jobTitle(waiting),'Planned version.pdf');
  assert.equal(jobTitle({...waiting,destination:''}),legacy.title);
  const failed=recordFrom({...waiting,attemptId:'attempt',startedAt:1,finishedAt:2,status:'failed'});
  assert.equal(failed.output,null);
  assert.equal(savedTitle(failed),'Planned version.pdf');
 }
});

test('disabling recording persists across reloads, preserves saved records and leaves Queue intact',async()=>{
 const existing={id:'saved'},queue=new Scheduler();let enabled=true,records=[existing];
 const transport=async op=>{if(op.action==='enabled')enabled=op.enabled;return {enabled,records:[...records]};};
 const store=new HistoryStore(transport);
 await store.change({action:'load'});assert.equal(store.getSnapshot().enabled,true);
 let release;queue.submit(meta,{run:()=>new Promise(r=>{release=r;})});
 const before=queue.getSnapshot();
 await store.change({action:'enabled',enabled:false});
 assert.equal(store.getSnapshot().enabled,false);assert.deepEqual(store.getSnapshot().records,[existing]);assert.deepEqual(queue.getSnapshot(),before);
 const restored=new HistoryStore(transport);await restored.change({action:'load'});
 assert.equal(restored.getSnapshot().enabled,false);assert.deepEqual(restored.getSnapshot().records,[existing]);
 await restored.change({action:'enabled',enabled:true});assert.equal(restored.getSnapshot().enabled,true);
 release();await wait();
});

test('title privacy removes sensitive portions and preserves ordinary human words, punctuation and Unicode',()=>{
 for(const {input,expected} of JSON.parse(readFileSync(new URL('./fixtures/history-titles.json',import.meta.url)))){
  assert.equal(safeTitle(input),expected);assert.equal(safeTitle(safeTitle(input)),expected);
  const record=recordFrom({...meta,id:'q',attemptId:'title-1',startedAt:1,finishedAt:2,status:'completed',title:input});
  assert.equal(record.title,expected);
 }
 assert.equal(Array.from(safeTitle('🦊'.repeat(400))).length,300);
});
test('legacy redacted titles recover only sanitized known output filenames and remain searchable',async()=>{
 const record={...recordFrom({...meta,id:'q',attemptId:'legacy',startedAt:1,finishedAt:2,status:'completed'}),title:'[redacted]',output:'C:\\Fixture outputs\\directory',publishedFiles:[{path:'C:\\Fixture outputs\\directory\\Secret Cookie recipe.webm',size:5,modified:2}]};
 assert.equal(savedTitle(record),'Secret Cookie recipe.webm');assert.equal(record.title,'[redacted]');
 assert.equal(savedTitle({...record,publishedFiles:[],output:'C:\\Fixture outputs\\Useful name.mp4'}),'Useful name.mp4');
 assert.equal(savedTitle({...record,publishedFiles:[],output:null}),'[redacted]');
 assert.ok(!savedTitle({...record,publishedFiles:[{path:'C:\\out\\Clip token=private.mp4'}]}).includes('private'));
 const store=new HistoryStore(async()=>({records:[record],enabled:true}));await store.change({action:'load'});
 assert.equal(store.getSnapshot().records[0].title,'Secret Cookie recipe.webm');
 assert.equal(filterHistory(store.getSnapshot().records,'cookie','','').length,1);
});
test('History keeps a bounded versioned diagnostic summary, never logs, credentials or browser context',()=>{
 const diagnostic={stage:'downloading',engine:'yt-dlp',exitCode:1,selectedIds:['137','140','https://cdn.test/?token=private','bad id'],detail:'Authorization: Bearer private https://cdn.test/?signature=private'};
 const record=recordFrom({...meta,id:'q',attemptId:'diag-1',startedAt:1,finishedAt:2,status:'failed',download:{diagnostics:Array.from({length:20},()=>diagnostic),browserSource:{mediaUrl:'https://private.test'}}});
 assert.equal(record.diagnostics.version,1);assert.equal(record.diagnostics.items.length,12);
 assert.deepEqual(record.diagnostics.items[0],{stage:'downloading',engine:'yt-dlp',exitCode:1,selectedIds:['137','140']});
 for(const secret of ['detail','Authorization','private','https','browserSource'])assert.ok(!JSON.stringify(record).includes(secret));
 assert.equal(diagnosticSummary([{...diagnostic,engine:'https://private.test'}]),undefined);
 assert.equal(diagnosticSummary([{...diagnostic,stage:'Cookie: private'}]),undefined);
 assert.equal(diagnosticSummary(undefined),undefined);
});
