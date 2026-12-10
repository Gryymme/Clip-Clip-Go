// Isolated SSR fixtures. These controls and fabricated API snapshots never ship.
// No browser/desktop automation or native dialogs are used.
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
try{
 const {default:Downloader}=await server.ssrLoadModule('/src/downloader/Downloader.tsx');
 const {default:Shell}=await server.ssrLoadModule('/src/components/AppShell.tsx');
 const {default:ActiveOperationCard}=await server.ssrLoadModule('/src/queue/ActiveOperationCard.tsx');
 const {initialSettings,contract}=await server.ssrLoadModule('/src/downloader/model.ts');
 const noop=()=>{};
 const source={id:'1080p',ext:'mp4',video:true,audio:false,uncertain:false,vcodec:'h264',acodec:null,width:1920,height:1080,fps:59.94,bitrate:32100,size:9876543210,approximateSize:true,sampleRate:null,channels:null};
 const audio={...source,id:'audio',video:false,audio:true,vcodec:null,acodec:'opus',height:null,width:null,fps:null,sampleRate:48000,channels:6,bitrate:128,size:null};
 const media={title:'A walk through the city',source:'Fixture site',thumbnail:null,duration:180,formats:[source,audio]};
 const base={url:'https://media.example.test/watch?id=one',job:null,inspection:{id:1,media},settings:initialSettings,capabilities:{encoders:contract.encoders.map(e=>e.id),ytDlp:'fixture',deno:'fixture'},error:null,pending:false,busy:false,otherBusy:false,folder:null,name:'A walk through the city',plan:null,planning:false,planError:null};
 for(const fn of ['setUrl','change','setName','inspect','chooseFolder','start','cancel'])base[fn]=noop;
 const worst={...base,url:'https://media.example.test/recordings/2026/regional-planning-committee/approved-session?recording=9f8e7d6c5b4a-and-revised-captions',inspection:{id:1,media:{...media,title:'2026 Annual Review — FINAL (revised after board approval) v12 · 王秀英 / Đặng Thị Ngọc Hân · <script>alert(1)</script>',thumbnail:'https://images.example.test/missing-thumbnail.png',source:'RegionalPlanningCommitteePublicProceedingsArchive',duration:null,formats:Array.from({length:2000},(_,i)=>({...source,id:`format-${i}`,height:i%2?null:1080,fps:i%2?null:59.94,size:i%3?null:9876543210,uncertain:i%2===1}))}},folder:'C:\\Projects\\Annual review\\Approved deliverables\\Recordings and presentations\\Regional planning committee\\Published media',name:'2026 Annual Review — FINAL (revised after board approval) v12',error:'The site is rate limiting requests. Wait before trying again.'};
 const fixtures=[['Demo data',base],['Worst case',worst],['Empty',{...base,inspection:null,url:''}],['One audio source',{...base,inspection:{id:1,media:{...media,formats:[audio]}},settings:{...initialSettings,mode:'audio',format:'flac'}}],['Unknown source',{...base,plan:{summary:'Output: MP4',uncertain:true,merge:false},inspection:{id:1,media:{...media,title:'J',formats:[{...source,id:'direct',uncertain:true,vcodec:null,width:null,height:null,fps:null,bitrate:null,size:null}]}}}],['Invalid settings',{...base,settings:{...initialSettings,quality:'bitrate',videoKbps:0},planError:'Video target bitrate must be 100–100000 kb/s.'}],['Ready to download',{...base,folder:'C:\\Downloads',plan:{summary:'Output: MP4 · 1080p · 59.94 fps · stream copy / remux',merge:true,videoEncoder:'h264',audioEncoder:'opus',copyVideo:true,copyAudio:true,uncertain:false}}]];
 for(const stage of ['inspecting','downloading','merging','converting','finalizing','cancelling','succeeded','failed','cancelled'])fixtures.push([stage,{...base,busy:!['succeeded','failed','cancelled'].includes(stage),job:{id:2,revision:1,stage,message:stage,percent:null,bytes:stage==='downloading'?1024:null,total:null,speed:null,eta:null,media:null,destination:stage==='succeeded'?worst.folder+'\\recording.mp4':null}}]);

 for(const [name,stream,percent,kind,eta]of [['Source 1 measured',1,35,'bytes',null],['Source 1 estimated',1,35,'estimated',45],['Source 2 unknown total',2,null,null,null],['Source 2 with ETA',2,35,'bytes',45]])fixtures.push([name,{...base,busy:true,job:{id:2,revision:8,stage:'downloading',message:'Downloading selected source…',stream,streams:2,percent,progressKind:kind,bytes:512000,total:percent===null?null:1462857,speed:128000,eta,media:null,destination:null,diagnostics:[]}}]);
 fixtures.push(['Bounded diagnostics',{...base,job:{id:2,revision:9,stage:'failed',message:'Merge failed. Expand diagnostics for details.',percent:null,bytes:null,total:null,speed:null,eta:null,media:null,destination:null,diagnostics:[{stage:'merging',engine:'FFmpeg',exitCode:42,selectedIds:['video-1080','audio'],detail:'Decoder rejected input. [redacted]'}]}}]);
 const received={id:'received',pageUrl:'https://page.example.test/watch?source=keep',frameUrl:'https://page.example.test/watch',mediaUrl:'https://cdn.example.test/stream?signature=keep%2Bvalue',mediaType:'hls',title:'Received media — 王秀英 <script>unsafe</script>',width:640,height:360,expiresAt:Date.now()+600000};
 fixtures.push(['Received candidate',{...base,received}],['Retained browser source',{...base,job:{id:8,revision:1,stage:'ready',browserSource:received}}],['Long received link',{...base,received:{...received,title:'Public proceedings — '.repeat(45),mediaUrl:'https://cdn.example.test/stream?policy='+ 'signed-policy-'.repeat(580)}}]);
 const documents=[];
 for(const [name,fixture] of fixtures){
  const browserSource=fixture.job?.browserSource;
  const source=browserSource?{kind:'browser',candidateId:browserSource.id}:{kind:'link',url:fixture.url};
  const c={...fixture,browserSource,inspection:fixture.inspection&&{...fixture.inspection,source}};
  // App renders FeatureResult above the form. Its active card owns transfer progress.
  const download=c.job?.stage==='downloading'?c.job:null;
  const progress=download&&h('section',{className:'feature-result feature-active', 'aria-label':'Active operation'},
   h('ul',{className:'queue-list'},h(ActiveOperationCard,{entry:{id:'transfer',type:'Downloader',status:'running',title:c.name,source:c.url,destination:'',stage:download.message,percent:download.percent,download},cancel:noop})));
  const html=render(h(Shell,{activePage:'Downloader',onNavigate:noop},progress,h(Downloader,{controller:c,onBrowserSetup:noop,companion:{status:{phase:'connected',candidate:c.received??null}}})));
  assert.equal((html.match(/<h1>Online Video Downloader<\/h1>/g)??[]).length,1,'Only the shell owns the page heading');
  assert.ok(html.includes('Paste a page link to download a video, or send a detected video from the ClipClipGO extension.'));
  assert.ok(html.includes('<span>Downloader</span>'));
  if(name==='Empty')assert.ok(html.includes('Inspect a page or direct link to detect video.'));
  assert.ok(html.includes('class="file-summary file-container"')&&html.includes('id="download-link-form"'));
  assert.ok(html.includes('aria-label="Browser Companion"'));
  if(!browserSource||!c.inspection)assert.ok(html.includes('Browser companion setup'));
  const browserStart=html.indexOf('aria-label="Browser Companion"');
  if(c.inspection)assert.equal(html.indexOf('id="download-mode"')>browserStart,Boolean(browserSource));
  if(c.received||browserSource){
   assert.equal((html.match(/class="browser-source"/g)||[]).length,1);
   assert.ok(html.indexOf('class="browser-source"')>browserStart);
   assert.ok(html.includes('Detected media link')&&html.includes('Original page link'));
   assert.ok(!html.includes('<script>unsafe</script>'));
  }
  assert.ok(!html.includes('NaN')&&!html.includes('undefined'));
  if(name==='Unknown source')assert.ok(html.includes('Some source details')&&!html.includes('Output: MP4'));
  if(name==='Worst case'){
   assert.ok(html.includes('&lt;script&gt;'));
   assert.equal((html.match(/<tbody>/g)??[]).length,1);
   assert.ok(html.includes('Reported streams (2000)'));
  }
  if(name==='One audio source'){
   assert.ok(!html.includes('id="audio-bitrate"'));
   assert.ok(!html.includes('id="output-fps"'));
  }
  if(name==='inspecting')assert.ok(!html.includes('<progress')&&!html.includes('download-job-actions'));
  if(name==='Source 1 measured')assert.match(html,/aria-valuenow="35" aria-valuetext="35% of the current source"/);
  if(name==='Source 1 estimated'){
   assert.match(html,/aria-valuenow="35" aria-valuetext="About 35% of the current source"/);
   assert.match(html,/transform:scaleX\(0\.1225\)/);
   assert.doesNotMatch(html,/About 45 seconds remaining/);
  }
  if(name==='Source 2 unknown total'){
   assert.match(html,/role="progressbar" aria-label="[^"]+"\s*>/);
   assert.match(html,/transform:scaleX\(0\.35\)/);
  }
  if(name==='Source 2 with ETA')assert.match(html,/About 45 seconds remaining/);
  if(name==='Ready to download')assert.ok(!html.includes('Plan details')&&html.includes('Output Format'));
  documents.push([name,html]);
 }
 assert.ok((await readFile('src/styles.css','utf8')).includes('.download-job-actions { margin-block-start: var(--space-4); }'));
 const css=(await readFile('src/styles.css','utf8')).replaceAll('/fonts/','../../public/fonts/');
 const data=JSON.stringify(documents).replaceAll('<','\\u003c');
 const output=`<!doctype html><html><meta charset="utf-8"><title>Downloader development fixtures</title><style>body{margin:0;padding:12px;background:#181818;color:#eee;font:14px system-ui}#tools{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;gap:8px;background:#444;padding:8px;z-index:1;max-width:95vw}iframe{border:1px solid #777;max-width:none}select{font:inherit;max-width:160px}</style><div id="tools"><label>Dataset <select id="data">${documents.map(([n])=>`<option>${n}</option>`).join('')}</select></label><label>Width <select id="width">${[320,640,1100,2560].map(w=>`<option>${w}</option>`)}</select></label><label>Theme <select id="theme"><option>dark</option><option>light</option></select></label><label><input id="large" type="checkbox">200% text</label><span>SSR fixtures; no real jobs or dialogs</span></div><iframe title="Downloader layout fixture" height="740"></iframe><script>const docs=new Map(${data}),css=${JSON.stringify(css)},els=['data','width','theme','large'].map(x=>document.getElementById(x)),[data,width,theme,large]=els,p=new URLSearchParams(location.search);data.value=p.get('data')||'Demo data';width.value=p.get('width')||'1100';theme.value=p.get('theme')||'dark';large.checked=p.get('large')==='true';function show(){const frame=document.querySelector('iframe');frame.style.width=width.value+'px';frame.srcdoc='<html data-theme="'+theme.value+'"><meta charset="utf-8"><style>'+css+(large.checked?':root{font-size:200%}':'')+'</style><div id="root">'+docs.get(data.value)+'</div>';history.replaceState(null,'','?'+new URLSearchParams({data:data.value,width:width.value,theme:theme.value,large:large.checked}));}els.forEach(e=>e.onchange=show);show();</script>`;
 await mkdir('.engine-cache/ui-check',{recursive:true});await writeFile('.engine-cache/ui-check/downloader.html',output);
 const report={fixtures:documents.length,method:'SSR assertions and CSS inference only; no pixel, desktop or native-dialog verification',fields:[['URL','8192 chars'],['Title','1024 Unicode characters'],['Source','128 characters'],['Thumbnail','optional HTTP(S), bounded footprint, error fallback'],['Duration/fps/bitrate/size','optional numeric metadata'],['Source formats','0 rejected natively; 1–2000 accepted'],['Destination','native-authorized folder; filesystem path limit'],['Filename','1–100 characters; native sanitation'],['Stage/progress/error','typed stage; optional measured totals; actionable error']],findings:[{severity:'Broken',field:'Duplicate page title',cause:'Shell and Downloader both rendered h1',fix:'Shell owns the single page heading'},{severity:'Fragile',field:'Inspection Cancel spacing',cause:'Cancel followed empty progress facts without a separate action gap',fix:'Dedicated download-job-actions row with space-4 margin'},{severity:'Fragile',field:'Link workflow',cause:'Bare input/action lacked shared selection hierarchy',fix:'Reuse SelectionCard with a download icon and associated form button'},{severity:'Fragile',field:'2000 source variants',cause:'Technical table can dominate output controls',fix:'Bounded scroll region in advanced disclosure; grouped main source selector'},{severity:'Fragile',field:'Long title / destination',cause:'Intrinsic widths overflow at 320px',fix:'minmax(0,1fr), min-inline-size:0 and overflow-wrap:anywhere'},{severity:'Fragile',field:'Failed remote thumbnail',cause:'Broken-image glyph can replace media preview',fix:'Fixed footprint with local vector fallback'}],widths:[320,640,1100,2560],themes:['light','dark'],text:'200% fixture switch; CSS-reviewed, not visually measured',heldUp:['Escaped HTML-looking title','Unknown metadata stays unknown','Audio-only hides video controls','Lossless output hides bitrate','Real stages with unknown percentages remain indeterminate','No production fixture toggle']};await writeFile('.engine-cache/ui-check/downloader-report.json',JSON.stringify(report,null,2)+'\n');console.log(`${documents.length} Downloader SSR/state fixtures passed; visual appearance remains manual. Fixture: .engine-cache/ui-check/downloader.html`);
}finally{await server.close();}
