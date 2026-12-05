import type {Color, PageSize} from './model';

export const pad = {width:640, height:220, radius:1.65, maxStrokes:64, maxPoints:4096};
export const maxSignatures = 8;
export const maxWeight = 8;
export const weightStepPercent = 0.05;
export function signaturePadRadius(weight:number, strokes:Stroke[]) {
  const xs = strokes.flatMap(stroke => stroke.points.map(point => point.x));
  const gutter = pad.radius + 652 * (weightStepPercent / 100) * maxWeight + 1;
  const width = (xs.length ? Math.max(...xs) - Math.min(...xs) : 0) + 2 * gutter;
  const step = width * weightStepPercent / 100;
  return pad.radius + weight * (weight < 0 ? Math.min(step,pad.radius/(2*maxWeight)) : step);
}
export type Point = {x:number; y:number};
export type Stroke = {color:Color; points:Point[]};
export type Asset = {id:number; width:number; height:number; isImage:boolean; initialWeight:number};
export type SignatureInk = Color | null;
export const initialInk = (asset:Asset):SignatureInk => asset.isImage ? 'black' : null;
export type Placement = Point & {assetId:number; page:number; width:number; weight:number; ink:SignatureInk; angle:number};
export type Signature = Placement & {id:number; asset:Asset};
export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export const signatureTabs = ['saved','draw','upload'] as const;
export type SignatureTab = typeof signatureTabs[number];
export function tabForKey(tab:SignatureTab, key:string):SignatureTab | undefined {
  if (key === 'Home') return 'saved';
  if (key === 'End') return 'upload';
  const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
  if (step) return signatureTabs[(signatureTabs.indexOf(tab) + step + signatureTabs.length) % signatureTabs.length];
}
export type Sensitivity = 'faint' | 'standard' | 'clean';

export type History = {strokes:Stroke[]; past:Stroke[][]; future:Stroke[][]};
export const emptyHistory:History = {strokes:[], past:[], future:[]};

export function drawAction(history:History, action:Stroke | 'undo' | 'redo' | 'clear'):History {
  const {strokes, past, future} = history;
  if (action === 'undo') return past.length ?
    {strokes:past[past.length - 1], past:past.slice(0,-1), future:[strokes,...future]} : history;
  if (action === 'redo') return future.length ?
    {strokes:future[0], past:[...past,strokes], future:future.slice(1)} : history;
  if (action === 'clear' && !strokes.length) return history;
  return {
    strokes:action === 'clear' ? [] : [...strokes,action],
    past:[...past.slice(-pad.maxStrokes),strokes],
    future:[],
  };
}

export function usableDrawing(strokes:Stroke[]) {
  return strokes.some(({points}) => points.some(point =>
    Math.hypot(point.x - points[0].x,point.y - points[0].y) >= 3));
}

function bounded(value:number, min:number, max:number) {
  return Math.min(Math.max(value, min), max);
}

export function positionSignature(point:Point, width:number, ratio:number, page:PageSize) {
  const height = width * ratio;
  return {x:bounded(point.x, 0, Math.max(0,page.width - width)),
    y:bounded(point.y, 0, Math.max(0,page.height - height)), width};
}

export function placeSignature(point:Point, asset:Asset, page:PageSize) {
  const ratio = asset.height / asset.width;
  return positionSignature(point, Math.min(144, page.width, page.height / ratio, 80 / ratio), ratio, page);
}

export const rotationStep = 15;

// Clockwise degrees in display-oriented PDF coordinates, where Y increases down the page.
export const normalizedRotation = (angle:number) => Math.round(((angle % 360 + 360) % 360) * 1000) / 1000 % 360;
export const signatureCenter = (placement:Placement, ratio:number):Point => ({
  x:placement.x + placement.width / 2, y:placement.y + placement.width * ratio / 2,
});

export function rotateVector(point:Point, angle:number):Point {
  const radians = angle * Math.PI / 180;
  const sine = Math.sin(radians), cosine = Math.cos(radians);
  return {x:point.x * cosine - point.y * sine, y:point.x * sine + point.y * cosine};
}

export function draggedRotation(angle:number, center:Point, from:Point, to:Point) {
  const bearing = (point:Point) => Math.atan2(point.y - center.y,point.x - center.x);
  return normalizedRotation(angle + (bearing(to) - bearing(from)) * 180 / Math.PI);
}

export function signatureInkClip(placement:Placement, ratio:number, page:PageSize) {
  if (!placement.angle) return undefined;
  const center = signatureCenter(placement,ratio);
  const polygon = [{x:0,y:0}, {x:page.width,y:0}, {x:page.width,y:page.height}, {x:0,y:page.height}];
  return 'polygon(' + polygon.map(point => {
    const local = rotateVector({x:point.x - center.x,y:point.y - center.y},-placement.angle);
    return (50 + local.x / placement.width * 100) + '% ' + (50 + local.y / (placement.width * ratio) * 100) + '%';
  }).join(', ') + ')';
}

export function resizeSignature(start:Placement, corner:Corner, delta:Point, ratio:number, page:PageSize) {
  const horizontal = corner.endsWith('w') ? -1 : 1;
  const vertical = corner.startsWith('n') ? -1 : 1;
  const localDelta = rotateVector(delta,-start.angle);
  const desired = (horizontal * localDelta.x + vertical * localDelta.y * ratio) / (1 + ratio * ratio);
  const opposite = rotateVector({x:-horizontal / 2,y:-vertical * ratio / 2},start.angle);
  // Keep the diagonally opposite rotated corner stationary. These slopes describe
  // how the unrotated frame moves as its width changes.
  const left = -opposite.x - 0.5, top = -opposite.y - ratio / 2;
  const edges = [
    {room:start.x, slope:left},
    {room:start.y, slope:top},
    {room:page.width - start.x - start.width, slope:-left - 1},
    {room:page.height - start.y - start.width * ratio, slope:-top - ratio},
  ];
  let min = Math.min(12,start.width) - start.width, max = Infinity;
  for (const {room,slope} of edges) {
    if (slope > 1e-9) min = Math.max(min,-Math.max(0,room) / slope);
    if (slope < -1e-9) max = Math.min(max,Math.max(0,room) / -slope);
  }
  const steps = bounded(desired,min,max);
  return positionSignature({x:start.x + left * steps,y:start.y + top * steps},start.width + steps,ratio,page);
}

export function movementKey(key:string, fast:boolean):Point | undefined {
  const step = fast ? 10 : 1;
  switch (key) {
    case 'ArrowLeft': return {x:-step, y:0};
    case 'ArrowRight': return {x:step, y:0};
    case 'ArrowUp': return {x:0, y:-step};
    case 'ArrowDown': return {x:0, y:step};
  }
}
