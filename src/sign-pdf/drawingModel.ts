import type {PageSize} from './model';
import type {Point} from './signatureModel';

export const maxDrawingStrokes = 200;
export const maxDrawingPoints = 60_000;
export const maxPointsPerStroke = 4096;
export const highlighterOpacity = 0.32;
export const brushes = {
  marker:{label:'Marker', min:2, max:12, initial:4.5},
  pen:{label:'Pen', min:0.5, max:4, initial:1.5},
  highlighter:{label:'Highlighter', min:5, max:28, initial:12},
} as const;
export type Brush = keyof typeof brushes;
export type RGB = [number,number,number];
export const highlighterColors = [
  {name:'Neon yellow',color:[248,255,70]},
  {name:'Lime',color:[172,255,61]},
  {name:'Neon green',color:[73,255,140]},
  {name:'Aqua',color:[52,255,226]},
  {name:'Sky blue',color:[89,214,255]},
  {name:'Electric blue',color:[101,131,255]},
  {name:'Neon violet',color:[177,115,255]},
  {name:'Hot pink',color:[255,110,213]},
  {name:'Neon coral',color:[255,85,120]},
  {name:'Neon orange',color:[255,166,65]},
] satisfies {name:string;color:RGB}[];

export type PageStroke = {page:number; brush:Brush; color:RGB; thickness:number; points:Point[]; breaks?:number[]};
export type TextLine = {start:Point; end:Point; halfHeight:number};
export type DrawingHistory = {strokes:PageStroke[]; redo:PageStroke[]};
export type InkColor = {hue:number; saturation:number; value:number};

export function drawingHistory(history:DrawingHistory, action:PageStroke | 'undo' | 'redo'):DrawingHistory {
  const {strokes,redo} = history;
  if (action === 'undo') return strokes.length ?
    {strokes:strokes.slice(0,-1),redo:[...redo,strokes[strokes.length - 1]]} : history;
  if (action === 'redo') return redo.length ?
    {strokes:[...strokes,redo[redo.length - 1]],redo:redo.slice(0,-1)} : history;
  return {strokes:[...strokes,action],redo:[]};
}

export function drawingShortcut(key:string, ctrl:boolean, shift:boolean, alt:boolean, meta:boolean, editable:boolean) {
  if (key.toLowerCase() === 'z' && ctrl && !alt && !meta && !editable) return shift ? 'redo' : 'undo';
}

export function drawingPoint(client:Point, rect:{left:number;top:number;width:number;height:number},page:PageSize):Point {
  const coordinate = (input:number, offset:number, pixels:number, points:number) =>
    Math.min(2 * points, Math.max(-points, (input-offset) * points / pixels));
  return {x:coordinate(client.x,rect.left,rect.width,page.width),y:coordinate(client.y,rect.top,rect.height,page.height)};
}

export function colorAtPoint(x:number,y:number):Pick<InkColor,'hue' | 'saturation'> {
  return {hue:(Math.round(Math.atan2(x,-y) * 180 / Math.PI) + 360) % 360, saturation:Math.min(1,Math.hypot(x,y))};
}

export function rgbFromInk({hue,saturation,value}:InkColor):RGB {
  const chroma = value*saturation;
  const mix = chroma*(1-Math.abs((hue/60)%2-1));
  const [r,g,b] = hue < 60 ? [chroma,mix,0] : hue < 120 ? [mix,chroma,0] : hue < 180 ? [0,chroma,mix]
    : hue < 240 ? [0,mix,chroma] : hue < 300 ? [mix,0,chroma] : [chroma,0,mix];
  const channel = (component:number) => Math.round((component + value - chroma) * 255);
  return [channel(r),channel(g),channel(b)];
}
