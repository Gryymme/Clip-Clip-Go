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
function range(label:string,value:number) {
  const input = select<HTMLInputElement>('input[aria-label="' + label + '"]');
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
function run() {
  flushSync(() => root.render(<Fixture />));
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

try {
  run();
  document.body.dataset.drawRuntime = 'passed';
} catch (error) {
  document.body.dataset.drawRuntime = error instanceof Error ? error.message : String(error);
}
