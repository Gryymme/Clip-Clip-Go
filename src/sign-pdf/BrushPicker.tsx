import {useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent} from 'react';
import Icon from '../components/Icon';
import {brushArt} from './brushArt';
import {brushes, type Brush} from './drawingModel';

const options = Object.keys(brushes) as Brush[];

export default function BrushPicker({brush,choose,disabled}:{brush:Brush;choose:(brush:Brush)=>void;disabled:boolean}) {
  const [open,setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const entries = useRef<(HTMLButtonElement|null)[]>([]);
  useLayoutEffect(() => {
    if (open) entries.current[options.indexOf(brush)]?.focus();
  }, [open,brush]);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event:globalThis.PointerEvent) {
      if (root.current && !event.composedPath().includes(root.current)) setOpen(false);
    }
    window.addEventListener('pointerdown',closeOutside,true);
    return () => window.removeEventListener('pointerdown',closeOutside,true);
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus({preventScroll:true});
  }

  function menuKeys(event:KeyboardEvent<HTMLButtonElement>,index:number) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
      : event.key === 'ArrowDown' ? (index+1)%options.length
      : event.key === 'ArrowUp' ? (index+options.length-1)%options.length : null;
    if (next === null) return;
    event.preventDefault();
    entries.current[next]?.focus();
  }

  return <div className="pdf-brush-picker" ref={root} onBlur={event => {
    // Native focus handoffs can omit the destination. Pointer dismissals are
    // already handled above, so only a confirmed focus departure closes here.
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <span id="pdf-brush-label">Brush</span>
    <button ref={button} type="button" className="pdf-brush-trigger" aria-haspopup="listbox"
      aria-expanded={open} aria-controls={open ? 'pdf-brush-options' : undefined}
      aria-labelledby="pdf-brush-label pdf-brush-current" disabled={disabled} onClick={() => setOpen(previous => !previous)}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); }
        if (open && event.key === 'Escape') { event.preventDefault(); close(); }
      }}>
      <img alt="" src={brushArt[brush].url} /><span id="pdf-brush-current">{brushes[brush].label}</span><Icon name="chevron" />
    </button>
    {open && <div className="pdf-brush-options" id="pdf-brush-options" role="listbox" aria-labelledby="pdf-brush-label">
      {options.map((value,index) => <button key={value} ref={node => { entries.current[index] = node; }} type="button"
        role="option" aria-selected={brush===value} tabIndex={-1} disabled={disabled} onKeyDown={event => menuKeys(event,index)}
        onClick={() => { choose(value); close(); }}>
        <img alt="" src={brushArt[value].url} /><span>{brushes[value].label}</span>
      </button>)}
    </div>}
  </div>;
}
