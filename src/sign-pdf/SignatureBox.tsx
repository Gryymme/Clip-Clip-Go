import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject} from 'react';
import {invoke} from '@tauri-apps/api/core';
import Icon from '../components/Icon';
import SignatureWeight from './SignatureWeight';
import {useAnchoredToolbar} from './useAnchoredToolbar';
import type {Color, PageSize} from './model';
import {AnnotationColorButton, AnnotationColors, retainCaret} from './AnnotationColor';
import {draggedRotation, movementKey, normalizedRotation, positionSignature, resetSignatureStyle, resizeSignature,
  rotationStep, signatureCenter, signatureInkClip, type Corner, type Point, type Signature, type Placement} from './signatureModel';

const cornerLabels = {nw:'top left', ne:'top right', sw:'bottom left', se:'bottom right'} as const;
const corners = Object.keys(cornerLabels) as Corner[];
const previewKey = ({assetId, weight, ink}:Signature) => assetId + ':' + weight + ':' + (ink ?? 'original');
export const signatureId = (id:number) => 'sign-signature-' + id;

type Preview = {url?:string; error?:string};

export function useSignaturePreviews(signatures:Signature[]) {
  const [cache, setCache] = useState<Record<string, Preview>>({});
  const running = useRef('');
  const desired = [...new Set(signatures.map(previewKey))];
  const desiredKey = desired.join(',');
  const latest = useRef(desiredKey);
  latest.current = desiredKey;
  useEffect(() => {
    const need = desiredKey ? desiredKey.split(',') : [];
    const missing = need.find(key => !cache[key]);
    if (!missing || running.current) return;
    running.current = missing;
    const [asset,step,color] = missing.split(':');
    const id = Number(asset), weight = Number(step);
    const ink = color === 'original' ? null : color as Color;
    function store(preview:Preview) {
      running.current = '';
      const wanted = latest.current.split(',');
      setCache(current => {
        const active = wanted.some(key => key.startsWith(id + ':'));
        const next = Object.fromEntries(Object.entries(current).filter(([key]) =>
          !key.startsWith(id + ':') || wanted.includes(key)));
        return active ? {...next,[missing!]:preview} : next;
      });
    }
    void invoke<string>('preview_signature_asset', {id,weight,ink}).then(
      url => store({url}),
      cause => store({error:typeof cause === 'string' ? cause : 'Could not preview this signature.'}),
    );
  }, [desiredKey,cache]);
  useEffect(() => {
    const ids = new Set((desiredKey ? desiredKey.split(',') : []).map(key => key.split(':')[0]));
    setCache(previous => {
      const next = Object.fromEntries(Object.entries(previous).filter(([key]) => ids.has(key.split(':')[0])));
      return Object.keys(next).length === Object.keys(previous).length ? previous : next;
    });
  }, [desiredKey]);
  return {
    preview(item:Signature):Preview {
      const key = previewKey(item);
      const current = cache[key] || {};
      const fallback = Object.entries(cache).reverse().find(([id, value]) =>
        id.startsWith(item.assetId + ':') && value.url)?.[1].url;
      return {url:current.url || fallback, error:current.error};
    },
    retry(item:Signature) {
      setCache(current => {
        const next = {...current};
        delete next[previewKey(item)];
        return next;
      });
    },
  };
}

export function SignatureBox({item,page,scale,preview,selected,disabled,select,change,retry}:{
  item:Signature; page:PageSize; scale:number; preview:Preview; selected:boolean; disabled:boolean;
  select:() => void; change:(patch:Partial<Signature>) => void; retry:() => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const drag = useRef<{start:Signature; pointer:number; point:Point; handle?:Corner | 'rotate'} | null>(null);
  const ratio = item.asset.height / item.asset.width;

  function point(event:PointerEvent) {
    const rect = node.current?.parentElement?.getBoundingClientRect();
    return {x:(event.clientX - (rect?.left ?? 0)) / scale, y:(event.clientY - (rect?.top ?? 0)) / scale};
  }

  function start(event:PointerEvent<HTMLElement>, handle?:Corner | 'rotate') {
    event.stopPropagation();
    if (disabled || event.button !== 0 || drag.current) return;
    event.preventDefault();
    select();
    event.currentTarget.focus({preventScroll:true});
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {start:item, pointer:event.pointerId, point:point(event), handle};
  }

  function adjust(base:Signature, delta:Point, corner?:Corner) {
    change(corner ? resizeSignature(base,corner,delta,ratio,page) :
      positionSignature({x:base.x + delta.x,y:base.y + delta.y},base.width,ratio,page));
  }

  function move(event:PointerEvent) {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    event.stopPropagation();
    const next = point(event);
    if (gesture.handle === 'rotate') {
      const center = signatureCenter(gesture.start,ratio);
      if (Math.hypot(next.x - center.x,next.y - center.y) * scale >= 2) {
        change({angle:draggedRotation(gesture.start.angle,center,gesture.point,next)});
      }
      return;
    }
    adjust(gesture.start, {x:next.x - gesture.point.x,y:next.y - gesture.point.y},gesture.handle);
  }

  function stop(event:PointerEvent) {
    if (drag.current?.pointer !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    drag.current = null;
  }

  function key(event:KeyboardEvent, corner?:Corner) {
    if (event.target !== event.currentTarget || disabled) return;
    if (event.altKey && event.key === 'F10') {
      event.preventDefault();
      document.querySelector<HTMLButtonElement>('.signature-toolbar button:not(:disabled)')?.focus();
      return;
    }
    if (!selected) return;
    const delta = movementKey(event.key,event.shiftKey);
    if (!delta) return;
    event.preventDefault();
    adjust(item,delta,corner);
  }

  return <div ref={node} id={signatureId(item.id)} className="sign-signature" data-active={selected}
    role="group" aria-label={'Signature on page ' + (item.page + 1)} tabIndex={disabled ? -1 : 0}
    style={{left:item.x * scale, top:item.y * scale, width:item.width * scale, height:item.width * ratio * scale, rotate:item.angle + 'deg'}}
    onFocus={event => { if (event.target === event.currentTarget && !disabled) select(); }}
    onPointerDown={event => { if (event.target === event.currentTarget) start(event); }}
    onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onClick={event => event.stopPropagation()} onKeyDown={key}>
    {preview.url && <img draggable={false} alt="" src={preview.url} style={{clipPath:signatureInkClip(item,ratio,page)}} />}
    {!preview.url && !preview.error && <span aria-hidden="true" className="signature-loading" />}
    {preview.error && <button type="button" className="signature-preview-error" title={preview.error}
      aria-label="Retry signature preview" disabled={disabled} onClick={retry}>!</button>}
    {selected && corners.map(corner => <button key={corner} type="button" className={'signature-corner signature-corner-' + corner}
      aria-label={'Resize signature from ' + cornerLabels[corner]} title="Drag or use arrow keys to resize" disabled={disabled}
      onPointerDown={event => start(event,corner)} onKeyDown={event => key(event,corner)} />)}
    {selected && corners.map(corner => <button key={'rotate-' + corner} type="button" className={'signature-corner signature-corner-' + corner + ' signature-rotate'}
      aria-label={'Rotate signature from ' + cornerLabels[corner]} title="Drag to rotate" disabled={disabled} tabIndex={-1}
      onPointerDown={event => start(event,'rotate')}
      onClick={event => { if (event.detail === 0) change({angle:normalizedRotation(item.angle + rotationStep)}); }}>
      <Icon name="rotateRight" />
    </button>)}
    {selected && <button type="button" className="signature-rotation-handle sign-tool-button"
      aria-label="Rotate signature" title="Drag to rotate. Use Left or Right for 15° steps." disabled={disabled}
      onPointerDown={event => start(event,'rotate')}
      onClick={event => { if (event.detail === 0) change({angle:normalizedRotation(item.angle + rotationStep)}); }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        change({angle:normalizedRotation(item.angle + (event.key === 'ArrowLeft' ? -rotationStep : rotationStep))});
      }}><Icon name="rotateRight" /></button>}
  </div>;
}

export function SignatureToolbar({item,scroll,disabled,change,remove}:{
  item:Signature; scroll:RefObject<HTMLDivElement|null>; disabled:boolean;
  change:(patch:Partial<Placement>) => void; remove:() => void;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  const [panel,setPanel] = useState<'color'|'weight'|null>(null);
  useAnchoredToolbar(toolbar,scroll,signatureId(item.id),'.signature-corner, .signature-rotation-handle');
  return <div ref={toolbar} className="sign-text-toolbar signature-toolbar" role="group" aria-label="Signature controls"
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPanel(null);
        document.getElementById(signatureId(item.id))?.focus({preventScroll:true});
      }
    }}>
    <div className="sign-toolbar-row">
      <AnnotationColorButton label="Signature ink color" color={item.ink ?? (!item.asset.isImage ? item.asset.initialInk ?? null : null)}
        expanded={panel === 'color'} disabled={disabled} toggle={() => setPanel(panel === 'color' ? null : 'color')} />
      <button type="button" className="sign-tool-button" aria-label="Stroke weight" title="Stroke weight"
        aria-expanded={panel === 'weight'} disabled={disabled} onPointerDown={retainCaret}
        onClick={() => setPanel(panel === 'weight' ? null : 'weight')}><Icon name="lineWeight" /></button>
      <button type="button" className="sign-tool-button" aria-label="Reset signature style" title="Reset signature style"
        disabled={disabled} onPointerDown={retainCaret} onClick={() => change(resetSignatureStyle(item.asset))}><Icon name="reset" /></button>
      <button type="button" className="sign-tool-button sign-delete" aria-label="Delete signature" title="Delete signature"
        disabled={disabled} onClick={remove}><Icon name="trash" /></button>
    </div>
    {panel === 'color' && <AnnotationColors label="Signature ink colors" color={item.ink} disabled={disabled}
      choose={ink => change({ink})} original={() => change({ink:null})} />}
    {panel === 'weight' && <div className="sign-toolbar-panel">
      <SignatureWeight weight={item.weight} change={weight => change({weight})} disabled={disabled} />
    </div>}
  </div>;
}
