import type {Brush, PageStroke, TextLine} from './drawingModel';
import type {Point} from './signatureModel';
import type {PageSize} from './model';

export const brushShape = (brush:Brush) => brush === 'highlighter' ?
  {cap:'butt',join:'bevel'} as const : {cap:'round',join:'round'} as const;

// Smooth only Marker. Both ends remain anchored at the recorded pointer points.
export function brushPoints(brush:Brush, points:Point[]) {
  if (brush !== 'marker' || points.length < 3) return points;
  return points.map((point,index) => {
    const before = points[index-1], after = points[index+1];
    return before && after ? {
      x:(before.x + 2*point.x + after.x)/4,
      y:(before.y + 2*point.y + after.y)/4,
    } : point;
  });
}

export function strokePath({points,breaks}:Pick<PageStroke,'points'|'breaks'>) {
  const starts = new Set(breaks);
  return points.map((pt,index) => (!index || starts.has(index) ? 'M' : 'L') + pt.x + ' ' + pt.y).join('');
}

type Target = {start:Point; x:number; y:number; length:number; height:number};

function project(point:Point, target:Target) {
  const x = point.x-target.start.x, y = point.y-target.start.y;
  return {along:x*target.x+y*target.y, across:y*target.x-x*target.y};
}

// Find the portion of one pointer step that crosses a line's glyph band.
function crossing(target:Target, previous:ReturnType<typeof project>, next:ReturnType<typeof project>) {
  let min = 0, max = 1;
  for (const [from,to,low,high] of [
    [previous.along,next.along,0,target.length],
    [previous.across,next.across,-target.height,target.height],
  ]) {
    const step = to-from;
    if (Math.abs(step) < 1e-8) {
      if (from < low || from > high) return;
    } else {
      const enter = (low-from)/step, leave = (high-from)/step;
      min = Math.max(min,Math.min(enter,leave));
      max = Math.min(max,Math.max(enter,leave));
    }
    if (max < min) return;
  }
  return min;
}

export function highlightSnap(lines:TextLine[], page:PageSize, textOnly = false) {
  const targets:Target[] = lines.flatMap(({start,end,halfHeight}) => {
    const x = end.x-start.x, y = end.y-start.y, length = Math.hypot(x,y);
    return length >= 1 ? [{start,x:x/length,y:y/length,length,height:halfHeight}] : [];
  });
  let lock:{target:Target;anchor:number;tip:number} | undefined;
  const onLine = (along:number, target:Target) => Math.max(0,Math.min(target.length,along));

  return {
    sample(point:Point, previous?:Point) {
      if (lock) {
        lock.tip = onLine(project(point,lock.target).along, lock.target);
        return;
      }
      let hit:{target:Target;anchor:number;tip:number;time:number;distance:number} | undefined;
      for (const target of targets) {
        const next = project(point,target);
        const distance = Math.abs(next.across);
        const margin = Math.min(3,target.height*0.35);
        const inside = distance <= target.height+margin && next.along >= -margin && next.along <= target.length+margin;
        const from = previous && project(previous,target);
        const entry = from && crossing(target,from,next);
        if (entry === undefined && !inside) continue;
        const time = entry ?? 1;
        if (hit && (time > hit.time || (time === hit.time && distance >= hit.distance))) continue;
        const anchor = from && entry !== undefined ? from.along+(next.along-from.along)*entry : next.along;
        hit = {target,anchor:onLine(anchor,target),tip:onLine(next.along,target),time,distance};
      }
      lock = hit;
    },
    geometry(raw:Point[],limit:number):Pick<PageStroke,'points'|'breaks'> | undefined {
      if (!lock) return textOnly ? undefined : {points:raw};
      if (limit < 2 || Math.abs(lock.tip-lock.anchor) < 0.2) return;
      const {target,anchor,tip} = lock;
      return {points:[anchor,tip].map(along => ({
        x:Math.max(0,Math.min(page.width,target.start.x+target.x*along)),
        y:Math.max(0,Math.min(page.height,target.start.y+target.y*along)),
      }))};
    },
  };
}
