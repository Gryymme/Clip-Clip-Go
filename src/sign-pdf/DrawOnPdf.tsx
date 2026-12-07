import {memo, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent} from 'react';
import Icon from '../components/Icon';
import BrushPicker from './BrushPicker';
import {brushCursor} from './brushArt';
import {brushPoints, brushShape, highlightSnap, strokePath} from './strokeGeometry';
import {clamp, CSS_PIXELS_PER_POINT, type PageSize} from './model';
import {brushes, colorAtPoint, drawingHistory, drawingPoint, highlighterColors, highlighterOpacity, maxDrawingPoints, maxDrawingStrokes,
  maxPointsPerStroke, rgbFromInk, type Brush, type InkColor, type PageStroke, type TextLine} from './drawingModel';

type DrawPointer = PointerEvent<SVGSVGElement>;
type Gesture = {id:number; stroke:PageStroke; limit:number; last:PageStroke['points'][number]; snap?:ReturnType<typeof highlightSnap>};

function materialize({stroke,snap,limit}:Gesture):PageStroke | undefined {
  const points = brushPoints(stroke.brush,stroke.points.slice());
  const geometry = snap ? snap.geometry(points,limit) : {points};
  if (geometry) return {...stroke,...geometry};
}
const defaultInk:InkColor = {hue:215,saturation:0.73,value:0.85};

type ExternalHistory = {
  strokes:PageStroke[]; add:(stroke:PageStroke)=>void; edit:(action:'undo'|'redo')=>void; canUndo:boolean; canRedo:boolean;
};

export function usePdfDrawing(initial:PageStroke[], external?:ExternalHistory) {
  const [history,setHistory] = useState(() => ({strokes:initial,redo:[] as PageStroke[]}));
  const [brush,setBrush] = useState<Brush>('marker');
  const [sizes,setSizes] = useState({marker:brushes.marker.initial as number,pen:brushes.pen.initial as number,
    highlighter:brushes.highlighter.initial as number});
  const [ink,setInk] = useState(defaultInk);
  const [highlightColor,setHighlightColor] = useState(0);
  const [textOnly,setTextOnly] = useState(false);
  const [isDrawing,setIsDrawing] = useState(false);
  const [live,setLive] = useState<PageStroke>();
  const active = useRef<Gesture | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const thickness = sizes[brush];
  const strokes = external?.strokes ?? history.strokes;
  const limit = strokes.length >= maxDrawingStrokes ? 0 : Math.min(maxPointsPerStroke,
    maxDrawingPoints - strokes.reduce((total,stroke) => total + stroke.points.length,0));

  function begin(event:DrawPointer, page:number, size:PageSize, lines:TextLine[]) {
    event.stopPropagation();
    if (event.button !== 0 || !event.isPrimary || active.current || limit <= 0) return;
    event.preventDefault();
    const point = drawingPoint({x:event.clientX,y:event.clientY},event.currentTarget.getBoundingClientRect(),size);
    const start = {x:clamp(point.x,0,size.width),y:clamp(point.y,0,size.height)};
    const color = brush === 'highlighter' ? highlighterColors[highlightColor].color : rgbFromInk(ink);
    const stroke = {page,brush,color,thickness,points:[start]};
    const snap = brush === 'highlighter' ? highlightSnap(lines,size,textOnly) : undefined;
    snap?.sample(start);
    active.current = {id:event.pointerId,stroke,limit,last:start,snap};
    setIsDrawing(true);
    setLive(materialize(active.current));
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function sample(event:DrawPointer, size:PageSize) {
    const current = active.current;
    if (!current || current.id !== event.pointerId || (!current.snap && current.stroke.points.length >= current.limit)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const coalesced = event.nativeEvent.getCoalescedEvents?.();
    const points = current.stroke.points;
    for (const sample of coalesced?.length ? coalesced : [event.nativeEvent]) {
      const point = drawingPoint({x:sample.clientX,y:sample.clientY},rect,size);
      current.snap?.sample(point,current.last);
      current.last = point;
      const last = points[points.length - 1];
      if (points.length < current.limit &&
          (current.stroke.brush === 'pen' || Math.hypot(point.x - last.x,point.y - last.y) >= 0.22)) points.push(point);
    }
    if (!frame.current) frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (active.current === current) setLive(materialize(current));
    });
  }

  function finish(event:DrawPointer, size:PageSize, commit = event.type === 'pointerup') {
    const current = active.current;
    if (!current || current.id !== event.pointerId) return;
    event.stopPropagation();
    if (commit) sample(event,size);
    active.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setLive(undefined);
    setIsDrawing(false);
    if (commit) {
      const stroke = materialize(current);
      if (stroke) {
        if (external) external.add(stroke);
        else setHistory(value => drawingHistory(value,stroke));
      }
    }
  }

  return {
    strokes, live, recording:active, isDrawing, limit, combinedHistory:Boolean(external),
    highlightColor,setHighlightColor,textOnly,setTextOnly,
    brush,setBrush,ink,setInk,thickness, setThickness:(thickness:number) => setSizes(value => ({...value,[brush]:thickness})),
    canUndo:external?.canUndo ?? history.strokes.length > 0, canRedo:external?.canRedo ?? history.redo.length > 0,
    edit:(action:'undo' | 'redo') => {
      if (active.current) return;
      if (external) external.edit(action);
      else setHistory(value => drawingHistory(value,action));
    },
    begin,sample,finish,
  };
}

function DrawingColorWheel({ink,onChange,disabled}:{ink:InkColor;onChange:(color:InkColor)=>void;disabled:boolean}) {
  const pointer = useRef<number | null>(null);
  const angle = ink.hue * Math.PI / 180;
  function choose(event:PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX-rect.left) / rect.width * 2 - 1;
    const y = (event.clientY-rect.top) / rect.height * 2 - 1;
    onChange({...ink,...colorAtPoint(x,y)});
  }
  function key(event:KeyboardEvent) {
    if (disabled) return;
    const amount = event.shiftKey ? 15 : 1;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      onChange({...ink,hue:(360 + ink.hue + (event.key === 'ArrowLeft' ? -amount : amount)) % 360});
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const delta = (event.key === 'ArrowDown' ? -amount : amount) / 100;
      onChange({...ink,saturation:clamp(ink.saturation+delta,0,1)});
    }
  }
  return <div className="pdf-draw-color">
    <div className="pdf-draw-wheel" role="slider" aria-label="Ink color" aria-describedby="pdf-ink-keys"
      tabIndex={disabled ? -1 : 0} aria-disabled={disabled} aria-valuemin={0} aria-valuemax={359}
      aria-valuenow={ink.hue} aria-valuetext={ink.hue + '° hue, ' + Math.round(ink.saturation * 100) + '% saturation'}
      onKeyDown={key} onPointerDown={event => {
        if (disabled || event.button !== 0 || pointer.current !== null) return;
        event.preventDefault();
        event.currentTarget.focus({preventScroll:true});
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = event.pointerId;
        choose(event);
      }} onPointerMove={event => { if (pointer.current === event.pointerId) choose(event); }}
      onLostPointerCapture={() => { pointer.current = null; }}>
      <span className="pdf-wheel-value" style={{opacity:1-ink.value}} />
      <span className="pdf-wheel-dot" style={{
        left:(50 + Math.sin(angle)*ink.saturation*45) + '%',top:(50 - Math.cos(angle)*ink.saturation*45) + '%',
        background:'rgb(' + rgbFromInk(ink).join(',') + ')',
      }} />
    </div>
    <span id="pdf-ink-keys" className="sr-only">Left and right change hue. Up and down change saturation.</span>
    <input type="range" className="pdf-brightness" aria-label="Brightness" min={0} max={100}
      value={Math.round(ink.value*100)} disabled={disabled}
      style={{'--brightness-end':cssInk(rgbFromInk({...ink,value:1})), '--brightness-thumb':cssInk(rgbFromInk(ink))} as CSSProperties}
      onChange={event => onChange({...ink,value:event.currentTarget.valueAsNumber/100})} />
  </div>;
}

const cssInk = (rgb:number[]) => 'rgb(' + rgb.join(',') + ')';

export function PdfDrawingControls({draw,disabled}:{draw:ReturnType<typeof usePdfDrawing>;disabled:boolean}) {
  const limits = brushes[draw.brush];
  const highlighting = draw.brush === 'highlighter';
  const color = cssInk(highlighting ? highlighterColors[draw.highlightColor].color : rgbFromInk(draw.ink));
  const shape = brushShape(draw.brush);
  return <div className="pdf-draw-controls sign-tool-tip">
    <BrushPicker brush={draw.brush} choose={draw.setBrush} disabled={disabled} />
    {highlighting
      ? <div className="pdf-highlighter-colors" role="group" aria-label="Highlighter colors">
        {highlighterColors.map(({name,color},index) => <button type="button" key={name} aria-label={name} title={name}
          aria-pressed={draw.highlightColor === index} disabled={disabled} onClick={() => draw.setHighlightColor(index)}>
          <span style={{backgroundColor:cssInk(color)}} />
        </button>)}
      </div>
      : <DrawingColorWheel ink={draw.ink} onChange={draw.setInk} disabled={disabled} />}
    <svg viewBox="0 0 120 48" className="pdf-thickness-sample" aria-hidden="true">
      <path d="M15 30 C52 -4 63 52 105 18" fill="none" stroke={color} strokeWidth={draw.thickness * CSS_PIXELS_PER_POINT}
        vectorEffect="non-scaling-stroke" strokeLinecap={shape.cap} strokeLinejoin={shape.join}
        strokeOpacity={highlighting ? highlighterOpacity : 1} />
    </svg>
    <input type="range" aria-label="Brush thickness" aria-valuetext={draw.thickness + ' PDF points'}
      min={limits.min} max={limits.max} step={0.5} value={draw.thickness} disabled={disabled}
      onChange={event => draw.setThickness(event.currentTarget.valueAsNumber)} />
    {highlighting && <label className="pdf-text-only history-switch">
      <span>Text only highlight</span>
      <input type="checkbox" role="switch" checked={draw.textOnly} disabled={disabled}
        onChange={event => draw.setTextOnly(event.currentTarget.checked)} />
      <span className="switch-track" aria-hidden="true" />
    </label>}
    <AnnotationHistoryControls draw={draw} disabled={disabled} drawingOnly={!draw.combinedHistory} />
    {draw.limit <= 0 && <p role="status" className="field-help">Drawing limit reached. Undo a stroke to add more.</p>}
  </div>;
}

export function AnnotationHistoryControls({draw,disabled,drawingOnly=false}:{
  draw:ReturnType<typeof usePdfDrawing>; disabled:boolean; drawingOnly?:boolean;
}) {
  const target = drawingOnly ? 'drawing' : 'annotation edit';
  return <div className="pdf-draw-history">
    <button type="button" className="sign-tool-button" title={'Undo ' + target + ' (Ctrl+Z)'}
      disabled={disabled || !draw.canUndo} onClick={() => draw.edit('undo')}><Icon name="undo" />Undo</button>
    <button type="button" className="sign-tool-button" title={'Redo ' + target + ' (Ctrl+Shift+Z)'}
      disabled={disabled || !draw.canRedo} onClick={() => draw.edit('redo')}><Icon name="redo" />Redo</button>
  </div>;
}

const InkStroke = memo(function InkStroke({stroke}:{stroke:PageStroke}) {
  const color = 'rgb(' + stroke.color.join(',') + ')';
  const opacity = stroke.brush === 'highlighter' ? highlighterOpacity : 1;
  const first = stroke.points[0];
  if (stroke.points.every(point => first.x === point.x && first.y === point.y)) {
    const radius = stroke.thickness / 2;
    return stroke.brush === 'highlighter'
      ? <rect x={first.x-radius} y={first.y-radius} width={stroke.thickness} height={stroke.thickness} fill={color} fillOpacity={opacity} />
      : <circle cx={first.x} cy={first.y} r={radius} fill={color} fillOpacity={opacity} />;
  }
  const shape = brushShape(stroke.brush);
  return <path d={strokePath(stroke)} stroke={color} strokeWidth={stroke.thickness}
    strokeOpacity={opacity} strokeLinecap={shape.cap} strokeLinejoin={shape.join} fill="none" />;
});

export function PdfDrawingLayer({page,index,strokes,draw,enabled,textLines}:{
  page:PageSize; index:number; strokes:PageStroke[]; draw:ReturnType<typeof usePdfDrawing>; enabled:boolean; textLines:TextLine[];
}) {
  const live = draw.live?.page === index ? draw.live : undefined;
  if (!enabled && !strokes.length && !live) return null;
  return <svg viewBox={'0 0 ' + page.width + ' ' + page.height} className="pdf-ink-layer" data-drawing={enabled} aria-hidden="true"
    style={enabled ? {'--drawing-cursor':brushCursor(draw.brush)} as CSSProperties : undefined}
    onPointerDown={event => { if (enabled) draw.begin(event,index,page,textLines); }}
    onPointerMove={event => {
      if (!enabled) return;
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) draw.finish(event,page,true);
      else draw.sample(event,page);
    }}
    onPointerUp={event => draw.finish(event,page)} onPointerCancel={event => draw.finish(event,page)}
    onLostPointerCapture={event => draw.finish(event,page)} onClick={event => event.stopPropagation()}>
    {enabled && <rect width={page.width} height={page.height} fill="transparent" />}
    {strokes.map((stroke,index) => <InkStroke key={index} stroke={stroke} />)}
    {live && <InkStroke stroke={live} />}
  </svg>;
}
