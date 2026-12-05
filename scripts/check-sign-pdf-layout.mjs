
import {createServer} from 'vite';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const server = await createServer({appType:'custom', server:{middlewareMode:true, hmr:false, ws:false}, optimizeDeps:{noDiscovery:true, include:[]}});
try {
  const {SignPdfPage} = await server.ssrLoadModule('/src/sign-pdf/SignPdfPage.tsx');
  const {EditorWorkspace} = await server.ssrLoadModule('/src/sign-pdf/SignPdfEditor.tsx');
  const {default:Toolbar} = await server.ssrLoadModule('/src/sign-pdf/TextToolbar.tsx');
  const {default:CloseDialog} = await server.ssrLoadModule('/src/sign-pdf/SignCloseDialog.tsx');
  const {default:SignatureDialog, SignatureUploadPanel} = await server.ssrLoadModule('/src/sign-pdf/CreateSignatureDialog.tsx');
  const {default:SavedSignatures, DeleteSavedSignatureDialog} = await server.ssrLoadModule('/src/sign-pdf/SavedSignatures.tsx');
  const {SignatureBox, SignatureToolbar} = await server.ssrLoadModule('/src/sign-pdf/SignatureBox.tsx');
  const {queue, submitSignPdfExport} = await server.ssrLoadModule('/src/queue/session.ts');
  const {textDefaults} = await server.ssrLoadModule('/src/sign-pdf/model.ts');
  const noop = () => {};
  const selection = {file:null, working:null, error:'', choose:noop, remove:noop, open:noop, setError:noop, exportPdf:noop,
    draft:{staged:false,editorOpen:false,exporting:false}};
  const filename = 'Đặng_審査_<review>_' + 'ApprovedRevision'.repeat(12) + '.pdf';
  const file = {name:filename, path:'C:\\Fixtures\\' + filename, sizeBytes:'134217728', pages:500};
  const rect = {width:320, height:365};
  const fonts = ['Arial','Arial Bold','Arial Italic','Arial Bold Italic'].map(local => ({local, ascent:.905, descent:.212}));
  const doc = {name:'Demo.pdf', pages:[rect, {width:365, height:240}], signed:false, fonts, boxes:[], signatures:[], signatureAssets:[]};
  const dialog = render(h(CloseDialog, {pending:false, error:'', fromMain:false, onClosed:noop, stage:noop, discard:noop}));
  const toolbar = render(h(Toolbar, {box:{...textDefaults,id:1, page:0,x:25,y:40,bold:true,italic:true}, scroll:{current:null},
    change:noop, remove:noop, disabled:false}));
  const signature = render(h(SignatureDialog, {onClosed:noop}));
  const asset = {id:1,width:640,height:11,isImage:true};
  const item = {assetId:asset.id,page:0,x:0,y:3,width:120,weight:0,ink:'black',angle:37,id:1,asset};
  const testInk = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path d="M10 24 Q28 4 44 25T90 28" fill="none" stroke="#2c74cf" stroke-width="4"/></svg>').toString('base64');
  const cards = Array.from({length:24}, (_,index) => ({key:{slot:index + 1,token:String(index)},preview:testInk}));
  const savedList = render(h(SavedSignatures,{library:{listing:{cards,skipped:1}},selected:cards[9].key,
    disabled:false,onSelect:noop,reload:noop,onDelete:noop}));
  const deleteDialog = render(h(DeleteSavedSignatureDialog,{signature:cards[0].key,onClosed:noop}));
  const uploadPanelProps = {sensitivity:'standard',pending:false,dropArea:{current:null},dropOver:false,upload:noop,adjust:noop,invalidDrop:noop};
  const uploadPanel = render(h(SignatureUploadPanel,uploadPanelProps));
  const uploaded = render(h(SignatureUploadPanel,{...uploadPanelProps,sensitivity:'faint',image:{id:1,preview:testInk,issue:null}}));
  const signatureToolbar = render(h(SignatureToolbar,{item,scroll:{current:null},disabled:false,change:noop,changeInk:noop,rotate:noop,remove:noop}));
  const signatureBox = render(h(SignatureBox,{item,page:rect,scale:0.66,preview:{},selected:true,disabled:false,select:noop,change:noop,retry:noop}));
  const upload = render(h(SignPdfPage, {selection}));
  const selected = render(h(SignPdfPage, {selection:{...selection, file, error:'Replacement PDF is encrypted.'}}));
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
  assert.match(demo, /disabled=""[^>]*>.*Draw/);
  assert.match(demo, /aria-haspopup="dialog"><svg.*Add Signature<\/span>/);
  assert.match(worst, /aria-label="Signature on page 500"/);
  assert.equal((signature.match(/role="tab"/g) ?? []).length, 3);
  assert.ok(signature.indexOf('id="signature-tab-saved"') < signature.indexOf('id="signature-tab-draw"'));
  assert.match(signature, /role="tab"[^>]+aria-selected="true"[^>]*>.*Saved<\/button>/);
  assert.match(signature, /role="tab"[^>]+aria-selected="false"[^>]*>.*Draw<\/button>/);
  assert.match(signature, /--signature-tab:0/);
  assert.match(signature, /class="signature-dialog-body"/);
  assert.equal((savedList.match(/class="signature-saved-card"/g) ?? []).length,24);
  assert.match(savedList, /aria-pressed="true"/);
  assert.match(savedList, /protected records were kept/);
  assert.equal((savedList.match(/aria-label="Delete saved signature \d+"/g) ?? []).length,24);
  assert.match(savedList, /Saved signature 1<\/button><button[^>]*aria-label="Delete saved signature 1"/);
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
  assert.match(uploaded, /signature-upload-area[^>]*><img class="signature-upload-preview"[^>]*><\/div><div class="signature-upload-controls"><label.*<\/label><button[^>]*>Replace image/);
  assert.match(uploaded, /value="faint" selected=""/);
  assert.doesNotMatch(uploaded, /Or drop images here|>Upload image<\/button>/);
  for (const label of ['Black','Blue','Red','Green','Undo stroke','Redo stroke']) {
    assert.ok(signature.includes('aria-label="' + label + '"'), label);
  }
  assert.match(signature, />Clear<\/button>/);
  assert.match(signatureToolbar, /aria-label="Decrease stroke weight" disabled=""/);
  assert.match(signatureToolbar, /aria-label="Stroke weight"[^>]*>Original/);
  assert.match(signatureToolbar, /aria-label="Black"[^>]*aria-pressed="true"/);
  assert.match(signatureToolbar, />Original color<\/button>/);
  assert.equal((signatureBox.match(/aria-label="Resize signature from /g) ?? []).length, 4);
  assert.match(signatureBox, /height:1[.]36125px;rotate:37deg/);
  assert.equal((signatureBox.match(/aria-label="Rotate signature from /g) ?? []).length,4);
  assert.match(signatureToolbar, /aria-label="Rotate signature counterclockwise 15 degrees"/);
  assert.match(signatureToolbar, /aria-label="Rotate signature clockwise 15 degrees"/);
  assert.match(dialog, /aria-label="Close Save your PDF edits\?"/);
  assert.match(dialog, /Do not save<\/button>.*Save and close/);
  assert.doesNotMatch(dialog, />Cancel<|>Discard</);
  assert.match(staged, /Edit PDF/);
  assert.match(staged, /Save PDF/);
  assert.match(staged, /class="button button-secondary button-destructive button-file-remove"[^>]*>Remove/);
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
  assert.match(signatureCss, /\.signature-upload-area \{[^}]*border: 1px dashed/);
  assert.match(signatureCss, /block-size: min\(34rem, calc\(100dvh - 2rem\)\)/);
  assert.match(signatureCss, /grid-template-rows: auto minmax\(0, 1fr\) auto/);
  assert.match(signatureCss, /scrollbar-gutter: stable both-edges/);
  assert.match(signatureCss, /translateX\(calc\(var\(--signature-tab\) \* \(100% \+ var\(--tab-gap\)\)\)\)/);
  assert.match(signatureCss, /\.signature-tabs-inset, \.signature-dialog-body \{[^}]*scrollbar-gutter: stable both-edges/);
  assert.match(signatureCss, /\.signature-saved-cards \{[^}]*padding: var\(--space-1\) 0/);
  assert.match(signatureCss, /\.signature-saved-item:is\(:hover, :focus-within\) \.signature-saved-delete/);
  assert.match(signatureCss, /@media \(any-pointer: coarse\) \{\s*\.signature-saved-delete/);
  assert.match(signatureCss, /\.signature-upload-preview \{[^}]*object-fit: contain/);
  assert.match(signatureCss, /\.signature-upload-controls \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.match(signatureCss, /\.signature-draw-actions button:nth-child\(2\) \.icon \{ translate: 0 1px/);
  assert.match(signatureCss, /prefers-reduced-motion: reduce/);
  assert.match(editorCss, /\.sign-editor \{[^}]*inline-size: 100%[^}]*scrollbar-gutter: auto/);
  assert.match(editorCss, /\.sign-document-bar \{[^}]*padding-inline-start: var\(--space-5\)/);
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
    const removal = source.split('\n').find(line => line.includes('>Remove</button>'));
    assert.match(removal ?? '', /button-secondary button-destructive button-file-remove/);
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
        return 'C:\\Fixtures\\edited.pdf';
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
  const withPreview = signature.replace(uploadPanel,uploaded);
  assert.match(withPreview, /class="signature-upload-preview"/);
  const cases = [['Demo data',demo], ['Worst case',worst], ['Upload',upload], ['Selected with error',selected], ['Staged draft',staged], ['Close prompt',dialog.replace('<dialog ', '<dialog open ')], ['Textbox controls',toolbar], ['Create signature', signatureFixture('saved')],
    ['24 saved signatures', signatureFixture('saved',signature.replace(/<div class="signature-saved">.*?<\/div>/,savedList))],
    ['Draw signature', signatureFixture('draw')], ['Upload prompt', signatureFixture('upload')],
    ['Uploaded preview', signatureFixture('upload',withPreview)],
    ['Delete saved signature', signatureFixture('saved').replace('</main>',deleteDialog.replace('<dialog ', '<dialog open ') + '</main>')],
    ['Signature controls',signatureToolbar]];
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
  console.log('Sign PDF layout and Queue handoff checks passed for upload, staged edits, errors, 500 pages, toolbar, signature dialog and close controls. Fixture includes theme, width and text-size controls.');
} finally {
  await server.close();
}
