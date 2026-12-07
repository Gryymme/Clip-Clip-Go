import {useMemo, useRef, useState, type PointerEvent, type RefObject} from 'react';
import {emptyHits, type Annotations, type EraseHits} from './annotationHistory';
import {drawingPoint} from './drawingModel';
import {clipSegment, signatureHit, strokeHit} from './eraserGeometry';
import type {PageSize} from './model';
import type {Point} from './signatureModel';

type Gesture = {pointer:number; last:Point; hits:EraseHits};
type EditorPointer = PointerEvent<HTMLElement>;

export function usePdfEraser(scroll:RefObject<HTMLDivElement|null>, pages:PageSize[], annotations:Annotations,
  commit:(hits:EraseHits)=>void) {
  const active = useRef<Gesture|null>(null);
  const [hits,setHits] = useState<EraseHits>();
  const byPage = useMemo(() => {
    const map = new Map<number,Annotations>();
    function page(index:number) {
      const entry = map.get(index) ?? {boxes:[],signatures:[],strokes:[]};
      map.set(index,entry);
      return entry;
    }
    for (const box of annotations.boxes) page(box.page).boxes.push(box);
    for (const signature of annotations.signatures) page(signature.page).signatures.push(signature);
    for (const stroke of annotations.strokes) page(stroke.page).strokes.push(stroke);
    return map;
  }, [annotations.boxes,annotations.signatures,annotations.strokes]);

  function sample(gesture:Gesture,next:Point) {
    const root = scroll.current;
    if (!root) return false;
    const viewport = root.getBoundingClientRect();
    const segment = clipSegment([gesture.last,next],{left:viewport.left,top:viewport.top,
      right:viewport.left+root.clientWidth,bottom:viewport.top+root.clientHeight});
    gesture.last = next;
    if (!segment) return false;
    let changed = false;
    const hit = <T,>(set:Set<T>,key:T,check:()=>boolean) => {
      if (!set.has(key) && check()) { set.add(key); changed = true; }
    };
    for (const [index,items] of byPage) {
      const rect = root.children[index]?.getBoundingClientRect();
      if (!rect?.width || !rect.height) continue;
      const clipped = clipSegment(segment,rect);
      if (!clipped) continue;
      const page = pages[index];
      const a = drawingPoint(clipped[0],rect,page), b = drawingPoint(clipped[1],rect,page);
      const tolerance = 3 * page.width / rect.width;
      for (const stroke of items.strokes) hit(gesture.hits.strokes,stroke,() => strokeHit(stroke,[a,b],tolerance));
      for (const signature of items.signatures) {
        hit(gesture.hits.signatures,signature.id,() => signatureHit(signature,[a,b],tolerance));
      }
      for (const box of items.boxes) hit(gesture.hits.boxes,box.id,() => {
        const bounds = document.getElementById('sign-textbox-' + box.id)?.getBoundingClientRect();
        if (!bounds) return false;
        const start = drawingPoint({x:bounds.left,y:bounds.top},rect,page);
        const end = drawingPoint({x:bounds.right,y:bounds.bottom},rect,page);
        return Boolean(clipSegment([a,b],{left:start.x-tolerance,top:start.y-tolerance,
          right:end.x+tolerance,bottom:end.y+tolerance}));
      });
    }
    return changed;
  }

  function update(gesture:Gesture,event:EditorPointer) {
    const samples = event.nativeEvent.getCoalescedEvents?.();
    let changed = false;
    for (const pointer of samples?.length ? samples : [event.nativeEvent]) {
      if (sample(gesture,{x:pointer.clientX,y:pointer.clientY})) changed = true;
    }
    if (changed) setHits({...gesture.hits});
  }

  function begin(event:EditorPointer) {
    const root = scroll.current;
    if (!root || event.button !== 0 || !event.isPrimary || active.current ||
        (event.target instanceof Element && event.target.closest('.sign-page-placeholder button'))) return;
    event.preventDefault();
    event.stopPropagation();
    const gesture = {pointer:event.pointerId,last:{x:event.clientX,y:event.clientY},hits:emptyHits()};
    root.setPointerCapture(event.pointerId);
    active.current = gesture;
    setHits(gesture.hits);
    update(gesture,event);
  }

  function finish(event:EditorPointer, accepted = event.type === 'pointerup') {
    const gesture = active.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    if (accepted) update(gesture,event);
    active.current = null;
    setHits(undefined);
    const root = scroll.current;
    if (root?.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
    if (accepted) commit(gesture.hits);
  }

  return {hits,active,begin,finish,move(event:EditorPointer) {
    const gesture = active.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) finish(event,true);
    else update(gesture,event);
  }};
}
