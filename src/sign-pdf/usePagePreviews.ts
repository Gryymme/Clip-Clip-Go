
import {useEffect, useRef, useState, type RefObject} from 'react';
import {invoke} from '@tauri-apps/api/core';
import type {PageSize} from './model';
import type {TextLine} from './drawingModel';

const PREVIEW_COUNT = 64;
const PREVIEW_PIXELS = 12_000_000;
type PageImage = {url:string; textLines:TextLine[]};
type Preview = {edge:number; url?:string; error?:string; textLines?:TextLine[]};

export function usePagePreviews(scroll: RefObject<HTMLDivElement | null>, pages:PageSize[], cssScale:number) {
  const [nearby, setNearby] = useState<number[]>([]);
  const [previews, setPreviews] = useState<Record<number,Preview>>({});
  const [loading, setLoading] = useState<number | null>(null);
  const wanted = useRef<number[]>([]);
  useEffect(() => {
    const root = scroll.current;
    if (!root) return;
    const visible = new Set<HTMLElement>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const node = entry.target as HTMLElement;
        if (entry.isIntersecting) visible.add(node);
        else visible.delete(node);
      }
      const rect = root.getBoundingClientRect();
      const center = (rect.top + rect.bottom) / 2;
      const distance = (node:HTMLElement) => {
        const bounds = node.getBoundingClientRect();
        return Math.abs((bounds.top + bounds.bottom) / 2 - center);
      };
      const next = [...visible].map(node => ({index:Number(node.dataset.signPage), distance:distance(node)}))
        .sort((a, b) => a.distance - b.distance).slice(0, PREVIEW_COUNT).map(page => page.index);
      wanted.current = next;
      setNearby(next);
      setPreviews(current => Object.fromEntries(Object.entries(current).filter(([index]) => next.includes(Number(index)))));
    }, {root, rootMargin:'160px 0px'});
    root.querySelectorAll('[data-sign-page]').forEach(page => observer.observe(page));
    return () => observer.disconnect();
  }, [pages, scroll]);

  useEffect(() => {
    if (loading !== null) return;
    const dimensions = (page:PageSize) => {
      const edge = Math.max(page.width, page.height);
      const aspect = Math.min(page.width, page.height) / edge;
      return {edge, aspect};
    };
    const preferredEdge = (page:PageSize) => Math.min(1800, Math.max(32,
      Math.ceil(dimensions(page).edge * cssScale * Math.min(window.devicePixelRatio, 1.5))));
    const pixels = nearby.reduce((sum, index) => sum +
      preferredEdge(pages[index]) ** 2 * dimensions(pages[index]).aspect, 0);
    const resolution = Math.min(1, Math.sqrt(PREVIEW_PIXELS / Math.max(1, pixels)));
    const edgeFor = (page:PageSize) => Math.max(32, Math.floor(preferredEdge(page) * resolution));
    const page = nearby.find(index => previews[index]?.edge !== edgeFor(pages[index]));
    if (page === undefined) return;
    const edge = edgeFor(pages[page]);
    setLoading(page);
    const textLines = previews[page]?.textLines;
    void invoke<PageImage>('render_sign_pdf_page', {page, edge, includeText:textLines === undefined})
      .then(image => ({edge,url:image.url,textLines:textLines ?? image.textLines}), error => ({edge,error:typeof error === 'string' ? error : 'Preview unavailable.'}))
      .then(preview => {
        if (wanted.current.includes(page)) setPreviews(current => ({...current, [page]:preview}));
      })
      .finally(() => setLoading(null));
  }, [cssScale, loading, nearby, pages, previews]);

  return {
    previews,
    retry(page:number) {
      setPreviews(current => {
        const next = {...current};
        delete next[page];
        return next;
      });
    },
  };
}
