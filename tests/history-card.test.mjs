import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
test('History starts collapsed, preserves terminal details and supports surviving published outputs',async()=>{
 const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
 try{
  const {default:Card}=await server.ssrLoadModule('/src/history/HistoryCard.tsx');
  const base={id:'fixture',type:'Downloader',title:'Portfolio final cut.webm',source:'portfolio source',destination:'',stage:'Output saved and validated.',percent:null,startedAt:1800000000000,finishedAt:1800000030000,summary:'WEBM · Japanese Original'};
  const view=entry=>render(h(Card,{entry,thumbnail:h('figure',{className:'file-preview'}),remove(){},open(){}}));
  for(const status of ['completed','failed','cancelled']){
   const html=view({...base,status});assert.match(html,/aria-expanded="false"/);assert.match(html,/history-card-details job-card-details" hidden=""/);
   assert.ok(html.includes(status.charAt(0).toUpperCase()+status.slice(1)));assert.ok(html.includes(base.summary));
   assert.match(html,/<button[^>]*disabled=""[^>]*>Open output/);
   assert.match(html,/aria-label="Remove from History" title="Remove from History"/);assert.match(html,/Started/);assert.match(html,/Finished/);
  }
  const surviving=view({...base,status:'completed',historyOutput:'C:\\Fixture outputs\\remaining-page.png'});
  assert.match(surviving,/<button[^>]*>Open output<\/button>/);assert.ok(!surviving.match(/<button[^>]*disabled=""[^>]*>Open output/));assert.ok(surviving.includes('remaining-page.png'));
  assert.ok(!surviving.includes('Technical diagnostics'));
  const sourcePath='C:\\Input\\Original.pdf', outputPath='C:\\Output\\Signed.pdf';
  const withPaths=view({...base,status:'completed',source:[sourcePath,sourcePath,'\\\\?\\C:\\output\\signed.pdf'].join('\n'),destination:outputPath});
  const [summary,details]=withPaths.split('class="history-card-details');
  assert.ok(!summary.includes(sourcePath)&&!summary.includes(outputPath));
  assert.match(details,/^ job-card-details" hidden=""/);
  assert.match(details,/<h4>Source details<\/h4>/);
  assert.doesNotMatch(details,/<summary>Source details<\/summary>/);
  assert.equal(details.split(sourcePath).length-1,1);
  assert.equal(details.split(outputPath).length-1,1);
  assert.doesNotMatch(details,/output\\signed\.pdf/);
  const diagnostic=view({...base,status:'failed',savedDiagnostics:{version:1,items:[{stage:'downloading',engine:'yt-dlp',exitCode:1,selectedIds:['137']}]}});
  assert.ok(diagnostic.includes('Technical diagnostics'));assert.ok(diagnostic.includes('formats 137'));assert.ok(!diagnostic.match(/<details[^>]* open/));
 }finally{await server.close();}
});
