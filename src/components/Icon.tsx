// One local outline family for navigation and generic file illustrations.
const paths = {
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  convert: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
  images: 'M8 3h12v14H8zM4 7v14h12M8 13l4-4 8 8M16 7h.01',
  queue: 'M9 6h12M9 12h12M9 18h12M3 6h.01M3 12h.01M3 18h.01',
  history: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  // Copied from the companion popup's Settings SVG; no runtime/build coupling.
  settings: 'm9 3-.6 2.3-2 1.2-2.3-.6-2 3.4L4 11v2l-1.9 1.7 2 3.4 2.3-.6 2 1.2L9 21h4l.6-2.3 2-1.2 2.3.6 2-3.4L18 13v-2l1.9-1.7-2-3.4-2.3.6-2-1.2L13 3Z',
  document: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',
  splitDocument: 'M4 10V3h11l5 5v2M15 3v5h5M4 16v5h16v-5M3 13h2m3 0h2m3 0h2m3 0h3',
  sign: 'M5 3h9l4 4v4M14 3v5h4M13 21H5V3m4 9h4m-4 4h2m3 3 1-4 4-4 3 3-4 4-4 1z',
  eraser: 'm4 13 8-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-7 8H8l-4-4a2 2 0 0 1 0-3ZM7 10l9 8m-3 2h8',
  draw: 'm5 16-1 4 4-1L20 7l-3-3L5 16Zm10-10 3 3',
  text: 'M5 7V4h14v3m-7-3v16m-4 0h8',
  bookmark: 'M6 4h12v16l-6-4-6 4z',
  signature: 'M3 20h18M3 15c4-5 8-13 10-11s-5 10-4 12c1 2 3-3 5-3s1 3 3 3l4-2',
  italic: 'M12 5h8M4 19h8M16 5 8 19',
  upload: 'M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4',
  rotateLeft: 'M4 4v5h5M4.5 9a8 8 0 1 1 0 6',
  reset: 'M4 4v6h6M4.5 10a8 8 0 1 1 1 7',
  lineWeight: 'M4 5h16M4 11h16m-16 6h16m-16 2h16',
  rotateRight: 'M20 4v5h-5m4.5 0a8 8 0 1 0 0 6',
  undo: 'm9 5-5 5 5 5m-5-5h10a5 5 0 0 1 0 10h-3',
  redo: 'm15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3',
  move: 'M12 3v18M3 12h18m-12-6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3',
  pencil: 'm4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',
  arrowUp: 'M12 20V4m-6 6 6-6 6 6',
  arrowDown: 'M12 4v16m-6-6 6 6 6-6',
  chevron: 'm7 10 5 5 5-5',
  spacing: 'M4 15V5l4 10L12 5v10M15 5l3 10 3-10M3 20h18m-15-2-3 2 3 2m12-4 3 2-3 2',
  audio: 'M9 17V6l10-2v11M9 9l10-2M9 17a3 3 0 1 1-3-3c1.7 0 3 1.3 3 3ZM19 15a3 3 0 1 1-3-3c1.7 0 3 1.3 3 3Z',
  image: 'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8h.01',
  video: 'M3 5h13v14H3zM16 10l5-3v10l-5-3',
} as const;
export type IconName = keyof typeof paths;
export default function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]} />{name === 'settings' && <circle cx="11" cy="12" r="3" />}</svg>;
}
