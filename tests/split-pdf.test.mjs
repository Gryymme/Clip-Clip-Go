import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import test from 'node:test';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {createServer} from 'vite';
import {splitFilename, splitPlan} from '../src/converter/splitPdfPlan.ts';

test('Split PDF plans every page or ordered ranges and names a single output', () => {
  assert.equal(splitPlan('everyPage', '', 500).count, 500);
  assert.equal(splitPlan('everyPage', '', 1).count, 1);
  const plan = splitPlan('pageRanges', ' 5–8, 4, 1 - 3, 4 ', 8);
  assert.deepEqual(plan.ranges, [{first:5,last:8},{first:4,last:4},{first:1,last:3},{first:4,last:4}]);
  assert.equal(splitFilename('Q3 年報.PDF', plan.first), 'Q3 年報-pages-5-8.pdf');
  assert.equal(splitFilename('Q3 年報.PDF', plan.ranges[1]), 'Q3 年報-page-4.pdf');
  assert.equal(splitPlan('pageRanges', Array.from({length:500}, (_, i) => i+1).join(','), 500).count, 500);
  assert.ok(splitFilename('📓'.repeat(125)+'.pdf', plan.first).length < 255);
});

test('Split PDF rejects malformed, reversed, out-of-range and oversized requests inline', () => {
  for (const [input, error] of [
    ['', /at least one/], ['1,,2', /Entry 2 must be a page number/], ['2,', /Entry 2/],
    ['1—3', /Entry 1 must be a page number/], ['1–2–3', /Entry 1 must be a page number/],
    ['一, 2', /Entry 1 must be a page number/], ['2, 4-3', /Entry 2 starts after/], ['0', /from 1 to 8/],
    ['7–9', /from 1 to 8/], ['99999999999999', /from 1 to 8/], ['1,'.repeat(501)+'1', /up to 500/],
    ['1'.repeat(8193), /too long/],
  ]) assert.match(splitPlan('pageRanges', input, 8).error, error, input.slice(0, 30));
  assert.match(splitPlan('everyPage', '', 0).error, /1–500/);
});

test('Split PDF submits one native job and retains results independently of History settings', async () => {
  const server = await fixtureServer();
  const {queue, featureResults, submitConversion} = await server.ssrLoadModule('/src/queue/session.ts');
  const {startSplitPdf} = await server.ssrLoadModule('/src/converter/native.ts');
  const {history} = await server.ssrLoadModule('/src/history/store.ts');
  const {filterHistory} = await server.ssrLoadModule('/src/history/model.ts');
  const source = String.raw`\\?\C:\選件\Quarterly.PDF`;
  const destination = String.raw`\\?\C:\Results\Quarterly-split`;
  const saved = [];
  const nativeCalls = [];
  let enabled = true;
  let job;
  let sequence = 0;
  const oldWindow = globalThis.window;
  const oldTauri = globalThis.isTauri;
  globalThis.isTauri = true;
  globalThis.window = {__TAURI_INTERNALS__: {async invoke(command, args) {
    nativeCalls.push([command, args]);
    if (command === 'start_split_pdf') {
      job = {id:++sequence, revision:0, phase:'running', message:'Prepared 0 of 2 PDFs…', percent:0, destination:null};
      return {...job};
    }
    if (command === 'get_conversion_status') return job;
    if (command === 'cancel_conversion') {
      assert.equal(args.id, job.id);
      job = {...job, revision:1, phase:'cancelled', message:'Conversion cancelled.'};
      return;
    }
    if (command === 'history_change') {
      if (args.change.action === 'enabled') enabled = args.change.enabled;
      if (enabled && args.change.action === 'append') saved.push(args.change.record);
      return {enabled, records:saved};
    }
    assert.fail(`Unexpected IPC command ${command}`);
  }}};
  const submit = settings => submitConversion('Split PDF', 'Quarterly.PDF', source, destination, settings,
    snapshot => startSplitPdf(source, destination, snapshot));
  const terminal = () => new Promise(done => queue.onTerminal(done));
  const request = {mode:'pageRanges', ranges:[{first:2,last:2},{first:1,last:2}], outputCount:2};
  try {
    const firstResult = terminal();
    const first = submit(request);
    assert.equal(first, submit(request));
    assert.equal(queue.getSnapshot().length, 1);
    assert.deepEqual(nativeCalls[0], ['start_split_pdf', {inputPath:source, outputPath:destination, settings:request}]);
    job = {...job, revision:1, phase:'succeeded', message:'Split PDFs saved and validated.', destination, publicationId:42};
    assert.equal((await firstResult).status, 'completed');
    await history.drain();
    assert.equal(nativeCalls.filter(([key]) => key === 'start_split_pdf').length, 1);
    assert.equal(nativeCalls.find(([key]) => key === 'history_change')[1].publicationId, 42);
    const [record] = filterHistory(history.getSnapshot().records, 'quarterly', 'Split PDF', 'completed');
    assert.equal(record.outputCount, 2);
    assert.equal(record.output, destination);

    await history.change({action:'enabled', enabled:false});
    const cancelled = terminal();
    queue.cancel(submit(request));
    assert.equal((await cancelled).status, 'cancelled');
    assert.equal(nativeCalls.filter(([key]) => key === 'cancel_conversion').length, 1);
    await history.drain();
    assert.equal(history.getSnapshot().records.length, 1);
    const cancelledRecord = nativeCalls.filter(([key, args]) => key === 'history_change' && args.change.action === 'append').at(-1)[1].change.record;
    assert.equal(cancelledRecord.output, null);
    assert.equal(cancelledRecord.outputCount, undefined);
    queue.clearFinished();
    assert.equal(featureResults.getSnapshot()['Split PDF'].status, 'cancelled');
  } finally {
    globalThis.window = oldWindow;
    globalThis.isTauri = oldTauri;
    await server.close();
  }
});

test('Split PDF cards handle empty, one-page, long Unicode, invalid and maximum-count selections', async () => {
  const server = await fixtureServer();
  try {
    const {default:SplitPdf} = await server.ssrLoadModule('/src/converter/SplitPdf.tsx');
    const {default:Shell} = await server.ssrLoadModule('/src/components/AppShell.tsx');
    const {FeatureResultCard} = await server.ssrLoadModule('/src/queue/FeatureResult.tsx');
    const {default:ActiveOperationCard} = await server.ssrLoadModule('/src/queue/ActiveOperationCard.tsx');
    const {QueueView} = await server.ssrLoadModule('/src/queue/JobList.tsx');
    const {default:RemoveDialog} = await server.ssrLoadModule('/src/history/RemoveDialog.tsx');
    const noop = () => {};
    const long = '2026_合併財務報告與附註_RegionalOperationsQuarterlyFinancialStatementsApprovedRevision12_ĐánhGiá.PDF';
    const example = {name:'Board review — revised.pdf', path:String.raw`C:\Files\Board review — revised.pdf`, sizeBytes:'8192', pages:8};
    const worst = {name:long, path:String.raw`\\?\UNC\server\LongProjectDirectoryName\${long}`, sizeBytes:'134217728', pages:500};
    const base = {working:null, locked:false, rangeTouched:true, setMode:noop, setRanges:noop, touchRanges:noop, fail:noop, choose:noop, remove:noop, start:noop};
    const fixtures = [
      ['Demo data', example, 'pageRanges', '1–3, 4, 5-8'],
      ['Worst case', worst, 'pageRanges', '1–500, 501'],
      ['Empty', null, 'everyPage', ''],
      ['One', {...example, name:'J.pdf', pages:1}, 'everyPage', ''],
      ['500 outputs', worst, 'everyPage', ''],
    ].map(([name,file,mode,ranges]) => {
      const plan = file ? splitPlan(mode, ranges, file.pages) : null;
      const body = render(h(Shell,{activePage:'Split PDF',onNavigate:noop}, h(SplitPdf,{controller:{...base,file,mode,ranges,plan}})));
      return [name,body];
    });
    const docs = Object.fromEntries(fixtures);
    assert.doesNotMatch(docs.Empty, /Split settings|file-summary-footer/);
    assert.match(docs.Empty, /button-primary[^>]*>Choose PDF/);
    assert.match(docs.One, />1 page</);
    assert.match(docs.One, /button-primary[^>]*>Split PDF<\/button><button[^>]*>Replace/);
    assert.match(docs['500 outputs'], /500 PDFs will be saved/);
    assert.match(docs['Demo data'], /aria-label="Learn more about split modes" aria-haspopup="dialog"/);
    assert.match(docs['Demo data'], /<option value="pageRanges" selected="">Page ranges/);
    assert.doesNotMatch(docs['500 outputs'], /Pages to split/);
    assert.match(docs['Worst case'], /Entry 2 must use page numbers from 1 to 500/);
    assert.match(docs['Worst case'], /button-primary[^>]*disabled=""[^>]*>Split PDF/);
    assert.match(docs['Worst case'], /aria-invalid="true"/);

    const entry = {id:'split',type:'Split PDF',title:long,source:worst.path,destination:'C:\\Results\\Quarterly-split',outputCount:500,status:'completed',stage:'Output saved and validated.',percent:null};
    const view = (entry, historyMode) => render(h(QueueView,{entries:[entry],historyMode,open:noop,cancel:noop,move:noop,remove:noop,clear:noop}));
    for (const html of [render(h(FeatureResultCard,{entry})), view(entry,false), view(entry,true)]) {
      assert.match(html, /500 PDFs created/);
      assert.match(html, /Open folder/);
      assert.doesNotMatch(html, /Open output/);
    }
    assert.match(render(h(FeatureResultCard,{entry:{...entry,outputCount:1}})), /Open output/);
    const progress = render(h(ActiveOperationCard,{entry:{...entry,status:'running',stage:'Prepared 1 of 500 PDFs…'},cancel:noop}));
    assert.match(progress, /role="progressbar"/);
    assert.match(progress, /Prepared 1 of 500 PDFs/);
    assert.match(progress, />Cancel</);
    assert.doesNotMatch(progress, /Open output/);
    assert.match(render(h(RemoveDialog,{paths:['first.pdf','second.pdf'],canDelete:true,multiple:true,onClosed:noop,removeFromList:noop,deleteFile:noop})), /Delete files/);

    if (process.env.CLIPCLIPGO_SPLIT_LAYOUT === '1') await checkLayout(fixtures);
  } finally { await server.close(); }
});

function fixtureServer() {
  return createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
}

async function checkLayout(fixtures) {
  const root = resolve('.engine-cache/ui-check');
  await mkdir(root, {recursive:true});
  const css = (await readFile('src/styles.css','utf8')).replaceAll('/fonts/','../../public/fonts/');
  const preview = resolve(root, 'split-pdf.html');
  const data = JSON.stringify(Object.fromEntries(fixtures)).replaceAll('<','\\u003c');
  await writeFile(preview, `<!doctype html><meta charset="utf-8"><title>Split PDF layout fixtures</title>
    <label>Dataset <select id="dataset"></select></label>
    <label>Theme <select id="theme"><option>dark</option><option>light</option></select></label>
    <label>Width <select id="width"><option>1100</option><option>320</option><option>640</option><option>2560</option></select></label>
    <label><input id="large" type="checkbox">200% text</label>
    <div id="fixtures"></div><pre id="result"></pre>
    <script>
    const states=${data}, css=${JSON.stringify(css)}, target=document.querySelector('#fixtures');
    const [dataset,theme,width,large]=['dataset','theme','width','large'].map(id=>document.getElementById(id));
    Object.keys(states).forEach(name=>dataset.add(new Option(name)));
    const params=new URLSearchParams(location.search);
    function frame(name, theme, width, large) {
      const node=document.createElement('iframe');
      node.title='Split PDF '+name; node.width=width; node.height=740;
      node.srcdoc='<!doctype html><html data-theme="'+theme+'"><meta charset="utf-8"><style>'+css+(large?':root{font-size:200%}':'')+'</style><div id="root">'+states[name]+'</div>';
      return node;
    }
    if(params.has('verify')) {
      const measurements=[];
      for (const name of Object.keys(states)) for(const theme of ['dark','light']) for(const width of [320,640,1100,2560]) for(const large of [false,true]) {
        const node=frame(name,theme,width,large);
        measurements.push(new Promise(resolve=>node.onload=async()=>{
          const doc=node.contentDocument;
          await doc.fonts.ready;
          const card=doc.querySelector('.file-container'), bounds=card.getBoundingClientRect();
          const invalid=[...card.querySelectorAll('.file-preview, button, select:not([hidden]), input, .selected-file-name')].find(el=>{
            const rect=el.getBoundingClientRect();
            return rect.left<bounds.left-1 || rect.right>bounds.right+1 || rect.width<=0;
          });
          const fields=card.querySelector('.split-fields'), mode=fields?.querySelector('select'), range=fields?.querySelector('input');
          const modeLabel=mode?.labels[0], rangeLabel=range?.labels[0];
          const modeBox=mode?.getBoundingClientRect(), rangeBox=range?.getBoundingClientRect();
          const columns=fields&&getComputedStyle(fields).gridTemplateColumns.split(' ').length;
          const misaligned=mode&&(Math.abs(modeLabel.getBoundingClientRect().left-modeBox.left-2)>0.1
            || (range&&(Math.abs(rangeLabel.getBoundingClientRect().left-rangeBox.left-2)>0.1
              || (columns===2 ? rangeBox.left<=modeBox.right || Math.abs(rangeBox.top-modeBox.top)>0.1 : rangeBox.top<=modeBox.bottom))));
          resolve(invalid||misaligned?[name,theme,width,large,invalid?.textContent||invalid?.tagName||'field alignment']:null);
        }));
        target.append(node);
      }
      Promise.all(measurements).then(results=>document.querySelector('#result').textContent=JSON.stringify({cases:results.length,failures:results.filter(Boolean)}));
    } else {
      dataset.value=params.get('data')||dataset.value; theme.value=params.get('theme')||theme.value;
      width.value=params.get('width')||width.value; large.checked=params.get('large')==='true';
      function show(){target.replaceChildren(frame(dataset.value,theme.value,width.value,large.checked));history.replaceState(null,'','?'+new URLSearchParams({data:dataset.value,theme:theme.value,width:width.value,large:large.checked}));}
      [dataset,theme,width,large].forEach(control=>control.onchange=show); show();
    }
    </script>`);
  const profile = await mkdtemp(resolve(root, 'split-pdf-chrome-'));
  const chrome = process.env.SHELL_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const {stdout} = await promisify(execFile)(chrome, ['--headless=new','--no-sandbox','--disable-gpu','--disable-extensions',
    '--allow-file-access-from-files','--disable-background-networking','--no-first-run','--no-proxy-server',`--user-data-dir=${profile}`,
    '--dump-dom','--virtual-time-budget=6000',`${pathToFileURL(preview)}?verify`], {windowsHide:true,timeout:30000,maxBuffer:16*1024*1024});
  const result = stdout.match(/<pre id="result">(\{[^<]+})<\/pre>/)?.[1];
  assert.ok(result, 'Headless fixture did not finish measuring');
  assert.deepEqual(JSON.parse(result), {cases:80, failures:[]});
}
