import {useLayoutEffect, type RefObject} from 'react';
import {toolbarPosition} from './model';

export function useAnchoredToolbar(toolbar:RefObject<HTMLDivElement|null>, scroll:RefObject<HTMLDivElement|null>, anchorId:string, controls?:string) {
  useLayoutEffect(() => {
    const element = toolbar.current;
    const root = scroll.current;
    const anchor = document.getElementById(anchorId);
    if (!element || !root || !anchor) return;
    let frame = 0;
    function position() {
      if (!element || !root || !anchor) return;
      const rect = root.getBoundingClientRect();
      const viewport = {left:rect.left, top:rect.top, right:rect.left + root.clientWidth, bottom:rect.top + root.clientHeight};
      element.style.maxWidth = Math.max(0, root.clientWidth - 12) + 'px';
      element.style.maxHeight = Math.max(0, root.clientHeight - 12) + 'px';
      const {left,right,top,bottom} = anchor.getBoundingClientRect();
      const bounds = {left,right,top,bottom};
      if (controls) {
        for (const control of anchor.querySelectorAll(controls)) {
          const rect = control.getBoundingClientRect();
          bounds.top = Math.min(bounds.top,rect.top);
          bounds.bottom = Math.max(bounds.bottom,rect.bottom);
        }
      }
      const next = toolbarPosition(bounds, viewport, element.offsetWidth, element.offsetHeight);
      element.style.visibility = next ? 'visible' : 'hidden';
      if (next) {
        element.style.left = next.left + 'px';
        element.style.top = next.top + 'px';
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }
    position();
    const observer = new ResizeObserver(schedule);
    [root, anchor, element].forEach(node => observer.observe(node));
    root.addEventListener('scroll', schedule, {passive:true});
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener('scroll', schedule);
    };
  });
}
