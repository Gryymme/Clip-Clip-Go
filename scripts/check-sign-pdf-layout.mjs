
import {build, createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const server = await createServer({appType:'custom', server:{middlewareMode:true, hmr:false, ws:false, watch:null}, optimizeDeps:{noDiscovery:true, include:[]}});
try {
  const {SignPdfPage} = await server.ssrLoadModule('/src/sign-pdf/SignPdfPage.tsx');
  const {EditorWorkspace} = await server.ssrLoadModule('/src/sign-pdf/SignPdfEditor.tsx');
  const {default:Toolbar} = await server.ssrLoadModule('/src/sign-pdf/TextToolbar.tsx');
  const {default:CloseDialog} = await server.ssrLoadModule('/src/sign-pdf/SignCloseDialog.tsx');
  const {default:SignatureDialog, SignatureUploadPanel, SignatureUploadActions, BackgroundRemovalHelp} = await server.ssrLoadModule('/src/sign-pdf/CreateSignatureDialog.tsx');
  const {default:SavedSignatures, DeleteSavedSignatureDialog} = await server.ssrLoadModule('/src/sign-pdf/SavedSignatures.tsx');
  const {SignatureBox, SignatureToolbar} = await server.ssrLoadModule('/src/sign-pdf/SignatureBox.tsx');
  const {PdfDrawingControls, PdfDrawingLayer} = await server.ssrLoadModule('/src/sign-pdf/DrawOnPdf.tsx');
  const {highlighterColors} = await server.ssrLoadModule('/src/sign-pdf/drawingModel.ts');
  const {brushArt} = await server.ssrLoadModule('/src/sign-pdf/brushArt.ts');
  const {queue, submitSignPdfExport} = await server.ssrLoadModule('/src/queue/session.ts');
  const {FeatureResultCard} = await server.ssrLoadModule('/src/queue/FeatureResult.tsx');
  const {textDefaults} = await server.ssrLoadModule('/src/sign-pdf/model.ts');
  const noop = () => {};
  const selection = {file:null, working:null, error:'', choose:noop, remove:noop, open:noop, setError:noop, exportPdf:noop,
    draft:{staged:false,editorOpen:false,exporting:false}};
  const filename = 'Đặng_審査_<review>_' + 'ApprovedRevision'.repeat(12) + '.pdf';
  const file = {name:filename, path:'C:\\Fixtures\\' + filename, sizeBytes:'134217728', pages:500};
  const rect = {width:320, height:365};
  const fonts = ['Arial','Arial Bold','Arial Italic','Arial Bold Italic'].map(local => ({local, ascent:.905, descent:.212}));
  const doc = {name:'Demo.pdf', pages:[rect, {width:365, height:240}], signed:false, fonts, boxes:[], signatures:[], signatureAssets:[], drawings:[]};
  const dialog = render(h(CloseDialog, {pending:false, error:'', fromMain:false, onClosed:noop, stage:noop, discard:noop}));
  const toolbar = render(h(Toolbar, {box:{...textDefaults,id:1, page:0,x:25,y:40,bold:true,italic:true}, scroll:{current:null},
    change:noop, remove:noop, disabled:false}));
  const signature = render(h(SignatureDialog, {onClosed:noop}));
  const asset = {id:1,width:640,height:11,isImage:true,initialWeight:-3};
  const item = {assetId:asset.id,page:0,x:0,y:3,width:120,weight:0,ink:'black',angle:37,id:1,asset};
  const testInk = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path d="M10 24 Q28 4 44 25T90 28" fill="none" stroke="#2c74cf" stroke-width="4"/></svg>').toString('base64');
  const cards = Array.from({length:24}, (_,index) => ({key:{slot:index + 1,token:String(index)},preview:testInk}));
  const savedList = render(h(SavedSignatures,{library:{listing:{cards,skipped:1}},selected:cards[9].key,
    disabled:false,onSelect:noop,reload:noop,onDelete:noop}));
  const deleteDialog = render(h(DeleteSavedSignatureDialog,{signature:cards[0].key,onClosed:noop}));
  const uploadPanelProps = {pending:false,dropArea:{current:null},dropOver:false,upload:noop,invalidDrop:noop};
  const uploadPanel = render(h(SignatureUploadPanel,uploadPanelProps));
  const uploaded = render(h(SignatureUploadPanel,{...uploadPanelProps,image:{id:1,preview:testInk,issue:null}}));
  const uploadActions = render(h(SignatureUploadActions,{sensitivity:'faint',pending:false,adjust:noop,help:noop,replace:noop}));
  const removalHelp = render(h(BackgroundRemovalHelp,{onClosed:noop}));
  const signatureToolbar = render(h(SignatureToolbar,{item,scroll:{current:null},disabled:false,change:noop,changeInk:noop,remove:noop}));
  const signatureBox = render(h(SignatureBox,{item,page:rect,scale:0.66,preview:{},selected:true,disabled:false,select:noop,change:noop,retry:noop}));
  const brushMock = {brush:'highlighter',thickness:28,ink:{hue:20,saturation:1,value:0.9},limit:0,canUndo:true,canRedo:false,highlightColor:8,textOnly:true};
  const drawTools = render(h(PdfDrawingControls,{draw:brushMock,disabled:false}));
  const markerTools = render(h(PdfDrawingControls,{draw:{...brushMock,brush:'marker',thickness:4.5},disabled:false}));
  const penTools = render(h(PdfDrawingControls,{draw:{...brushMock,brush:'pen',thickness:1.5,ink:{hue:120,saturation:1,value:0.5}},disabled:false}));
  const inkFixture = {
    page:0,brush:'highlighter',thickness:28,color:[238,173,12],
    points:[{x:20,y:10},{x:120,y:10},{x:10,y:76},{x:120,y:76}],breaks:[2],
  };
  const drawInk = render(h(PdfDrawingLayer,{page:rect,index:0,strokes:[inkFixture],draw:brushMock,enabled:true,textLines:[]}));
  for (const brush of ['pen','marker','highlighter']) {
    const draw = {...brushMock,brush};
    const selectedBrush = render(h(PdfDrawingControls,{draw,disabled:false}));
    const layer = render(h(PdfDrawingLayer,{page:rect,index:0,strokes:[],draw,enabled:true,textLines:[]}));
    const image = selectedBrush.match(/<img alt="" src="([^"]+)"/)?.[1];
    assert.ok(image && layer.includes(image),brush + ' cursor and selector use the same art');
    assert.ok(layer.includes(brushArt[brush].hotspot.join(' ') + ', crosshair'));
  }
  const upload = render(h(SignPdfPage, {selection}));
  const selected = render(h('div', null,h(SignPdfPage, {selection:{...selection, file}}),h('ul',null,
    h(FeatureResultCard,{entry:{id:'replacement',type:'Sign PDF',title:file.name,status:'failed',stage:'Replacement PDF is encrypted.',percent:null,destination:'',source:file.path}}))));
  const staged = render(h(SignPdfPage, {selection:{...selection, file, draft:{...selection.draft,staged:true}}}));
  const demo = render(h(EditorWorkspace, {doc, onCloseRequest:{current:noop}}));
  const worst = render(h(EditorWorkspace, {doc:{...doc, name:filename, signed:true,
    boxes:[{...textDefaults,page:499,x:5,y:15,bold:true,italic:true,sizePx:26,text:'Mélanie\nSecond line'}],
    signatureAssets:[asset],signatures:[{assetId:asset.id,page:499,x:0,y:3,width:120,weight:0,ink:'black',angle:37}],
    pages:Array.from({length:500}, (_,i) => i === 0 ? {width:14400,height:240} : rect)}, onCloseRequest:{current:noop}}));

  assert.match(upload, /Upload PDF/);
  assert.match(selected, /Sign PDF/);
  assert.match(selected, /Replace/);
  assert.match(selected, /&lt;review&gt;/);
  assert.match(selected, /role="alert"/);
  assert.equal((worst.match(/data-sign-page=/g) ?? []).length, 500);
  assert.doesNotMatch(worst, /<img/);
  assert.match(worst, /may invalidate/);
  assert.match(demo, /class="button button-quiet sign-tool" aria-pressed="false"><svg.*<span>Draw<\/span>/);
  for (const tools of [markerTools,penTools]) {
    assert.match(tools, /role="slider" aria-label="Ink color"/);
    const parts = ['pdf-brush-trigger','pdf-draw-wheel','class="pdf-brightness"','class="pdf-thickness-sample"','aria-label="Brush thickness"'];
    assert.ok(parts.every((part,index) => !index || tools.indexOf(part) > tools.indexOf(parts[index-1])));
    assert.doesNotMatch(tools, /Text only highlight/);
  }
  assert.match(markerTools, /--brightness-end:rgb\(255,85,0\);--brightness-thumb:rgb\(230,76,0\)/);
  assert.match(markerTools, /stroke-width="6" vector-effect="non-scaling-stroke" stroke-linecap="round"/);
  assert.match(penTools, /stroke="rgb\(0,128,0\)" stroke-width="2"/);
  assert.match(drawTools, /id="pdf-brush-current">Highlighter<\/span>/);
  assert.doesNotMatch(drawTools, /aria-label="Brightness"|pdf-draw-wheel/);
  assert.match(drawTools, /aria-label="Brush thickness" aria-valuetext="28 PDF points"/);
  assert.match(drawTools, /class="pdf-thickness-sample"[^>]*>.*stroke="rgb\(255,85,120\)"[^>]*stroke-linecap="butt"[^>]*stroke-opacity="0.32"/);
  assert.match(drawTools, /Text only highlight<\/span><input type="checkbox" role="switch" checked=""/);
  assert.equal(highlighterColors.length,10);
  for (const {name} of highlighterColors) assert.ok(drawTools.includes('aria-label="' + name + '"'));
  assert.doesNotMatch(drawTools, />Ink color<|>Brightness<|>Thickness</);
  assert.match(drawTools, /Redo drawing \(Ctrl\+Shift\+Z\)" disabled=""/);
  assert.match(drawInk, /d="M20 10L120 10M10 76L120 76"/);
  assert.match(drawInk, /stroke="rgb\(238,173,12\)" stroke-width="28" stroke-opacity="0.32" stroke-linecap="butt"/);
  assert.equal((drawInk.match(/<path /g) ?? []).length,1);
  assert.match(demo, /aria-haspopup="dialog"[^>]*><svg.*Add Signature<\/span>/);
  assert.match(worst, /aria-label="Signature on page 500"/);
  assert.match(worst, /aria-label="Current page"[^>]*>.*<span>of 500<\/span>/);
  assert.match(demo, /Add Signature<\/span><\/button><button[^>]*><svg.*<span>Eraser<\/span>/);
  assert.equal((signature.match(/role="tab"/g) ?? []).length, 3);
  assert.ok(signature.indexOf('id="signature-tab-saved"') < signature.indexOf('id="signature-tab-draw"'));
  assert.match(signature, /role="tab"[^>]+aria-selected="true"[^>]*>.*Saved<\/button>/);
  assert.match(signature, /role="tab"[^>]+aria-selected="false"[^>]*>.*Draw<\/button>/);
  assert.match(signature, /--signature-tab:0/);
  assert.match(signature, /class="signature-dialog-body"/);
  assert.equal((savedList.match(/class="signature-saved-card"/g) ?? []).length,24);
  assert.match(savedList, /aria-pressed="true"/);
  assert.match(savedList, /protected records were kept/);
  assert.equal((savedList.match(/aria-label="Delete Saved signature \d+"/g) ?? []).length,24);
  assert.match(savedList, /Saved signature 1<\/span><\/button><div class="signature-saved-actions"><button[^>]*aria-label="Rename Saved signature 1"[^]*?aria-label="Delete Saved signature 1"/);
  assert.match(deleteDialog, /<dialog class="companion-dialog" aria-label="Delete saved signature"/);
  assert.match(deleteDialog, /autofocus=""[^>]*>Cancel<\/button>/);
  assert.match(deleteDialog, /button-destructive[^>]*>Delete<\/button>/);
  assert.match(signature, /role="tab"[^>]+aria-selected="false"[^>]*>.*Upload image<\/button>/);
  assert.match(signature, /aria-label="Close Create signature"/);
  assert.match(signature, /class="button button-primary" disabled="">Use signature<\/button>/);
  assert.match(signature, /<button[^>]+>Upload image<\/button><p class="field-help">Or drop images here\. Choose a still image up to 8 MiB, one million pixels and 2,048 pixels per side\./);
  assert.match(signature, /class="sr-only" role="status" aria-atomic="true"/);
  assert.match(signature, /class="signature-upload-notice" popover="manual" aria-hidden="true">File not supported/);
  assert.doesNotMatch(signature, />Type<|>Cancel</);
  assert.match(uploaded, /signature-image-pad[^>]*><img class="signature-upload-preview"[^>]*><span>Signature preview<\/span>.*>Replace image<\/button>/);
  assert.match(uploadActions, /Background removal<\/label><button[^>]*aria-label="Learn more about background removal".*<\/button><select[^>]*>.*value="faint" selected=""/);
  assert.match(removalHelp, /<dialog class="companion-dialog" aria-label="Background removal".*<dt><strong>Keep faint ink<\/strong><\/dt>.*<dt><strong>Standard<\/strong><\/dt>.*<dt><strong>Clean edges<\/strong><\/dt>/);
  assert.doesNotMatch(uploaded, /Or drop images here|>Upload image<\/button>|Background removal/);
  for (const label of ['Black','Blue','Red','Green','Undo stroke','Redo stroke']) {
    assert.ok(signature.includes('aria-label="' + label + '"'), label);
  }
  assert.match(signature, />Clear<\/button>/);
  assert.doesNotMatch(signatureToolbar, /aria-label="Thin signature strokes"/);
  assert.doesNotMatch(signature, /aria-label="White"/);
  assert.match(signatureToolbar, /aria-label="Reset signature style" title="Reset signature style"/);
  assert.match(toolbar, /aria-label="Reset text style" title="Reset text style"/);
  assert.match(uploaded, /Signature stroke weight/);
  assert.match(signature, /class="signature-draw-style">.*class="signature-colors"[^]*class="signature-draw-weight"><input type="range" aria-label="Signature stroke weight" min="-8" max="8"/);
  assert.match(signature, /class="signature-width-sample"[^>]*><path data-black-sample="true" d="M5 15 C[^"]*"[^>]*stroke-width="3.3"/);
  assert.match(signatureToolbar, /aria-label="Stroke weight"[^>]*aria-expanded="false"/);
  assert.match(signatureToolbar, /aria-label="Signature ink color"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(signatureToolbar, /Original color|aria-label="White"/);
  assert.equal((signatureBox.match(/aria-label="Resize signature from /g) ?? []).length, 4);
  assert.match(signatureBox, /height:1[.]36125px;rotate:37deg/);
  assert.equal((signatureBox.match(/aria-label="Rotate signature from /g) ?? []).length,4);
  assert.doesNotMatch(signatureToolbar, /aria-label="Rotate signature/);
  assert.match(signatureBox, /class="signature-rotation-handle sign-tool-button" aria-label="Rotate signature"/);
  assert.match(deleteDialog, /class="signature-delete-confirm"/);
  assert.match(dialog, /aria-label="Close Save your PDF edits\?"/);
  assert.match(dialog, /Do not save<\/button>.*Save and close/);
  assert.doesNotMatch(dialog, />Cancel<|>Discard</);
  assert.match(staged, /Save<\/button><button[^>]*>Edit<\/button><button[^>]*aria-label="Remove selected PDF"/);
  assert.match(demo, /<main class="sign-editor"><header class="sign-document-bar">/);
  assert.match(worst, /font-weight:700;font-style:italic/);
  assert.match(toolbar, /aria-label="Bold"[^>]*aria-pressed="true"/);
  assert.match(toolbar, /aria-label="Italic"[^>]*aria-pressed="true"/);
  assert.match(toolbar, /M12 5h8M4 19h8M16 5 8 19/);
  assert.doesNotMatch(toolbar, /Move textbox/);
  for (const label of ['Decrease font size', 'Increase font size', 'Text color', 'Text spacing', 'Delete textbox']) {
    assert.ok(toolbar.includes('aria-label="' + label + '"'), label);
  }
  const appCss = await readFile('src/styles.css','utf8');
  const editorCss = await readFile('src/sign-pdf/editor.css','utf8');
  const signatureCss = await readFile('src/sign-pdf/signature.css','utf8');
  const workspace = await readFile('src/sign-pdf/SignPdfEditor.tsx','utf8');
  assert.match(workspace, /className="sign-text-grip" aria-label="Move textbox"/);
  assert.match(workspace, /const hitPage = event.target instanceof HTMLImageElement && event.target.parentElement === event.currentTarget/);
  const signatureControls = await readFile('src/sign-pdf/SignatureBox.tsx','utf8');
  assert.match(signatureControls, /function start[^\n]+\n\s*event.stopPropagation\(\)/);
  assert.match(signatureControls, /onClick=\{event => event.stopPropagation\(\)\}/);
  assert.match(signatureCss, /\.sign-text-grip[\s\S]*cursor: grab/);
  assert.match(signatureCss, /\.signature-pad \{[^}]*background: #f3f3f3/);
  assert.match(signatureCss, /\.signature-method-box \{[^}]*border: 1px dashed/);
  assert.match(signatureCss, /block-size: min\(34rem, calc\(100dvh - 2rem\)\)/);
  assert.match(signatureCss, /grid-template-rows: auto minmax\(0, 1fr\) auto/);
  assert.match(signatureCss, /scrollbar-gutter: stable both-edges/);
  assert.match(signatureCss, /translateX\(calc\(var\(--signature-tab\) \* \(100% \+ var\(--tab-gap\)\)\)\)/);
  assert.match(signatureCss, /\.setup-dialog-heading,\s*\.signature-create-actions \{[^}]*scrollbar-gutter: stable both-edges/);
  assert.match(signatureCss, /\.companion-dialog:has\(\.signature-delete-confirm\) > \.companion-dialog-content \{[^}]*padding-inline: var\(--space-4\)/);
  assert.match(signatureCss, /\.signature-rotation-handle \{[^}]*inset: calc\(100% \+ 28px\) auto auto 50%/);
  assert.match(signatureCss, /\.signature-tabs-inset, \.signature-dialog-body \{[^}]*scrollbar-gutter: stable both-edges/);
  assert.match(signatureCss, /\.signature-saved-cards \{[^}]*padding: var\(--space-1\) 0/);
  assert.match(signatureCss, /\.signature-saved-item:is\(:hover, :focus-within, \[data-editing="true"\]\) \.signature-saved-actions/);
  assert.match(signatureCss, /@media \(any-pointer: coarse\) \{\s*\.signature-saved-actions/);
  assert.match(signatureCss, /\.signature-upload-preview \{[^}]*object-fit: contain/);
  assert.match(signatureCss, /\.signature-pad, \.signature-upload-area \{[^}]*inline-size: 100%[^}]*block-size: var\(--signature-canvas-height\)/);
  assert.match(signatureCss, /\.signature-create-actions \{[^}]*display: flex[^}]*align-items: center/);
  assert.match(editorCss, /linear-gradient\(to right, #000, var\(--brightness-end\)\)/);
  assert.match(editorCss, /background: var\(--brightness-thumb\)/);
  assert.match(signatureCss, /\.signature-draw-actions button:nth-child\(2\) \.icon \{ translate: 0 1px/);
  assert.match(signatureCss, /prefers-reduced-motion: reduce/);
  assert.match(editorCss, /\.sign-editor \{[^}]*inline-size: 100%[^}]*scrollbar-gutter: auto/);
  assert.match(editorCss, /\.sign-document-bar \{[^}]*padding-inline: var\(--space-5\)/);
  assert.match(workspace, /field-help sign-tool-tip/);
  assert.match(workspace, /event.altKey && event.key === 'F10'/);
  assert.doesNotMatch(workspace, /Press Alt\+F10 from a textbox/);
  for (const rule of ['overflow-wrap: anywhere', 'minmax(0, 1fr)', 'overflow: auto', 'prefers-reduced-motion']) {
    assert.ok(editorCss.includes(rule), rule);
  }
  assert.match(editorCss, /grid-column: 1 \/ -1/);
  assert.match(editorCss, /add-text-cursor\.svg'\) 15 15, text/);
  for (const name of ['Converter', 'ImagesToPdf', 'MergePdf']) {
    const source = await readFile('src/converter/' + name + '.tsx', 'utf8');
    assert.match(source, /<RemoveButton\b/);
  }
  const savedWindow = globalThis.window;
  try {
    const calls = [];
    let outcome = 'cancel';
    globalThis.window = {__TAURI_INTERNALS__:{invoke:async (command, args) => {
      calls.push(command);
      if (command === 'prepare_sign_pdf_export') return outcome === 'cancel' ? null
        : {ticket:outcome === 'success' ? 2 : 1,name:file.name,source:file.path,destination:'C:\\Fixtures\\edited.pdf'};
      if (command === 'run_sign_pdf_save') {
        if (args.ticket === 1) throw 'Output exists';
        return {destination:'C:\\Fixtures\\edited.pdf',publicationId:15};
      }
      if (command === 'cancel_sign_pdf_save') return;
      assert.fail(command);
    }}};
    assert.equal(await submitSignPdfExport(), null);
    assert.equal(queue.getSnapshot().length, 0);
    for (const result of ['failed','completed']) {
      outcome = result === 'failed' ? 'fail' : 'success';
      const id = await submitSignPdfExport();
      let entry;
      for (let n = 0; n < 30; n++) {
        entry = queue.getSnapshot().find(item => item.id === id);
        if (entry.status === result) break;
        await new Promise(setImmediate);
      }
      assert.equal(entry.status, result);
      assert.equal(entry.type, 'Sign PDF');
    }
    assert.equal(calls.filter(cmd => cmd === 'run_sign_pdf_save').length, 2);
  } finally {
    if (savedWindow === undefined) delete globalThis.window; else globalThis.window = savedWindow;
  }
  const css = appCss.replaceAll('/fonts/', '../../public/fonts/') + editorCss + signatureCss;
  function signatureFixture(tab, markup=signature) {
    let html = markup.replace('<dialog ', '<dialog open ').replace('--signature-tab:0','--signature-tab:' + ['saved','draw','upload'].indexOf(tab));
    for (const name of ['saved','draw','upload']) {
      html = html.replace(new RegExp('(id="signature-' + name + '" role="tabpanel"[^>]*?)(?: hidden="")?>'),
        '$1' + (name === tab ? '' : ' hidden=""') + '>');
      html = html.replace(new RegExp('(id="signature-tab-' + name + '"[^>]*?aria-selected=")[^"]+(" tabindex=")[^"]+'),
        (_match, before, middle) => before + String(tab === name) + middle + (tab === name ? '0' : '-1'));
    }
    if (tab !== 'saved') html = html.replace('>Use signature<','>Create<');
    return '<main class="sign-editor">' + html + '</main>';
  }
  const withPreview = signature.replace(uploadPanel,uploaded).replace('class="signature-create-actions" data-upload="false">',
    'class="signature-create-actions" data-upload="true">' + uploadActions);
  assert.match(withPreview, /class="signature-upload-preview"/);
  const cases = [['Demo data',demo], ['Worst case',worst], ['Upload',upload], ['Selected with error',selected], ['Staged draft',staged], ['Close prompt',dialog.replace('<dialog ', '<dialog open ')], ['Textbox controls',toolbar], ['Create signature', signatureFixture('saved')],
    ['24 saved signatures', signatureFixture('saved',signature.replace(/<div class="signature-saved">.*?<\/div>/,savedList))],
    ['Draw signature', signatureFixture('draw')], ['Upload prompt', signatureFixture('upload')],
    ['Uploaded preview', signatureFixture('upload',withPreview)],
    ['Background removal help',signatureFixture('upload',withPreview).replace('</main>',removalHelp.replace('<dialog ', '<dialog open ') + '</main>')],
    ['Delete saved signature', signatureFixture('saved').replace('</main>',deleteDialog.replace('<dialog ', '<dialog open ') + '</main>')],
    ['Signature controls',signatureToolbar],
    ['Drawing controls with thin sidebar', '<aside class="sign-tools" style="width:150px">' + drawTools + '</aside>'],
    ['Marker controls', '<aside class="sign-tools" style="width:170px">' + markerTools + '</aside>'],
    ['Pen controls', '<aside class="sign-tools" style="width:170px">' + penTools + '</aside>'],
    ['Highlighter self-crossing', '<section class="sign-page" style="width:320px;height:365px">' + drawInk + '</section>']];
  const data = JSON.stringify(cases).replaceAll('<','\\u003c');
  const output = '<!doctype html><meta charset="utf-8"><title>Sign PDF test fixtures</title>' +
    '<style>body{font:14px system-ui;background:#252525;color:white}label{margin:8px}iframe{display:block;border:1px solid #888}</style>' +
    '<label>Dataset <select id="data">' + cases.map(([key]) => '<option>' + key + '</option>').join('') + '</select></label>' +
    '<label>Width <select id="width"><option>1100</option><option>540</option><option>320</option><option>2560</option></select></label>' +
    '<label>Height <select id="height"><option>600</option><option>400</option></select></label>' +
    '<label>Theme <select id="theme"><option>dark</option><option>light</option></select></label><label><input id="large" type="checkbox">200% text</label>' +
    '<iframe height="600" title="Sign PDF fixture"></iframe><script>const fixtures=new Map(' + data + ');' +
    'const frame=document.querySelector("iframe"),data=document.querySelector("#data"),width=document.querySelector("#width"),theme=document.querySelector("#theme"),large=document.querySelector("#large"),height=document.querySelector("#height");' +
    'function show(){frame.width=width.value;frame.height=height.value;frame.srcdoc=' + JSON.stringify('<!doctype html><meta charset="utf-8"><style>' + css + '.sign-text-toolbar{position:relative;visibility:visible} </style>') +
    '+"<style>:root{font-size:"+(large.checked?"200%":"100%")+"}</style><body><div id=root>"+fixtures.get(data.value)+"</div><script>document.documentElement.dataset.theme="+JSON.stringify(theme.value)+"<"+"/script>"}data.onchange=width.onchange=theme.onchange=large.onchange=height.onchange=show;show();</script>';
  await mkdir('.engine-cache/ui-check',{recursive:true});
  await writeFile('.engine-cache/ui-check/sign-pdf.html',output);
  if (process.argv.includes('--measure')) {
    const frameMarkup = [signatureFixture('saved'),signatureFixture('draw'),signatureFixture('upload'),signatureFixture('upload',withPreview)];
    const measure = async (markup,width,height,theme) => {
      const frame = Object.assign(document.createElement('iframe'),{width,height});
      const loaded = new Promise(resolve => { frame.onload = resolve; });
      frame.srcdoc = '<!doctype html><html data-theme="' + theme + '"><meta charset="utf-8"><style>' + css + '</style><div id="root">' + markup + '</div>';
      document.body.append(frame);
      await loaded;
      const doc = frame.contentDocument;
      await doc.fonts.ready;
      const node = selector => doc.querySelector(selector);
      const bounds = element => {
        const {x,y,width,height} = element.getBoundingClientRect();
        return [x,y,width,height];
      };
      const dialog = node('dialog');
      const body = node('.signature-dialog-body');
      const box = node('[role="tabpanel"]:not([hidden]) :is(.signature-pad, .signature-upload-area)');
      const footer = node('.signature-create-actions');
      const group = node('[role="tabpanel"]:not([hidden]) .signature-upload-box, .signature-draw-panel:not([hidden])');
      return {
        dialog:bounds(dialog), tabs:bounds(node('.signature-tabs')), box:box && bounds(box), group:group && bounds(group), footer:bounds(footer),
        panelOverflow:body.scrollHeight - body.clientHeight,
        actions:Array.from(footer.children).map(bounds),
        image:node('.signature-upload-preview') && bounds(node('.signature-upload-preview')),
        imageBackground:node('.signature-upload-preview') && frame.contentWindow.getComputedStyle(node('.signature-upload-preview')).backgroundColor,
        uploadStyle:node('.signature-upload-box .signature-draw-style') && bounds(node('.signature-upload-box .signature-draw-style')),
        uploadWeight:node('.signature-upload-box .signature-draw-weight') && bounds(node('.signature-upload-box .signature-draw-weight')),
        originalColor:node('.signature-original-color') && bounds(node('.signature-original-color')),
      };
    };
    const url = new URL('../.engine-cache/ui-check/sign-pdf-measure.html',import.meta.url);
    const runtime = await build({configFile:false,logLevel:'silent',oxc:{jsx:{development:false}},
      define:{'process.env.NODE_ENV':'"production"'},build:{write:false,lib:{
      entry:fileURLToPath(new URL('../tests/sign-draw-runtime.tsx',import.meta.url)),name:'SignPdfDrawFixture',formats:['iife'],
    }}});
    const [bundle] = [runtime].flat();
    const runtimeScript = bundle.output.find(entry => entry.type === 'chunk').code.replaceAll('</script','<\\/script');
    await writeFile(url,'<!doctype html><meta charset="utf-8"><body><pre id="measurements"></pre><script>' +
      'const css=' + JSON.stringify(css).replaceAll('<','\\u003c') + ';const markup=' + JSON.stringify(frameMarkup).replaceAll('<','\\u003c') +
      ';window.fixtureEditorCss=css;const measure=' + measure.toString() + ';Promise.all([[540,400,"light"],[1100,600,"dark"]].map(async ([w,h,t])=>Promise.all(markup.map(m=>measure(m,w,h,t))))).then(result=>{document.querySelector("pre").textContent=JSON.stringify(result)});</script><script>' + runtimeScript + '</script>');
    const chrome = process.env.POPUP_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    const {mkdtemp} = await import('node:fs/promises');
    const profile = await mkdtemp(fileURLToPath(new URL('../.engine-cache/ui-check/chrome-sign-',import.meta.url)));
    const {stdout} = await promisify(execFile)(chrome,[
      '--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check',
      '--allow-file-access-from-files','--dump-dom','--virtual-time-budget=6000','--user-data-dir=' + profile,url.href,
    ],{timeout:30000,windowsHide:true,maxBuffer:4*1024*1024});
    const results = JSON.parse(stdout.match(/<pre id="measurements">([^<]+)<\/pre>/)?.[1] ?? 'null');
    assert.ok(results,'Headless Chromium did not return signature dialog measurements');
    assert.equal(stdout.match(/<body data-draw-runtime="([^"]*)"/)?.[1],'passed','Mounted Draw controls and synthetic pointer gestures');
    for (const [saved,draw,prompt,ready] of results) {
      for (const pane of [draw,prompt,ready]) {
        assert.deepEqual(pane.dialog,saved.dialog);
        assert.deepEqual(pane.footer,saved.footer);
        assert.equal(pane.panelOverflow,0);
        assert.equal(pane.group[0],pane.tabs[0]);
        assert.equal(pane.group[2],pane.tabs[2]);
        assert.equal(pane.box[0],draw.box[0]);
        assert.ok(pane.box[0] > pane.group[0]);
        assert.deepEqual(pane.group,draw.group);
        if (pane !== prompt) assert.deepEqual(pane.box,draw.box);
      }
      assert.equal(ready.imageBackground,'rgb(255, 255, 255)');
      assert.ok(ready.originalColor[1]+ready.originalColor[3] <= ready.uploadStyle[1]+ready.uploadStyle[3]);
      assert.ok(ready.uploadWeight[1]+ready.uploadWeight[3] <= ready.uploadStyle[1]+ready.uploadStyle[3]);
      assert.ok(ready.originalColor[0]+ready.originalColor[2] <= ready.uploadWeight[0]);
      assert.equal(ready.actions.length,2);
      assert.ok(ready.actions.every(([x,y,w,h],index) => y === ready.actions[0][1] && h === ready.actions[0][3] &&
        (!index || x >= ready.actions[index-1][0]+ready.actions[index-1][2])));
      assert.ok(ready.actions[1][0]+ready.actions[1][2] <= ready.group[0]+ready.group[2]);
      assert.ok(ready.image[0] >= ready.box[0] && ready.image[0]+ready.image[2] <= ready.group[0]+ready.group[2]);
      assert.ok(ready.image[1] >= ready.box[1] && ready.image[1]+ready.image[3] <= ready.box[1]+ready.box[3]);
    }
    console.log('Chromium measured aligned boxes, matching dialog frames, and a one-row upload footer at 540×400 and 1100×600.');
    console.log('Mounted controls verified rename containment and its name limit, sidebar mode clearing, drawn signature color and reset, and editor regressions.');
  }
  console.log('Sign PDF layout and Queue handoff checks passed for upload, staged edits, errors, 500 pages, toolbar, signature dialog and close controls. Fixture includes theme, width and text-size controls.');
} finally {
  await server.close();
}
