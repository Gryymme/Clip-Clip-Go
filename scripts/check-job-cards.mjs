// Real component render/interaction checks with isolated data and a private headless profile.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('.engine-cache/job-cards');await mkdir(out,{recursive:true});
const server=await createServer({configFile:false,cacheDir:path.join(out,'vite-cache'),server:{host:'127.0.0.1',port:0,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime']},appType:'custom'});
server.middlewares.use(async(req,res,next)=>{if(!req.url?.startsWith('/__job-cards-fixture'))return next();res.setHeader('content-type','text/html');res.end(await server.transformIndexHtml('/__job-cards-fixture','<html data-theme="dark"><head><style>body{background:#181818}nav{height:48px}</style></head><body><div id="root"></div><script type="module" src="/tests/fixtures/job-cards.tsx"></script></body></html>'));});
await server.listen();const address=server.httpServer.address();console.log('Fixture server ready');
const profile=await mkdtemp(path.join(out,'profile-'));
const child=spawn(process.env.SHELL_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--disable-extensions','--disable-background-networking','--no-first-run','--no-proxy-server','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});child.stderr.on('data',()=>{});
let ws;
try{
 let port;for(let n=0;n<100;n++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(port);
 ws=new WebSocket((await(await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
 const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>reject(Error(method+' timed out')),30000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params,sessionId}));});
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'}),{sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const run=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
 const until=e=>run(`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(${e}){clearInterval(t);resolve(true)}else if(++n>200){clearInterval(t);reject(${JSON.stringify(e)})}},20)})`);
 const wait=(ms=180)=>run(`new Promise(r=>setTimeout(r,${ms}))`);
 const shot=async name=>{const r=await cdp('Page.captureScreenshot',{format:'png'},sessionId);await writeFile(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));};
 const load=async data=>{await cdp('Page.navigate',{url:`http://127.0.0.1:${address.port}/__job-cards-fixture?data=${data}`},sessionId);await until("window.fixture?.loaded&&document.querySelector('.session-queue')");await run('document.fonts.ready');};
 const card="document.querySelector('.job-card')";
 const expanded=`${card}.querySelector('.history-disclosure').getAttribute('aria-expanded')`;
 const toggle=`${card}.querySelector('.history-disclosure').click()`;
 const preview=`(()=>{const c=${card}.getBoundingClientRect(),r=${card}.querySelector('.file-preview').getBoundingClientRect();return [r.left-c.left,r.top-c.top,r.width,r.height]})()`;
 const thumbnailOffset=target=>`(()=>{const row=${target}.querySelector('.job-card-summary').getBoundingClientRect(),thumb=${target}.querySelector('.file-preview').getBoundingClientRect();return Math.round((thumb.top+thumb.bottom-row.top-row.bottom)*5)/10;})()`;
 const statusInset=target=>`(()=>{const card=${target},status=card.querySelector('.queue-state'),button=card.querySelector('.history-disclosure');return button.getBoundingClientRect().right-status.getBoundingClientRect().right;})()`;
 const textEdge=selector=>`(()=>{const el=document.querySelector('${selector}');return el.getBoundingClientRect().left+parseFloat(getComputedStyle(el).paddingLeft);})()`;
 const choose=async (selector,value)=>{
  await run(`(()=>{const select=document.querySelector(${JSON.stringify(selector)});select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await until(`document.querySelector(${JSON.stringify(selector)}).value===${JSON.stringify(value)}`);
 };
 const formEdges=(section,reference)=>`(()=>{const scope=document.querySelector('${section}'),ref=document.querySelector('${reference}');
  const left=el=>{const css=getComputedStyle(el);return el.getBoundingClientRect().left+parseFloat(css.paddingLeft)+parseFloat(css.borderLeftWidth);};
  const edge=left(ref),rows=[...scope.querySelectorAll(':scope > p:not(.sr-only), :scope > details > summary, .disclosure-panel p, .disclosure-panel dt, .disclosure-panel dd, .custom-page-size > p, .option-field > p:not(.sr-only), .option-field label, .custom-page-size > div:first-child > label')];
  return rows.filter(row=>row.checkVisibility()&&row.textContent.trim()).every(row=>Math.abs(left(row)-edge)<0.1);})()`;
 await cdp('Emulation.setFocusEmulationEnabled',{enabled:true},sessionId);
 await cdp('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false},sessionId);
 await cdp('Runtime.enable',{},sessionId);
 await load('worst');console.log('History fixtures rendered');
 assert.equal(await run("document.querySelector('.job-card h3').textContent"),'Secret Cookie recipe final.webm');
 assert.equal(await run("[...document.querySelectorAll('.history-disclosure')].every(b=>b.getAttribute('aria-expanded')==='false')"),true);
 const collapsed=await run(preview);assert.deepEqual(collapsed.slice(2),[88,80]);
 assert.equal(await run(thumbnailOffset(card)),-2);
 assert.equal(await run(statusInset(card)),2);
 assert.equal(await run(`${card}.querySelector('.queue-destination').checkVisibility()`),false);
 await shot('history-collapsed');await run(toggle);await wait();assert.deepEqual(await run(preview),collapsed,'thumbnail moved on expansion');
 assert.equal(await run(expanded),'true');await shot('history-expanded');
 const wrapped="document.querySelectorAll('.job-card')[1]";
 assert.ok(await run(`(()=>{const range=document.createRange();range.selectNodeContents(${wrapped}.querySelector('h3'));return range.getClientRects().length>1;})()`));
 assert.equal(await run(thumbnailOffset(wrapped)),-2);
 assert.equal(await run(statusInset(wrapped)),2);
 const wrappedPreview=preview.replace(card,wrapped);
 const wrappedPosition=await run(wrappedPreview);
 await run(`${wrapped}.querySelector('.history-disclosure').click()`);await wait();
 assert.deepEqual(await run(wrappedPreview),wrappedPosition);
 await run(`${wrapped}.querySelector('.history-disclosure').click()`);await wait();
 assert.ok(await run(`(()=>{const card=${card},source=getComputedStyle(card.querySelector('.queue-source')),output=getComputedStyle(card.querySelector('.queue-destination'));
  return ['fontSize','fontWeight','fontFamily','color','lineHeight'].every(key=>source[key]===output[key]);})()`));
 assert.ok(await run(`(()=>{const select=document.querySelector('.history-filters select'),label=select.labels[0];
  const field=select.getBoundingClientRect(),column=label.getBoundingClientRect();
  return getComputedStyle(label).paddingInlineStart==='0px'&&column.left-field.left===2&&column.width===field.width;})()`));
 assert.equal(await run(`${card}.querySelector('.download-diagnostics').open`),false);
 await run(`${card}.querySelector('.download-diagnostics summary').click()`);await wait();assert.equal(await run(expanded),'true');assert.deepEqual(await run(preview),collapsed);
 assert.ok(await run(`${card}.querySelector('.job-source-details .queue-source').checkVisibility()`));
 assert.equal(await run(`${card}.querySelector('.job-source-details summary')===null`),true);
 await run(`${card}.querySelector('.queue-actions button').click()`);assert.equal(await run(expanded),'true');assert.equal(await run("fixture.calls.at(-1).cmd"),'history_open');
 assert.equal(await run("document.querySelectorAll('.job-card')[1].querySelector('.download-diagnostics')===null"),true);
 await run(`(()=>{const r=document.createRange();r.selectNodeContents(${card}.querySelector('h3'));getSelection().removeAllRanges();getSelection().addRange(r);${card}.querySelector('h3').click()})()`);assert.equal(await run(expanded),'true');await run('getSelection().removeAllRanges()');
 await run(`${card}.querySelector('[aria-label="Source paths"]').focus();${card}.querySelector('.queue-card-heading').click()`);await wait();
 assert.equal(await run(`${card}.querySelector('.job-card-details').inert&&document.activeElement===${card}.querySelector('.history-disclosure')`),true);
 await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13},sessionId);await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);await wait();assert.equal(await run(expanded),'true');
 for(let n=0;n<8;n++)await run(toggle);await wait();assert.equal(await run(expanded),'true');assert.deepEqual(await run(preview),collapsed);
 await run(`${card}.querySelector('[aria-label="Remove from History"]').click()`);
 await until("document.querySelector('dialog[open]')");
 assert.ok(await run("document.querySelector('.removal-dialog-footer button:last-child').disabled"));
 assert.deepEqual(await run("[...document.querySelectorAll('.removal-dialog-footer button')].map(button=>button.textContent)"),['Remove from list','Delete file']);
 await run("document.querySelector('.removal-dialog-footer button:first-child').click()");
 await until("!document.querySelector('dialog[open]')");
 assert.deepEqual(await run("fixture.calls.findLast(call=>call.cmd==='history_change').args.change"),{action:'remove',id:'complete'});
 assert.equal(await run("fixture.calls.some(call=>call.cmd==='history_delete')"),false);
 // Read actual computed foreground/background colors, with alpha composited over each theme.
 const contrast=[];
 for(const theme of ['light','dark'])for(const glass of [false,true]){
  await run(`document.documentElement.dataset.theme='${theme}';document.documentElement.toggleAttribute('data-glass',${glass});document.body.style.background='${theme==='light'?'#fafafa':'#181818'}'`);
  const colors=await run(`(()=>{const c=${card};return {success:getComputedStyle(c.querySelector('.queue-state')).color,failure:getComputedStyle(document.querySelectorAll('.job-card')[1].querySelector('.queue-state')).color,surface:getComputedStyle(c).backgroundColor}})()`);
  const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number),luma=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  const surface=rgb(colors.surface),bg=theme==='light'?250:24,a=surface[3]??1,base=surface.slice(0,3).map(v=>v*a+bg*(1-a));
  for(const key of ['success','failure']){const f=luma(rgb(colors[key])),b=luma(base),ratio=(Math.max(f,b)+.05)/(Math.min(f,b)+.05);assert.ok(ratio>=4.5,`${theme}/${glass}/${key}: ${ratio}`);contrast.push({theme,glass,status:key,ratio});}
  await shot(`history-${theme}${glass?'-acrylic':''}`);
 }
 await run("fixture.view('Queue')");await until("document.querySelector('h1').textContent==='Queue'");
 assert.equal(await run("[...document.querySelectorAll('.history-disclosure')].every(b=>b.getAttribute('aria-expanded')==='false')"),true);
 const qPosition=await run(preview);assert.equal(await run(`${card}.querySelector('progress').value`),25);
 assert.equal(await run(thumbnailOffset(card)),-2);
 for(const status of ['completed','failed'])assert.equal(await run(statusInset(`document.querySelector('.queue-state[data-status=${status}]').closest('.job-card')`)),2);
 assert.equal(await run(`${card}.querySelector('.job-card-details').hidden`),true);assert.ok(await run(`${card}.querySelector('.job-card-summary').textContent.includes('Downloading selected source')`));
 await run(toggle);await wait();assert.deepEqual(await run(preview),qPosition);
 await run(`window.originalCard=${card};fixture.update()`);await until(`${card}.querySelector('progress').value===73`);
 assert.equal(await run(`${card}===originalCard&&${expanded}==='true'`),true);assert.equal(await run(`${card}.getAnimations().length`),0);
 assert.ok(await run(`${card}.querySelector('.download-diagnostics').textContent.includes('ERROR: extractor')`));
 await run(`${card}.querySelector('.download-diagnostics summary').click()`);await wait();assert.equal(await run(expanded),'true');
 await run(`${card}.querySelector('.queue-actions button').click()`);assert.equal(await run("fixture.calls.at(-1).cmd"),'cancel');assert.equal(await run(expanded),'true');
 assert.equal(await run(`${card}.querySelector('[aria-label="Remove from Queue"]')!==null`),false);
 const waiting="document.querySelectorAll('.job-card')[1]";
 assert.equal(await run(`${waiting}.querySelector('.queue-actions').textContent.includes('Move up')`),true);
 await run(`[...${waiting}.querySelectorAll('button')].find(b=>b.textContent.startsWith('Move down')).click()`);assert.equal(await run("fixture.calls.at(-1).cmd"),'move');
 assert.deepEqual(await run('fixture.calls.at(-1).args'),{id:'queue-1',direction:1});
 await run(`${waiting}.querySelector('[aria-label="Remove from Queue"]').click()`);assert.deepEqual(await run('fixture.calls.at(-1)'),{cmd:'remove',args:'queue-1'});
 await run("[...document.querySelectorAll('.job-card')[4].querySelectorAll('button')].find(b=>b.textContent==='Open folder').click()");assert.deepEqual(await run('fixture.calls.at(-1)'),{cmd:'open',args:{id:'queue-4',folder:true}});
 assert.equal(await run("[...document.querySelectorAll('.job-card')[3].querySelectorAll('button')].find(b=>b.textContent==='Cancelling…').disabled"),true);
 assert.equal(await run("[...document.querySelectorAll('.job-card')[7].querySelectorAll('button')].some(b=>b.textContent==='Open output')"),false);
 await shot('queue-expanded-progress');
 // Card-only hover is a one-pixel transform and never changes sibling layout.
 await run('document.activeElement.blur()');const rect=await run(`(()=>{const r=${card}.getBoundingClientRect();return {x:r.right-8,y:r.top+15}})()`);
 const sibling=await run(`${waiting}.getBoundingClientRect().top`);await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',...rect},sessionId);await wait(140);
 assert.equal(await run(`getComputedStyle(${card}).transform`),'matrix(1, 0, 0, 1, 0, -1)');assert.equal(await run(`${waiting}.getBoundingClientRect().top`),sibling);
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);await wait(30);
 assert.equal(await run(`getComputedStyle(${card}).transform`),'none');await run(toggle);await run(toggle);assert.equal(await run(`${card}.querySelector('.job-card-details').getAnimations().length`),0);
 await cdp('Emulation.setEmulatedMedia',{features:[]},sessionId);
 for(const width of [640,320]){await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false},sessionId);await wait();assert.equal(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"),true);await shot('queue-'+width);}
 await run("document.documentElement.style.fontSize='200%'");await wait();assert.equal(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"),true);await shot('queue-320-large-text');
 await run("fixture.view('History')");await until("document.querySelector('h1').textContent==='History'");await run("fixture.view('Queue')");await until("document.querySelector('h1').textContent==='Queue'");assert.equal(await run(expanded),'false');
 const measureHeader=`(()=>{const card=document.querySelector('.file-container'),preview=card.querySelector('.file-preview').getBoundingClientRect();
   const header=card.querySelector('.file-summary-header'),top=card.getBoundingClientRect().top;
   const footer=card.querySelector('.file-summary-footer')?.getBoundingClientRect();
   const bottom=footer?.top??card.getBoundingClientRect().bottom;
   const content=header.querySelector('.file-summary-content').getBoundingClientRect(),actions=header.querySelector('.file-summary-actions').getBoundingClientRect();
   return {offset:preview.top-top,height:footer?.height??0,centered:Math.abs((preview.top+preview.bottom)-(top+bottom))<2,
     beside:preview.right<=content.left,right:Math.abs(actions.right-header.getBoundingClientRect().right)<1,
     sameRow:Math.abs((actions.top+actions.bottom)-(preview.top+preview.bottom))<2};})()`;
 const imageListStyles=new Map();
 for(const [tool,primary,adjacent,list] of [
   ['Converter','Convert file','Replace',false],['Sign PDF','Save','Edit',false],
   ['Images to PDF','Create PDF','Add images',true],['Merge PDF','Merge PDF','Add PDFs',true],
 ]){
  await run(`fixture.view(${JSON.stringify(tool)})`);
  await until("document.querySelector('h1').textContent==="+JSON.stringify(tool));
  for (const theme of ['light','dark']){
   await run(`document.documentElement.dataset.theme='${theme}';document.documentElement.removeAttribute('data-glass')`);
   const controls=await run(`(()=>{const main=document.querySelector('main'),container=main.querySelector('.file-container'),actions=container.querySelector('.file-summary-actions');
    const primary=[...actions.children].find(b=>b.textContent===${JSON.stringify(primary)});
    return {contained:main.scrollWidth<=main.clientWidth+1,adjacent:primary.nextElementSibling.textContent,
      enabled:!primary.disabled,color:getComputedStyle(primary).backgroundColor};})()`);
   assert.deepEqual(controls,{contained:true,adjacent,enabled:true,color:'rgb(66, 133, 244)'},tool+'/'+theme);
   const alignment=await run(measureHeader);
   assert.ok(alignment.centered&&alignment.beside&&alignment.right,JSON.stringify({tool,theme,alignment}));
   if(list){
    const layout=await run(`(()=>{const list=document.querySelector('.image-pdf-list'),style=getComputedStyle(list),row=getComputedStyle(list.querySelector('.file-summary'));
     const container=list.closest('.file-container'),divider=container.querySelector('.file-settings-section');
     return {unframed:style.borderTopWidth==='0px'&&style.backgroundColor==='rgba(0, 0, 0, 0)',
       divided:getComputedStyle(list.closest('.file-summary-footer')).borderTopWidth==='1px'&&getComputedStyle(divider).borderTopWidth==='1px',
       rounded:row.borderRadius===getComputedStyle(container).borderRadius&&parseFloat(row.borderRadius)>0,
       outlined:parseFloat(getComputedStyle(list.querySelector('button:nth-child(2)')).borderTopWidth)>0,
       spacing:[row.padding,row.gap,style.padding,style.gap,style.maxHeight,style.overflowY]};})()`);
    assert.ok(layout.unframed&&layout.divided&&layout.rounded&&layout.outlined,JSON.stringify({tool,theme,layout}));
    assert.equal(layout.spacing[0],'12px');
    if(tool==='Images to PDF')imageListStyles.set(theme,layout.spacing);
    else assert.deepEqual(layout.spacing,imageListStyles.get(theme));
   }
  }
  await run("document.documentElement.style.fontSize='100%'");
  await cdp('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false},sessionId);
  const wide=await run(measureHeader);
  assert.ok(wide.centered&&wide.beside&&wide.right&&wide.sameRow,JSON.stringify({tool,wide}));
  assert.deepEqual(await run(`(()=>{const card=document.querySelector('.file-container'),style=getComputedStyle(card);
   const title=card.querySelector('.selected-file-name'),subtitle=title.nextElementSibling;
   return [style.paddingLeft,style.paddingRight,subtitle.getBoundingClientRect().top-title.getBoundingClientRect().bottom];})()`),['24px','24px',0]);
  if(tool==='Converter'){
   assert.ok(await run(`(()=>{const heading=document.querySelector('#output-heading'),select=document.querySelector('#output-format');
    const [details,formats]=heading.parentElement.querySelectorAll('details');
    return heading.textContent==='Output'&&heading.closest('.file-container')&&
     select.getBoundingClientRect().top-heading.getBoundingClientRect().bottom===parseFloat(getComputedStyle(heading).marginBottom)&&
     parseFloat(getComputedStyle(heading).marginBottom)>0&&details.nextElementSibling===formats&&
     details.querySelector('summary').textContent==='Conversion details'&&formats.querySelector('summary').textContent==='Supported formats';})()`));
   assert.equal(await run(textEdge('.supported-formats summary')),await run(textEdge('#output-heading')));
   await run("document.querySelectorAll('.output-section summary').forEach(summary=>summary.click())");await wait();
   assert.ok(await run("[...document.querySelectorAll('.output-section details')].every(details=>details.open)"));
  }
  if(tool==='Images to PDF'){
   const alignedSelectors=['#pdf-options-heading','#image-page-defaults','[aria-labelledby="pdf-options-heading"] summary'];
   for(const value of ['letter','legal','image','custom','a4']){
    await choose('#pdf-page-size',value);
    const edge=await run(textEdge('label[for="pdf-page-size"]'));
    for(const selector of alignedSelectors)assert.equal(await run(textEdge(selector)),edge);
    assert.equal(await run(textEdge('#pdf-page-size')+"-parseFloat(getComputedStyle(document.querySelector('#pdf-page-size')).paddingLeft)"),edge-2);
    if(value==='custom'){
     for(const unit of ['in','cm','px']){
      await choose('#custom-unit',unit);
      assert.ok(await run(`['width','height','unit'${unit==='px'?",'dpi'":''}].every(id=>{
       const field=document.getElementById('custom-'+id), label=field.labels[0];
       const offset=field.matches('select')?2:0;
       return Math.abs(label.getBoundingClientRect().left+parseFloat(getComputedStyle(label).paddingLeft)-field.getBoundingClientRect().left-offset)<0.1;})`),unit);
     }
     await run('setInvalidCustomWidth()');await until("document.querySelector('#custom-width-error')");
     assert.equal(await run(textEdge('#custom-width-error')),edge);
    }
   }
   await run("document.querySelector('.file-settings-section summary').click()");
   await wait();
   const tall=await run(measureHeader);
   assert.ok(tall.height>wide.height&&tall.offset===wide.offset&&tall.centered,JSON.stringify({wide,tall}));
   assert.ok(await run(formEdges('[aria-labelledby="pdf-options-heading"]','label[for="pdf-page-size"]')));
  }
  await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false},sessionId);
  await run("document.documentElement.style.fontSize='200%'");
  if(list){
   await until("document.querySelectorAll('.image-pdf-list > li').length===100");
   assert.ok(await run(`(()=>{const list=document.querySelector('.image-pdf-list'),first=list.firstElementChild,last=list.lastElementChild;
     const main=document.querySelector('main'),before=main.scrollTop;list.scrollTop=list.scrollHeight;
     const reachedEnd=Math.abs(list.scrollHeight-list.clientHeight-list.scrollTop)<2;
     list.scrollTop=0;
     return list.scrollHeight>list.clientHeight&&list.scrollWidth<=list.clientWidth+1&&reachedEnd&&main.scrollTop===before&&
     first.querySelector('button').disabled&&last.querySelector('button:nth-child(2)').disabled&&Boolean(first.querySelector('button svg'));})()`),tool);
   await run("document.querySelector('.image-pdf-list li:first-child button:nth-child(2)').click()");
   await until("document.querySelector('.image-pdf-list li:first-child h3').textContent.startsWith('Document 2.')");
   await run("document.querySelector('.image-pdf-list li:nth-child(2) button:first-child').click()");
   await until("document.querySelector('.image-pdf-list li:first-child h3').textContent.startsWith('最終版')");
  }
 }
 await run("fixture.view('Converter')");await until("document.querySelector('h1').textContent==='Converter'");
 await cdp('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false},sessionId);
 await run("document.documentElement.style.fontSize='100%'");
 for(const [format,hasText] of [['png',true],['ico',true],['txt',true],['md',true],['html',true],['mp4',true],['mp3',true],['pdf',true],['pdf',false]]){
  await run(`selectConverterInput('${format}',${hasText})`);
  await until(`document.querySelector('.file-container h2').textContent.endsWith('.${format}')`);
  const options=await run("[...document.querySelector('#output-format').options].filter(o=>!o.disabled).map(o=>o.value)");
  assert.ok(options.length>0,format);
  if(format==='ico'){
   assert.deepEqual(options,['jpg','png','webp','bmp','tiff','ico']);
   const imageInputs=await run("[...document.querySelectorAll('.supported-formats dt')].find(term=>term.textContent==='Image').nextElementSibling.textContent");
   assert.ok(imageInputs.split(', ').includes('ICO'));
  }
  for(const option of options){
   await choose('#output-format',option);
   await run("document.querySelectorAll('.output-section details:not([open]) summary').forEach(summary=>summary.click())");
   assert.ok(await run(formEdges('.output-section','#output-heading')),`${format} to ${option}`);
  }
 }
 await run("fixture.view('Merge PDF')");await until("document.querySelector('h1').textContent==='Merge PDF'");
 await run("showFeatureResult('completed','Merge PDF',operationKey)");
 await until("document.querySelector('.feature-result h3')?.textContent==='Ordered report.pdf'");
 const resultCard="document.querySelector('.feature-result .job-card')";
 assert.equal(await run("document.querySelector('.feature-result h2').textContent"),'Merged PDF');
 assert.equal(await run("document.querySelector('.feature-result').nextElementSibling.className"),'converter');
 await until("document.querySelector('.file-container .button-primary').textContent==='Merge PDF again'");
 await run("window.originalOperation=operationKey;document.querySelector('.image-pdf-list li:first-child button:nth-child(2)').click()");
 await until("document.querySelector('.file-container .button-primary').textContent==='Merge PDF'");
 await run("showFeatureResult('completed','Merge PDF',originalOperation)");
 assert.equal(await run("document.querySelector('.file-container .button-primary').textContent"),'Merge PDF');
 assert.ok(await run(`${resultCard}.querySelector('.job-card-details').hidden`));
 await run("showFeatureResult('failed')");
 await until(`${resultCard}.querySelector('[role=alert]')?.textContent==='Choose a different destination.'`);
 assert.equal(await run("document.querySelector('.feature-result h2').textContent"),'PDF merge failed');
 assert.equal(await run("document.querySelectorAll('.feature-result .job-card').length"),1);
 for(const [tool,settings,primary,chooser] of [['Converter','#output-format','Convert file','Choose file'],['Images to PDF','#pdf-page-size','Create PDF','Choose images'],['Merge PDF','#merge-files-heading','Merge PDF','Choose PDFs']]){
  await run(`fixture.view(${JSON.stringify(tool)})`);
  await until("document.querySelector('h1').textContent==="+JSON.stringify(tool));
  await run("setFileCount(0)");
  await until("!document.querySelector('.file-summary-footer')");
  const actionLabels="[...document.querySelectorAll('.file-summary-actions > button')].map(button=>button.textContent)";
  assert.deepEqual(await run(actionLabels),[chooser],tool);
  if(tool==='Merge PDF')assert.ok(await run("!document.querySelector('#merge-options-heading')"));
  await run("setFileCount(1)");
  await until(`Boolean(document.querySelector(${JSON.stringify(settings)}))&&Boolean(document.querySelector('.file-summary-footer'))`);
  assert.equal((await run(actionLabels))[0],primary);
  assert.equal(await run("document.querySelector('.file-summary-actions .button-primary').disabled"),tool==='Merge PDF');
  if(tool==='Merge PDF')assert.ok(await run("Boolean(document.querySelector('.file-container .file-summary-footer #merge-options-heading'))"));
  await run("document.querySelector('.file-container button.button-icon').click()");
  await until("!document.querySelector('.file-summary-footer')");
  assert.deepEqual(await run(actionLabels),[chooser],tool);
  assert.ok(await run("document.querySelector('.file-container h2').textContent.startsWith('Choose or drop')"),tool);
  if(tool==='Merge PDF')assert.equal(await run(`${resultCard}.querySelector('[role=alert]').textContent`),'Choose a different destination.');
 }
 for(const [tool,button,heading,select,changed] of [
  ['Converter','Convert file','Converted file','#output-format','webp'],
  ['Images to PDF','Create PDF','Created PDF','#pdf-page-size','letter'],
 ]){
  await run(`fixture.view(${JSON.stringify(tool)})`);
  await until("document.querySelector('h1').textContent==="+JSON.stringify(tool));
  assert.ok(await run("!document.querySelector('.feature-result')"));
  await run(`showFeatureResult('completed',${JSON.stringify(tool)},operationKey)`);
  await until("document.querySelector('.file-container .button-primary').textContent==="+JSON.stringify(button+' again'));
  assert.equal(await run("document.querySelector('.feature-result h2').textContent"),heading);
  await run(`(()=>{const select=document.querySelector(${JSON.stringify(select)});select.value=${JSON.stringify(changed)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await until("document.querySelector('.file-container .button-primary').textContent==="+JSON.stringify(button));
 }
 await run("fixture.view('Sign PDF')");
 await until("document.querySelector('h1').textContent==='Sign PDF'");
 await run("showFeatureResult('completed','Sign PDF',operationKey)");
 assert.equal(await run("document.querySelector('.file-container .button-primary').textContent"),'Save');
 await run("setStaged(false)");
 await until("document.querySelector('.file-container .button-primary').textContent==='Sign PDF again'");
 assert.equal(await run("document.querySelector('.feature-result h2').textContent"),'Signed PDF');
 await run("setStaged(true)");
 await until("document.querySelector('.file-container .button-primary').textContent==='Save'");
 await run("fixture.view('Merge PDF')");
 await until("document.querySelector('h1').textContent==='Merge PDF'");
 await run("window.activeId=runFeatureJob('Merge PDF','active plan.pdf')");
 await until("document.querySelector('.feature-active h3')?.textContent==='active plan.pdf'");
 const activeCard="document.querySelector('.feature-active .job-card')";
 const progress=`${activeCard}.querySelector('[role=progressbar]')`;
 const aligned=`(()=>{const card=${resultCard}.getBoundingClientRect(),input=document.querySelector('.file-container').getBoundingClientRect();
  const cardStyle=getComputedStyle(${resultCard}),inputStyle=getComputedStyle(document.querySelector('.file-container'));
  return Math.abs(card.left-input.left)<1&&Math.abs(card.right-input.right)<1&&card.bottom<input.top&&
    cardStyle.paddingLeft===inputStyle.paddingLeft&&cardStyle.paddingRight===inputStyle.paddingRight;})()`;
 for(const [width,theme] of [[320,'light'],[1100,'dark']]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false},sessionId);
  await run(`document.documentElement.dataset.theme='${theme}'`);
  assert.ok(await run(aligned),theme);
  assert.equal(await run(thumbnailOffset(activeCard)),-2);
  assert.ok(await run('document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+1'),theme);
  await shot(`feature-active-${theme}`);
 }
 assert.equal(await run(`${activeCard}.querySelector('.queue-state,.history-disclosure')`),null);
 assert.deepEqual(await run(`[...${activeCard}.querySelectorAll('button')].map(button=>button.textContent)`),['Open output','Open folder','Cancel']);
 assert.equal(await run(`${activeCard}.querySelector('button:first-child').disabled`),true);
 await until(`!${activeCard}.querySelector('button:nth-child(2)').disabled`);
 await run(String.raw`featureWork.update({stage:'Preparing stages',percent:null,destination:'C:\\Staging\\temporary.pdf'})`);
 await run(`${activeCard}.querySelector('button:nth-child(2)').click()`);
 await until("fixture.calls.some(call=>call.cmd==='queue_destination_folder'&&call.args.open)");
 assert.deepEqual(await run("fixture.calls.findLast(call=>call.cmd==='queue_destination_folder'&&call.args.open).args"),{path:'C:\\Fixture\\active plan.pdf',open:true});
 assert.equal(await run(`${progress}.hasAttribute('aria-valuenow')`),false);
 const visual=`parseFloat(${progress}.firstElementChild.style.transform.slice(7))`;
 const firstVisual=await run(visual);
 await until(`${visual}>${firstVisual}`);
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
 await wait(300);const still=await run(visual);await wait(500);assert.equal(await run(visual),still);
 assert.equal(await run(`getComputedStyle(${progress}.firstElementChild).transitionDuration`),'0s');
 await run(String.raw`featureWork.update({stage:'Merging pages',percent:55,destination:'C:\\Fixture\\active plan.pdf'})`);
 await until(`${progress}.getAttribute('aria-valuenow')==='55'`);
 assert.ok(await run(`${progress}.nextElementSibling.matches('.queue-actions')`));
 assert.ok(await run(`!${activeCard}.textContent.includes('Merging pages')`));
 await cdp('Emulation.setEmulatedMedia',{features:[]},sessionId);
 await run("featureWork.complete()");
 await until("document.querySelector('.feature-result h3')?.textContent==='active plan.pdf'&&document.querySelector('.feature-result h2')?.textContent==='Merged PDF'");
 for(const [width,theme] of [[320,'light'],[1100,'dark']]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false},sessionId);
  await run(`document.documentElement.dataset.theme='${theme}'`);
  assert.ok(await run(aligned),theme);
  assert.equal(await run(thumbnailOffset(resultCard)),-2);
  assert.equal(await run(statusInset(resultCard)),2);
  const resultPreview=preview.replace(card,resultCard);
  const resultPosition=await run(resultPreview);
  await run(`${resultCard}.querySelector('.history-disclosure').click()`);await wait();
  const expandedPosition=await run(resultPreview);
  assert.ok(expandedPosition.every((value,index)=>Math.abs(value-resultPosition[index])<0.01),'thumbnail stays in place on expansion');
  await run(`${resultCard}.querySelector('.history-disclosure').click()`);await wait();
  await shot(`feature-result-${theme}`);
 }
 await run("window.cancelId=runFeatureJob('Merge PDF','cancel plan.pdf')");
 await until("document.querySelector('.feature-active h3')?.textContent==='cancel plan.pdf'");
 assert.equal(await run(`${activeCard}.querySelector('button:nth-child(2)').disabled`),true);
 await run(`${activeCard}.querySelector('.active-operation-cancel').click()`);
 await until("featureWork.signal.aborted&&queueState().find(j=>j.id===cancelId).status==='cancelling'");
 assert.equal(await run("queueState().find(j=>j.id===activeId).status"),'completed');
 await run("featureWork.fail()");
 await until("document.querySelector('.feature-result h3')?.textContent==='active plan.pdf'&&queueState().find(j=>j.id===cancelId).status==='cancelled'");
 await run("runFeatureJob('Merge PDF','failure plan.pdf')");
 await until("document.querySelector('.feature-active h3')?.textContent==='failure plan.pdf'");
 await run("featureWork.fail()");
 await until("document.querySelector('.feature-result h2')?.textContent==='PDF merge failed'");
 assert.equal(await run(`${resultCard}.querySelector('[role=alert]').textContent`),'Fixture output failed.');
 assert.equal(await run("document.querySelectorAll('.feature-result .job-card').length"),1);
 await run("fixture.view('Queue deletion');seedQueueRemoval('List only.ico',31)");
 const openRemoval=async (name,openFirst=false)=>{
  const job=`[...document.querySelectorAll('.job-card')].find(card=>card.querySelector('h3').textContent===${JSON.stringify(name)})`;
  await until(job);
  if(openFirst)await run(`${job}.querySelector('.queue-actions button').click()`);
  await run(`${job}.querySelector('[aria-label="Remove from Queue"]').click()`);
  await until("document.querySelector('dialog[open]')");
  return job;
 };
 const removeButton="document.querySelector('.removal-dialog-footer button:first-child')";
 const deleteButton="document.querySelector('.removal-dialog-footer button:last-child')";
 const pointerDelete=async()=>{
  const {x,y,hit}=await run(`(()=>{const button=${deleteButton},r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:!button.disabled&&button.contains(document.elementFromPoint(x,y))};})()`);
  assert.ok(hit,'The enabled Delete file button receives pointer input');
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1},sessionId);
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1},sessionId);
 };
 const keyboardDelete=async()=>{
  await run(`${removeButton}.focus()`);
  for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
  assert.ok(await run(`document.activeElement===${deleteButton}&&!${deleteButton}.disabled`));
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13},sessionId);
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
 };
 const listOnly=await openRemoval('List only.ico');
 await until(`!${deleteButton}.disabled`);
 assert.equal(await run("document.querySelector('.removal-output-list li').textContent"),'C:\\Fixture outputs\\List only.ico');
 await run(`${removeButton}.click()`);await until("!document.querySelector('dialog[open]')");
 assert.ok(await run(`!(${listOnly})&&fixture.fileExists(31)&&!fixture.calls.some(call=>call.cmd==='queue_delete_output')`));
 await run("seedQueueRemoval('Unverified.ico')");await openRemoval('Unverified.ico');
 assert.ok(await run(`${deleteButton}.disabled&&!${removeButton}.disabled`));
 await run(`${removeButton}.click()`);await until("!document.querySelector('dialog[open]')");
 await run("seedQueueRemoval('最終版_Accessible application icon (transparency retained).ico',32)");
 const recyclable=await openRemoval('最終版_Accessible application icon (transparency retained).ico',true);
 await until(`!${deleteButton}.disabled`);
 await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:800,deviceScaleFactor:1,mobile:false},sessionId);
 await run("document.documentElement.style.fontSize='200%';fixture.recycleFails=true");
 await wait();await pointerDelete();await until("document.querySelector('dialog [role=alert]')?.textContent.includes('Close the file')");
 assert.ok(await run(`Boolean(${recyclable})&&fixture.fileExists(32)`));
 assert.ok(await run("document.querySelector('.companion-dialog-content').scrollWidth<=document.querySelector('.companion-dialog-content').clientWidth+1"));
 await run('fixture.recycleFails=false');await keyboardDelete();await until("!document.querySelector('dialog[open]')");
 assert.ok(await run(`(()=>{const opened=fixture.calls.findLast(c=>c.cmd==='open_queue_output').args.path;
  return ['queue_removal_paths','queue_delete_output'].every(cmd=>fixture.calls.findLast(c=>c.cmd===cmd).args.output===opened);})()`));
 assert.ok(await run(`!(${recyclable})&&!fixture.fileExists(32)&&fixture.historyEnabled===false`));
 await run("fixture.view('Converter')");await until("document.querySelector('h1').textContent==='Converter'");
 assert.ok(await run("document.querySelector('.feature-result h2').textContent==='Converted file'&&!document.querySelector('.feature-result .queue-actions button:not(.history-disclosure)')"));
 await run("seedHistoryRemoval();fixture.view('History')");
 await until("document.querySelector('.job-card h3')?.textContent==='From History.ico'");
 await run(`${card}.querySelector('.queue-actions button').click()`);
 await run(`${card}.querySelector('[aria-label="Remove from History"]').click()`);
 await until(`${deleteButton}&&!${deleteButton}.disabled`);
 await run('fixture.recycleFails=true');await keyboardDelete();
 await until("document.querySelector('dialog [role=alert]')?.textContent.includes('Close the file')");
 assert.ok(await run("fixture.fileExists(33)&&document.querySelector('.job-card h3').textContent==='From History.ico'"));
 await run('fixture.recycleFails=false');await pointerDelete();await until("!document.querySelector('dialog[open]')");
 assert.ok(await run("['history_open','history_removal_paths','history_delete'].every(cmd=>fixture.calls.findLast(c=>c.cmd===cmd).args.id==='history-removal')"));
 assert.ok(await run("!fixture.fileExists(33)&&!document.querySelector('.job-card')"));
 await run("fixture.view('Queue deletion')");
 await until("[...document.querySelectorAll('.job-card h3')].some(h=>h.textContent==='From History.ico')");
 assert.ok(await run("[...document.querySelectorAll('.job-card')].find(card=>card.querySelector('h3').textContent==='From History.ico').querySelector('.queue-actions button').disabled"));
 for(const [mode,count] of [['demo',1],['empty',0],['one',1],['many',40]]){await load(mode);assert.equal(await run("document.querySelectorAll('.job-card').length"),count);if(mode==='many')assert.ok(await run("document.querySelector('.queue-pagination').textContent.includes('13')"));}
 await writeFile(path.join(out,'results.json'),JSON.stringify({titleFallback:true,thumbnailPositionStable:true,nestedInteraction:true,queueProgressStable:true,actions:true,hover:true,reducedMotion:true,responsive:true,contrast},null,2));
 console.log('History, Queue, feature results and file workflow layout checks passed; reports/screenshots: '+out);
}finally{ws?.close();child.kill();await server.close();}
