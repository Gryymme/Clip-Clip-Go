import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject} from 'react';
import {invoke} from '@tauri-apps/api/core';
import Icon from '../components/Icon';
import {useAnchoredToolbar} from './useAnchoredToolbar';
import {colors, type Color, type PageSize} from './model';
import {draggedRotation, maxWeight, movementKey, normalizedRotation, positionSignature, resizeSignature,
  rotationStep, signatureCenter, signatureInkClip, weightStepPercent, type Corner, type Point, type Signature, type SignatureInk} from './signatureModel';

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
    role="group" aria-label={'Signature on page ' + (item.page + 1)} tabIndex={0}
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
  </div>;
}

export function SignatureToolbar({item,scroll,disabled,change,changeInk,rotate,remove}:{
  item:Signature; scroll:RefObject<HTMLDivElement|null>; disabled:boolean;
  change:(weight:number) => void; changeInk:(ink:SignatureInk) => void; rotate:(angle:number) => void; remove:() => void;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  useAnchoredToolbar(toolbar,scroll,signatureId(item.id),28);
  return <div ref={toolbar} className="sign-text-toolbar signature-toolbar" role="group" aria-label="Signature controls"
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        document.getElementById(signatureId(item.id))?.focus({preventScroll:true});
      }
    }}>
    <div className="sign-toolbar-row">
      <span>Stroke weight</span>
      <button type="button" className="sign-tool-button" aria-label="Decrease stroke weight" disabled={disabled || item.weight === 0}
        onClick={() => change(item.weight - 1)}>−</button>
      <output aria-label="Stroke weight" title="Extra radius as a percentage of the placed width">{item.weight ? '+' + (item.weight * weightStepPercent).toFixed(2) + '%' : 'Original'}</output>
      <button type="button" className="sign-tool-button" aria-label="Increase stroke weight" disabled={disabled || item.weight >= maxWeight}
        onClick={() => change(item.weight + 1)}>+</button>
      <button type="button" className="sign-tool-button sign-delete" aria-label="Delete signature" title="Delete signature"
        disabled={disabled} onClick={remove}><Icon name="trash" /></button>
    </div>
    <div className="sign-toolbar-panel" role="group" aria-label="Signature rotation">
      <button type="button" className="sign-tool-button" aria-label="Rotate signature counterclockwise 15 degrees"
        title="Rotate counterclockwise 15°" disabled={disabled} onClick={() => rotate(normalizedRotation(item.angle - rotationStep))}>
        <Icon name="rotateLeft" />
      </button>
      <output aria-label="Signature angle">{Number(item.angle.toFixed(1)) % 360}°</output>
      <button type="button" className="sign-tool-button" aria-label="Rotate signature clockwise 15 degrees"
        title="Rotate clockwise 15°" disabled={disabled} onClick={() => rotate(normalizedRotation(item.angle + rotationStep))}>
        <Icon name="rotateRight" />
      </button>
    </div>
    {item.asset.isImage && <div className="sign-toolbar-panel" role="group" aria-label="Signature ink color">
      {(Object.keys(colors) as Color[]).map(ink => <button key={ink} type="button" className="sign-tool-button"
        aria-label={ink.charAt(0).toUpperCase() + ink.slice(1)} title={ink.charAt(0).toUpperCase() + ink.slice(1)}
        aria-pressed={item.ink === ink} disabled={disabled} onClick={() => changeInk(ink)}>
        <span className="sign-color-sample" style={{background:colors[ink]}} />
      </button>)}
      <button type="button" className="sign-tool-button" aria-pressed={item.ink === null}
        disabled={disabled} onClick={() => changeInk(null)}>Original color</button>
    </div>}
  </div>;
}
