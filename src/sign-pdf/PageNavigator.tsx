import {useLayoutEffect, useRef, useState, type RefObject} from 'react';

export function usePageNavigation(scroll:RefObject<HTMLDivElement|null>, scale:number) {
  const [page,setPage] = useState(1);
  const jump = useRef<number | undefined>(undefined);
  function sync() {
    const root = scroll.current;
    if (!root?.children.length || root.scrollTop === jump.current) return;
    jump.current = undefined;
    const center = root.getBoundingClientRect().top + root.clientHeight/2;
    // Page sections are ordered vertically. Find the page at the viewport
    // center without measuring every page on each scroll event.
    let low = 0, high = root.children.length-1;
    while (low < high) {
      const middle = Math.floor((low+high)/2);
      const bottom = root.children[middle].getBoundingClientRect().bottom;
      const nextTop = root.children[middle+1].getBoundingClientRect().top;
      if (center <= (bottom+nextTop)/2) high = middle;
      else low = middle+1;
    }
    setPage(low+1);
  }
  useLayoutEffect(() => {
    jump.current = undefined;
    sync();
  }, [scale]);
  useLayoutEffect(() => {
    const root = scroll.current;
    if (!root) return;
    const observer = new ResizeObserver(sync);
    observer.observe(root);
    return () => observer.disconnect();
  }, [scroll]);
  function goTo(target:number) {
    const root = scroll.current;
    const section = root?.children[target-1];
    if (!root || !section) return;
    root.scrollTop += section.getBoundingClientRect().top - root.getBoundingClientRect().top;
    jump.current = root.scrollTop;
    setPage(target);
  }
  return {page,sync,goTo};
}

export default function PageNavigator({page,total,goTo}:{page:number; total:number; goTo:(page:number)=>void}) {
  const [entry,setEntry] = useState<string>();
  const value = entry ?? String(page);
  return <div className="sign-page-navigator" role="group" aria-label="Page navigation">
    <input aria-label="Current page" type="text" inputMode="numeric" value={value}
      onChange={event => setEntry(event.currentTarget.value)}
      onBlur={() => setEntry(undefined)}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        const input = value.trim();
        const target = Number(input);
        if (/^[0-9]+$/.test(input) && Number.isSafeInteger(target) && target >= 1 && target <= total) goTo(target);
        setEntry(undefined);
        event.currentTarget.select();
      }} />
    <span>of {total}</span>
  </div>;
}
