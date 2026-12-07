import type {PageStroke} from './drawingModel';
import {rotateVector, signatureCenter, type Point, type Signature} from './signatureModel.ts';

export type Segment = [Point,Point];
export type Bounds = {left:number; top:number; right:number; bottom:number};

export function clipSegment([from,to]:Segment, bounds:Bounds):Segment | undefined {
  let start = 0, end = 1;
  const dx = to.x - from.x, dy = to.y - from.y;
  for (const [origin,delta,low,high] of [
    [from.x,dx,bounds.left,bounds.right], [from.y,dy,bounds.top,bounds.bottom],
  ]) {
    if (!delta) {
      if (origin < low || origin > high) return;
      continue;
    }
    const a = (low-origin) / delta, b = (high-origin) / delta;
    start = Math.max(start,Math.min(a,b));
    end = Math.min(end,Math.max(a,b));
    if (start > end) return;
  }
  return [start,end].map(t => ({x:from.x+t*dx,y:from.y+t*dy})) as Segment;
}

function distance([a,b]:Segment,point:Point) {
  const x = b.x-a.x, y = b.y-a.y;
  const length2 = x*x+y*y;
  const t = length2 ? Math.max(0,Math.min(1,((point.x-a.x)*x+(point.y-a.y)*y)/length2)) : 0;
  return Math.hypot(point.x-a.x-t*x,point.y-a.y-t*y);
}

export function strokeHit(stroke:PageStroke, travel:Segment, tolerance:number) {
  const half = stroke.thickness/2;
  const radius = half+tolerance;
  const flat = stroke.brush === 'highlighter';
  const {points,breaks} = stroke;
  const first = points[0];
  if (points.every(point => point.x === first.x && point.y === first.y)) {
    return flat ? Boolean(clipSegment(travel,{left:first.x-radius,right:first.x+radius,top:first.y-radius,bottom:first.y+radius}))
      : distance(travel,first) <= radius;
  }
  for (let index = 1; index < points.length; index++) {
    if (breaks?.includes(index)) continue;
    const a = points[index-1], b = points[index];
    if (!flat && (distance(travel,a) <= radius || distance(travel,b) <= radius)) return true;
    const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
    if (!length) continue;
    const project = (p:Point) => ({
      x:((p.x-a.x)*dx+(p.y-a.y)*dy)/length,
      y:((p.y-a.y)*dx-(p.x-a.x)*dy)/length,
    });
    if (clipSegment([project(travel[0]),project(travel[1])],
        {left:-tolerance,right:length+tolerance,top:-radius,bottom:radius})) return true;
  }
  return false;
}

export function signatureHit(item:Signature, travel:Segment, tolerance:number) {
  const ratio = item.asset.height/item.asset.width;
  const center = signatureCenter(item,ratio);
  const local = (p:Point) => rotateVector({x:p.x-center.x,y:p.y-center.y},-item.angle);
  const x = item.width/2+tolerance, y = item.width*ratio/2+tolerance;
  return Boolean(clipSegment([local(travel[0]),local(travel[1])],{left:-x,right:x,top:-y,bottom:y}));
}
