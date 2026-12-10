import {useState} from 'react';
import {EditorWorkspace} from '../src/sign-pdf/SignPdfEditor';
import SavedSignatures, {useSavedSignatures} from '../src/sign-pdf/SavedSignatures';
import CreateSignatureDialog from '../src/sign-pdf/CreateSignatureDialog';
import TextToolbar from '../src/sign-pdf/TextToolbar';
import {SignatureToolbar} from '../src/sign-pdf/SignatureBox';
import {textDefaults, type DocumentInfo, type TextBox} from '../src/sign-pdf/model';
import {signaturePadRadius, type Signature} from '../src/sign-pdf/signatureModel';
import signatureCss from '../src/sign-pdf/signature.css?inline';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {PdfDrawingControls, PdfDrawingLayer, usePdfDrawing} from '../src/sign-pdf/DrawOnPdf';
import {highlighterColors, rgbFromInk} from '../src/sign-pdf/drawingModel';

const page = {width:200,height:180};
const lines = [30,48].map(y => ({start:{x:12,y},end:{x:160,y},halfHeight:5}));
const host = document.createElement('div');
document.body.append(host);
const root = createRoot(host);

function Fixture() {
  const draw = usePdfDrawing([]);
  return <>
    <PdfDrawingControls draw={draw} disabled={draw.isDrawing} />
    <div id="text-page" style={{width:page.width * 1.75}}>
      <PdfDrawingLayer page={page} index={0} strokes={draw.strokes.filter(stroke => stroke.page === 0)}
        textLines={lines} draw={draw} enabled />
    </div>
    <div id="scan-page" style={{width:page.width * .75}}>
      <PdfDrawingLayer page={page} index={1} strokes={draw.strokes.filter(stroke => stroke.page === 1)}
        textLines={[]} draw={draw} enabled />
    </div>
  </>;
}

function select<T extends Element>(selector:string) {
  const node = host.querySelector<T>(selector);
  if (!node) throw Error('Missing element ' + selector);
  return node;
}
function equal(actual:unknown,expected:unknown) {
  if (actual !== expected) throw Error(JSON.stringify({expected,actual}));
}
function click(selector:string) { flushSync(() => select<HTMLElement>(selector).click()); }
function range(label:string,value:number,prefix='') {
  const input = select<HTMLInputElement>(prefix + 'input[aria-label="' + label + '"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,String(value));
  flushSync(() => input.dispatchEvent(new Event('input',{bubbles:true})));
}
const sample = () => select<SVGPathElement>('.pdf-thickness-sample path');
const paths = (id:string) => Array.from(host.querySelectorAll(id + ' .pdf-ink-layer path'),path => path.getAttribute('d')).join(';');

function step(id:string,type:string,x:number,y:number) {
  const layer = select<SVGSVGElement>(id + ' .pdf-ink-layer');
  const rect = layer.getBoundingClientRect();
  // Synthetic pointers have no native capture, but use the same React handlers.
  layer.setPointerCapture = () => {};
  flushSync(() => layer.dispatchEvent(new PointerEvent(type,{
    bubbles:true,isPrimary:true,pointerId:1,pointerType:'mouse',button:0,buttons:type === 'pointerup' ? 0 : 1,
    clientX:rect.left+x*rect.width/page.width,clientY:rect.top+y*rect.height/page.height,
  })));
}
function gesture(id:string, points:[number,number][]) {
  points.forEach(([x,y],index) => step(id,index === 0 ? 'pointerdown' : index === points.length - 1 ? 'pointerup' : 'pointermove',x,y));
}
function checkBrushDismissal() {
  const trigger = select<HTMLButtonElement>('.pdf-brush-trigger');
  const outside = select<HTMLButtonElement>('button[title="Undo drawing (Ctrl+Z)"]');
  const expanded = () => trigger.getAttribute('aria-expanded');
  const pointerDown = (element: HTMLElement) => flushSync(() => element.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, button:0})));
  const key = (pressed: string) => flushSync(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', {bubbles:true, cancelable:true, key:pressed})));
  const unknownFocus = () => flushSync(() => document.activeElement!.dispatchEvent(new FocusEvent('focusout', {bubbles:true, relatedTarget:null})));

  click('.pdf-brush-trigger');
  equal(expanded(), 'true');
  // Replay a focus handoff without a related target between pointerdown and click.
  pointerDown(trigger);
  unknownFocus();
  equal(expanded(), 'true');
  click('.pdf-brush-trigger');
  equal(expanded(), 'false');
  click('.pdf-brush-trigger');
  unknownFocus();
  equal(expanded(), 'true');
  pointerDown(outside);
  equal(expanded(), 'false');
  outside.click();
  equal(expanded(), 'false');

  trigger.focus();
  key('ArrowDown');
  equal(document.activeElement?.getAttribute('role'), 'option');
  key('End');
  equal(document.activeElement?.textContent, 'Highlighter');
  key('Home');
  equal(document.activeElement, select('[role="option"]'));
  key('ArrowUp');
  equal(document.activeElement?.textContent, 'Highlighter');
  key('Escape');
  equal(expanded(), 'false');
  equal(document.activeElement, trigger);
  click('.pdf-brush-trigger');
  select<HTMLInputElement>('input[aria-label="Brush thickness"]').focus();
  flushSync(() => {});
  equal(expanded(), 'false');
}
function run() {
  flushSync(() => root.render(<Fixture />));
  checkBrushDismissal();
  const wheel = select<HTMLElement>('.pdf-draw-wheel');
  flushSync(() => wheel.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
  range('Brightness',32);
  range('Brush thickness',9);
  const marker = rgbFromInk({hue:216,saturation:.73,value:.32}).join(',');
  equal(sample().getAttribute('stroke'),'rgb(' + marker + ')');
  equal(sample().getAttribute('stroke-width'),'12');

  click('.pdf-brush-trigger');
  const highlighter = [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(option => option.textContent === 'Highlighter')!;
  flushSync(() => highlighter.click());
  equal(select('.pdf-brush-trigger').getAttribute('aria-expanded'), 'false');
  equal(document.activeElement, select('.pdf-brush-trigger'));
  for (const {name,color} of highlighterColors) {
    click('button[aria-label="' + name + '"]');
    equal(select('button[aria-label="' + name + '"]').getAttribute('aria-pressed'),'true');
    equal(sample().getAttribute('stroke'),'rgb(' + color.join(',') + ')');
  }
  range('Brush thickness',15);
  equal(sample().getAttribute('stroke-width'),'20');
  equal(sample().getAttribute('stroke-linecap'),'butt');
  equal(sample().getAttribute('stroke-opacity'),'0.32');
  click('input[role="switch"]');

  gesture('#text-page',[[35,30],[105,30],[110,48],[140,67],[65,48]]);
  equal(paths('#text-page'),'M35 30L65 30');
  gesture('#text-page',[[100,48],[85,30],[60,30]]);
  equal(paths('#text-page'),'M35 30L65 30;M100 48L60 48');
  click('button[title="Undo drawing (Ctrl+Z)"]');
  equal(paths('#text-page'),'M35 30L65 30');
  click('button[title="Redo drawing (Ctrl+Shift+Z)"]');
  equal(paths('#text-page'),'M35 30L65 30;M100 48L60 48');

  for (const event of ['pointercancel','lostpointercapture']) {
    step('#text-page','pointerdown',30,30);
    step('#text-page','pointermove',120,48);
    step('#text-page',event,120,48);
    equal(paths('#text-page'),'M35 30L65 30;M100 48L60 48');
  }
  gesture('#scan-page',[[20,70],[40,85],[60,70]]);
  equal(paths('#scan-page'),'');
  click('input[role="switch"]');
  gesture('#scan-page',[[20,70],[40,85],[60,70]]);
  equal(paths('#scan-page'),'M20 70L40 85L60 70');
}

function checkSignaturePad() {
  const stylesheet = document.createElement('style');
  stylesheet.textContent = signatureCss;
  document.head.append(stylesheet);
  flushSync(() => root.render(<CreateSignatureDialog onClosed={() => {}} />));
  click('#signature-tab-draw');
  const weight = select<HTMLInputElement>('.signature-draw-weight input');
  const preview = select<SVGPathElement>('.signature-width-sample path');
  equal(weight.disabled,false);
  equal(host.querySelector('#signature-draw button[aria-label="White"]'),null);
  const pad = select<SVGSVGElement>('.signature-pad svg');
  const rect = pad.getBoundingClientRect();
  pad.setPointerCapture = () => {};
  for (const value of [-8,8]) {
    range('Signature stroke weight',value);
    const width = signaturePadRadius(value) * 2;
    const visualWidth = () => Number.parseFloat(getComputedStyle(preview).strokeWidth) * preview.getScreenCTM()!.a;
    const expected = width * pad.getScreenCTM()!.a;
    const near = (a:number,b:number) => equal(Math.abs(a-b) < 0.001,true);
    near(visualWidth(),expected);
    for (const [type,x] of [['pointerdown',.25],['pointerup',.75]] as const) {
      flushSync(() => pad.dispatchEvent(new PointerEvent(type,{
        bubbles:true,isPrimary:true,pointerId:1,button:0,clientX:rect.left + rect.width*x,clientY:rect.top + rect.height/2,
      })));
    }
    const ink = select<SVGPolylineElement>('.signature-pad polyline');
    near(Number(ink.getAttribute('stroke-width')) * pad.getScreenCTM()!.a,visualWidth());
    for (const selector of ['[aria-label="Undo stroke"]','[aria-label="Redo stroke"]']) {
      click(selector);
      near(visualWidth(),expected);
    }
    if (value === -8) {
      flushSync(() => [...host.querySelectorAll<HTMLButtonElement>('#signature-draw button')].find(button => button.textContent === 'Clear')!.click());
      near(visualWidth(),expected);
    }
  }
  const ink = select<SVGPolylineElement>('.signature-pad polyline');

  for (const [theme,color] of [['light','rgb(0, 0, 0)'],['dark','rgb(255, 255, 255)']]) {
    document.documentElement.style.colorScheme = theme;
    equal(getComputedStyle(preview).stroke,color);
    equal(getComputedStyle(ink).stroke,'rgb(0, 0, 0)');
    equal(getComputedStyle(preview.ownerSVGElement!).backgroundColor,'rgba(0, 0, 0, 0)');
  }
}

const asset = {id:1,width:120,height:40,isImage:true,initialWeight:3};
const stagedSignature:Signature = {id:1,asset,assetId:1,page:0,x:15,y:25,width:85,angle:75,weight:-8,ink:'red'};
const stagedText:TextBox = {...textDefaults,id:2,page:0,x:20,y:45,text:'Review text',color:'white',sizePx:72,bold:true,italic:true,spacingPx:1.25};
function Toolboxes({initial=stagedSignature}:{initial?:Signature}) {
  const [item,setItem] = useState<Signature>(() => JSON.parse(JSON.stringify(initial)));
  const [box,setBox] = useState<TextBox>(() => JSON.parse(JSON.stringify(stagedText)));
  return <>
    <SignatureToolbar item={item} scroll={{current:null}} change={patch => setItem({...item,...patch})}
      disabled={false} remove={() => {}} />
    <TextToolbar box={box} scroll={{current:null}} change={patch => setBox({...box,...patch})} disabled={false} remove={() => {}} />
    <output id="draft-state">{JSON.stringify({item,box})}</output>
  </>;
}
function checkToolboxes() {
  flushSync(() => root.render(<Toolboxes />));
  const signature = '.signature-toolbar ';
  const palette = signature + '[role="group"][aria-label="Signature ink colors"] ';
  equal(host.querySelector(signature + 'output'),null);
  click(signature + 'button[aria-label="Stroke weight"]');
  equal(select(signature + 'output').textContent,'-8');
  equal(host.querySelector(palette + 'button'),null);
  click(signature + 'button[aria-label="Signature ink color"]');
  click(palette + 'button[aria-label="White"]');
  equal(select(palette + 'button[aria-label="White"]').getAttribute('aria-pressed'),'true');
  click(palette + 'button:last-child');
  equal(select(palette + 'button:last-child').getAttribute('aria-pressed'),'true');
  click(signature + 'button[aria-label="Reset signature style"]');
  equal(select(palette + 'button[aria-label="Black"]').getAttribute('aria-pressed'),'true');
  click(signature + 'button[aria-label="Stroke weight"]');
  equal(select(signature + 'output').textContent,'0');
  click('button[aria-label="Text color"]');
  equal(select('[aria-label="Text colors"] button[aria-label="White"]').getAttribute('aria-pressed'),'true');
  click('button[aria-label="Reset text style"]');
  const restored = JSON.parse(select('#draft-state').textContent!);
  equal(JSON.stringify(restored.item),JSON.stringify({...stagedSignature,angle:0,weight:0,ink:'black'}));
  equal(JSON.stringify(restored.box),JSON.stringify({...stagedText,color:'black',sizePx:16}));
  const drawn:Signature = {...stagedSignature,asset:{...asset,isImage:false,initialInk:'red'},ink:null};
  flushSync(() => root.render(<Toolboxes key="drawn" initial={drawn} />));
  const swatch = () => select<HTMLElement>(signature + 'button[aria-label="Signature ink color"] .sign-color-sample').style.backgroundColor;
  equal(swatch(),'rgb(197, 37, 23)');
  click(signature + 'button[aria-label="Signature ink color"]');
  click(palette + 'button[aria-label="Green"]');
  equal(JSON.parse(select('#draft-state').textContent!).item.ink,'green');
  equal(swatch(),'rgb(34, 123, 33)');
  click(signature + 'button[aria-label="Reset signature style"]');
  equal(JSON.parse(select('#draft-state').textContent!).item.ink,null);
  equal(swatch(),'rgb(197, 37, 23)');
}

async function checkUploadEdits() {
  flushSync(() => root.render(<CreateSignatureDialog onClosed={() => {}} />));
  click('#signature-tab-upload');
  const mock = window as unknown as {__TAURI_INTERNALS__?:{invoke:(command:string,args:Record<string,unknown>)=>Promise<unknown>}};
  const calls:{command:string;args:Record<string,unknown>}[] = [];
  const sampleImage = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="25"><path d="M4 14h60"/></svg>');
  let cancel = false;
  mock.__TAURI_INTERNALS__ = {invoke:async (command,args) => {
    calls.push({command,args});
    if (command === 'pick_signature_image') return cancel ? null : {kind:'ready',image:{id:4,preview:sampleImage,issue:null}};
    if (command === 'adjust_signature_image') return {id:4,preview:sampleImage + '#' + args.ink + args.weight,issue:null};
    if (command === 'create_signature_asset') return {id:5,width:80,height:25,isImage:true,initialInk:'blue',initialWeight:8};
    if (command === 'release_signature_resource') return;
    throw Error(command);
  }};
  const button = (label:string) => {
    const target = [...host.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent === label && node.getAttribute('role') !== 'tab' && !node.closest('[hidden]'));
    if (!target) throw Error('Missing button ' + label);
    flushSync(() => target.click());
  };
  const wait = async (condition:()=>boolean) => {
    for (let retry=0; retry<80; retry++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve,15));
    }
    throw Error('Upload preview did not settle: ' + JSON.stringify(calls));
  };
  const src = () => host.querySelector('#signature-upload img')?.getAttribute('src');
  button('Upload image');
  await wait(() => src() === sampleImage);
  click('#signature-upload button[aria-label="Blue"]');
  await wait(() => src()?.endsWith('#blue0') === true);
  range('Signature stroke weight',8,'#signature-upload ');
  await wait(() => src()?.endsWith('#blue8') === true);
  click('#signature-upload button[aria-label="Undo stroke"]');
  await wait(() => src()?.endsWith('#blue0') === true);
  click('#signature-upload button[aria-label="Redo stroke"]');
  await wait(() => src()?.endsWith('#blue8') === true);
  cancel = true;
  button('Replace image');
  await wait(() => !select<HTMLButtonElement>('#signature-upload button[aria-label="Blue"]').disabled);
  equal(src()?.endsWith('#blue8'),true);
  button('Create');
  await wait(() => calls.some(call => call.command === 'create_signature_asset'));
  const created = calls.find(call => call.command === 'create_signature_asset')!.args;
  equal(JSON.stringify(created),JSON.stringify({input:{kind:'image',id:4,sensitivity:'standard',ink:'blue'},weight:8}));
}

async function checkSavedRename() {
  host.style.width = '318px';
  const key = {slot:1,token:'synthetic-key'};
  const untouched = {key:{slot:2,token:'other'},name:'Other signature',preview:''};
  const original = 'Legacy name ' + 'QuarterlyApproval'.repeat(3);
  const longInput = '審査 – ' + 'QuarterlyApproval'.repeat(4);
  const renamed = longInput.slice(0,18);
  let name = original;
  let requests = 0;
  let unintendedActions = 0;
  const mock = window as unknown as {__TAURI_INTERNALS__:{invoke:(command:string,args:Record<string,unknown>)=>Promise<unknown>}};
  mock.__TAURI_INTERNALS__ = {invoke:async (command,args) => {
    if (command === 'list_saved_signatures') return {cards:[{key,name,preview:''},untouched],skipped:0};
    if (command === 'rename_saved_signature') {
      requests++;
      equal(JSON.stringify(args.key),JSON.stringify(key));
      return name = String(args.name).trim();
    }
    throw Error(command);
  }};
  function Fixture() {
    const library = useSavedSignatures(true);
    return <>
      <SavedSignatures library={library.library} disabled={false} reload={library.reload}
        onRenaming={() => {}} onRename={library.rename} onSelect={() => unintendedActions++}
        onDelete={() => unintendedActions++} />
      <button id="rename-outside" type="button">Outside</button>
    </>;
  }
  const wait = async (condition:()=>boolean) => {
    for (let attempts=0; attempts<40; attempts++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve,10));
    }
    throw Error('Saved signature rename did not settle');
  };
  const pencil = () => host.querySelector<HTMLButtonElement>('.signature-saved-rename');
  const input = () => select<HTMLInputElement>('input[aria-label="Signature name"]');
  const changeName = (value:string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input(),value);
    flushSync(() => input().dispatchEvent(new Event('input',{bubbles:true})));
  };
  const press = (key:string) => flushSync(() => input().dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true})));
  flushSync(() => root.render(<Fixture />));
  await wait(() => Boolean(pencil()));
  click('.signature-saved-rename');
  equal(input().value,original);
  equal(document.activeElement,input());
  changeName('Discard this edit');
  press('Escape');
  equal(requests,0);
  equal(document.activeElement,pencil());

  click('.signature-saved-rename');
  const card = select('.signature-saved-item');
  const before = card.getBoundingClientRect();
  equal(input().value,original);
  equal(input().maxLength,18);
  changeName(longInput);
  equal(input().value,renamed);
  const bounds = input().getBoundingClientRect();
  equal(bounds.left > before.left && bounds.right < before.right && bounds.top > before.top && bounds.bottom < before.bottom,true);
  equal(Math.abs((bounds.left-before.left) - (before.right-bounds.right)) < 1,true);
  equal(card.getBoundingClientRect().width,before.width);
  equal(card.getBoundingClientRect().height,before.height);
  equal(getComputedStyle(select('.signature-saved-card')).transform,'none');
  equal(getComputedStyle(select('.signature-saved-card')).transitionDuration,'0s');
  flushSync(() => {
    const outside = select<HTMLButtonElement>('#rename-outside');
    outside.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));
    outside.focus();
  });
  await wait(() => pencil()?.getAttribute('aria-label') === 'Rename ' + renamed);
  equal(requests,1);
  equal(document.activeElement,select('#rename-outside'));

  click('.signature-saved-rename');
  changeName('Saved with Enter');
  press('Enter');
  await wait(() => pencil()?.getAttribute('aria-label') === 'Rename Saved with Enter');
  equal(requests,2);
  equal(document.activeElement,pencil());
  equal(select('.signature-saved-item:nth-child(2) .signature-saved-name').textContent,untouched.name);
  equal(unintendedActions,0);
}

async function checkEditor() {
  host.style.width = '720px';
  host.style.height = '308px';
  const art = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320"><path d="M2 3H10"/></svg>');
  const point = (x:number,y:number) => ({x,y});
  const info:DocumentInfo = {name:'Eraser test.pdf', signed:false, pages:[{width:240,height:320},{width:240,height:320}],
    fonts:[{local:'Arial',ascent:.905,descent:.21}],signatureAssets:[{id:1,width:80,height:30,isImage:true,initialWeight:0}],
    boxes:[{...textDefaults,page:0,x:20,y:85,text:'Erase this'},{...textDefaults,page:1,x:25,y:40,text:'Keep this'}],
    signatures:[{assetId:1,page:0,x:22,y:125,width:55,angle:0,weight:0,ink:'black'}],
    drawings:[
      {page:0,brush:'pen',color:[0,0,0],thickness:2,points:[point(20,37),point(80,37)]},
      {page:0,brush:'highlighter',color:[243,223,0],thickness:10,points:[point(20,58),point(80,58)]},
    ],
  };
  const calls:{command:string;args:Record<string,unknown>}[] = [];
  const mock = window as unknown as {__TAURI_INTERNALS__:{invoke:(command:string,args:Record<string,unknown>)=>Promise<unknown>}};
  mock.__TAURI_INTERNALS__ = {invoke:async (command,args) => {
    calls.push({command,args});
    if (command === 'list_saved_signatures') return {cards:[],skipped:0};
    if (command === 'render_sign_pdf_page') return {url:art,textLines:[]};
    if (command === 'preview_signature_asset') return art;
    if (command === 'stage_sign_pdf_draft' || command === 'close_sign_pdf') return;
    throw Error(command);
  }};
  const wait = async (condition:()=>boolean, step='editor update') => {
    for (let attempt=0; attempt<60; attempt++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve,15));
    }
    throw Error('Editor fixture did not settle: ' + step);
  };
  flushSync(() => root.render(<EditorWorkspace doc={info} onCloseRequest={{current:()=>{}}} />));
  const input = select<HTMLInputElement>('input[aria-label="Current page"]');
  const rootScroll = select<HTMLDivElement>('.sign-document-scroll');
  const firstPage = select('[data-sign-page="0"]');
  const nav = (value:string) => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);
    flushSync(() => input.dispatchEvent(new Event('input',{bubbles:true})));
    flushSync(() => input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
  };
  nav('2');
  equal(input.value,'2');
  equal(rootScroll.scrollTop > 0,true);
  for (const invalid of ['','1.5','3','0','1e0','word']) {
    nav(invalid);
    equal(input.value,'2');
  }
  rootScroll.scrollTop = 0;
  rootScroll.dispatchEvent(new Event('scroll',{bubbles:true}));
  await wait(() => input.value === '1');
  nav('002');
  equal(input.value,'2');
  nav('1');
  if (input.value !== '1') throw Error('Page 1 jump returned ' + input.value);

  const toolByName = (name:string) => [...host.querySelectorAll<HTMLButtonElement>('.sign-tool')].find(button => button.textContent === name)!;
  for (const previous of ['Draw','Add Text','Eraser']) {
    flushSync(() => toolByName(previous).click());
    equal(toolByName(previous).getAttribute('aria-pressed'),'true');
    const activeTool = toolByName(previous);
    const style = getComputedStyle(activeTool);
    // Force style resolution before finishing the short selected-color transition.
    void style.color;
    for (const animation of activeTool.getAnimations()) animation.finish();
    equal(getComputedStyle(activeTool).color,'rgb(255, 255, 255)');
    equal(getComputedStyle(activeTool.querySelector('svg')!).stroke,'rgb(255, 255, 255)');
    flushSync(() => toolByName('Add Signature').click());
    equal(toolByName(previous).getAttribute('aria-pressed'),'false');
    equal(firstPage.getAttribute('data-erasing'),'false');
    equal(firstPage.getAttribute('data-placing'),'false');
    equal(host.querySelector('.pdf-ink-layer[data-drawing="true"]'),null);
    click('button[aria-label="Close Create signature"]');
    // Virtual-time headless Chrome does not always advance the dialog's WAAPI timeline.
    for (const animation of document.getAnimations()) animation.finish();
    await wait(() => !host.querySelector('dialog[aria-label="Create signature"]'),previous + ' dialog dismissal');
    equal(host.querySelector('.sign-tool[aria-pressed="true"]'),null);
  }
  const header = getComputedStyle(select('.sign-document-bar'));
  equal(header.paddingInlineStart,header.paddingInlineEnd);
  const tool = toolByName('Eraser');
  flushSync(() => tool.click());
  equal(tool.getAttribute('aria-pressed'),'true');
  await wait(() => Boolean(firstPage.querySelector('.pdf-ink-layer path')));
  const points = () => firstPage.querySelectorAll('.pdf-ink-layer path').length;
  const pointer = (type:string,x:number,y:number) => {
    const rect = firstPage.getBoundingClientRect();
    const target = type === 'pointerdown' ? firstPage : rootScroll;
    rootScroll.setPointerCapture = () => {};
    flushSync(() => target.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,buttons:type === 'pointerup' ? 0 : 1,
      isPrimary:true,pointerId:5,pointerType:'mouse',clientX:rect.left+x*rect.width/240,clientY:rect.top+y*rect.height/320})));
  };
  click('button[aria-label="Zoom out"]');
  click('button[aria-label="Zoom out"]');
  equal(firstPage.getAttribute('data-erasing'),'true');
  pointer('pointerdown',35,30);
  equal(tool.disabled,true);
  pointer('pointermove',35,145);
  await wait(() => points() === 0);
  equal(firstPage.querySelector('.sign-textbox'),null);
  equal(firstPage.querySelector('.sign-signature'),null);
  pointer('pointerup',35,145);
  click('button[title="Undo annotation edit (Ctrl+Z)"]');
  equal(points(),2);
  equal(firstPage.querySelectorAll('.sign-textbox,.sign-signature').length,2);
  pointer('pointerdown',35,37);
  equal(points(),1);
  pointer('pointercancel',35,37);
  equal(points(),2);
  click('button[title="Redo annotation edit (Ctrl+Shift+Z)"]');
  if (points()) throw Error('Redo did not remove ink');
  equal(firstPage.querySelectorAll('.sign-textbox,.sign-signature').length,0);
  input.focus();
  flushSync(() => input.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true})));
  equal(points(),0);
  const save = select<HTMLButtonElement>('.sign-save');
  flushSync(() => save.click());
  await wait(() => calls.some(call => call.command === 'stage_sign_pdf_draft'));
  const staged = calls.find(call => call.command === 'stage_sign_pdf_draft')!.args;
  equal(JSON.stringify(staged.boxes),JSON.stringify([info.boxes[1]]));
  equal(JSON.stringify(staged.drawings),'[]');
  equal(JSON.stringify(staged.signatures),'[]');
  equal(calls.some(call => call.command === 'delete_saved_signature' || call.command === 'release_signature_resource'),false);
}

async function checks() {
  try {
    run();
    checkSignaturePad();
    checkToolboxes();
    await checkUploadEdits();
    const css = (window as unknown as {fixtureEditorCss:string}).fixtureEditorCss;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    await checkSavedRename();
    await checkEditor();
    document.body.dataset.drawRuntime = 'passed';
  } catch (error) {
    document.body.dataset.drawRuntime = error instanceof Error ? error.message : String(error);
  }
}
void checks();
