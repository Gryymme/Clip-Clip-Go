import {useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject} from 'react';
import {invoke, isTauri} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {insideDrop} from '../converter/drop';
import SavedSignatures, {DeleteSavedSignatureDialog, useSavedSignatures, type SavedKey} from './SavedSignatures';
import {unsupportedNotice} from './signatureNotice';
import AppDialog from '../components/AppDialog';
import Icon from '../components/Icon';
import {colors, type Color} from './model';
import {drawAction, emptyHistory, pad, signatureTabs, tabForKey, usableDrawing, type Asset, type Point, type Sensitivity, type SignatureTab, type Stroke} from './signatureModel';

type ImagePreview = {id:number; preview:string|null; issue:string|null};
type UploadAnswer = {kind:'ready'; image:ImagePreview} | {kind:'unsupported'} | {kind:'rejected'; issue:string};
type DropEvent = {kind:'over' | 'leave' | 'drop'; position:Point|null; token:number|null};
const tabInfo = {saved:['bookmark','Saved'], draw:['signature','Draw'], upload:['upload','Upload image']} as const;
const message = (cause:unknown) => typeof cause === 'string' ? cause : 'Could not process the signature. Try again.';

function StrokeInk({stroke}:{stroke:Stroke}) {
  const first = stroke.points[0];
  const color = colors[stroke.color];
  return stroke.points.length === 1
    ? <circle cx={first.x} cy={first.y} r={pad.radius} fill={color} />
    : <polyline points={stroke.points.map(point => point.x + ',' + point.y).join(' ')}
      fill="none" stroke={color} strokeWidth={pad.radius * 2} strokeLinecap="round" strokeLinejoin="round" />;
}

export function SignatureUploadPanel({image,sensitivity,pending,dropArea,dropOver,upload,adjust,invalidDrop}:{
  image?:ImagePreview; sensitivity:Sensitivity; pending:boolean; dropArea:RefObject<HTMLDivElement | null>; dropOver:boolean;
  upload:() => void; adjust:(value:Sensitivity) => void; invalidDrop:() => void;
}) {
  return <>
    <div className="signature-upload-area" ref={dropArea} data-drag-over={dropOver}
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault();
        if (!pending && !Array.from(event.dataTransfer.types).includes('Files')) invalidDrop();
      }}>
      {image?.preview
        ? <img className="signature-upload-preview" src={image.preview} alt="Extracted signature on a transparency grid" />
        : <div className="signature-upload-prompt">
          <button type="button" className="button button-primary" disabled={pending} onClick={upload}>Upload image</button>
          <p className="field-help">Or drop images here. Choose a still image up to 8 MiB, one million pixels and 2,048 pixels per side.</p>
        </div>}
    </div>
    {image && <>
      <div className="signature-upload-controls">
        <label className="signature-sensitivity"><span>Background removal</span>
          <select value={sensitivity} disabled={pending} onChange={event => adjust(event.currentTarget.value as Sensitivity)}>
            <option value="faint">Keep faint ink</option><option value="standard">Standard</option><option value="clean">Clean edges</option>
          </select>
        </label>
        {image.preview && <button type="button" className="button button-secondary" disabled={pending} onClick={upload}>Replace image</button>}
      </div>
      {image.issue && <p className="selection-error" role="alert">{image.issue}</p>}
    </>}
  </>;
}

export default function CreateSignatureDialog({onClosed}:{onClosed:(asset?:Asset) => void}) {
  const [tab, setTab] = useState<SignatureTab>('saved');
  const [keyboardTab, setKeyboardTab] = useState(false);
  const [saved, setSaved] = useState<SavedKey>();
  const [deleting, setDeleting] = useState<SavedKey>();
  const signatures = useSavedSignatures(tab === 'saved');
  const [dropOver, setDropOver] = useState(false);
  const [color, setColor] = useState<Color>('black');
  const [history, setHistory] = useState(emptyHistory);
  const [live, setLive] = useState<Stroke>();
  const [image, setImage] = useState<ImagePreview>();
  const [sensitivity, setSensitivity] = useState<Sensitivity>('standard');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);
  const pointer = useRef<{id:number; stroke:Stroke; remaining:number} | null>(null);
  const result = useRef<Asset | undefined>(undefined);
  const tabs = useRef<Partial<Record<SignatureTab, HTMLButtonElement | null>>>({});
  const dropArea = useRef<HTMLDivElement>(null);
  const panelBody = useRef<HTMLDivElement>(null);
  const toast = useRef<HTMLDivElement>(null);
  const announcement = useRef<HTMLSpanElement>(null);
  const notice = useRef<ReturnType<typeof unsupportedNotice> | null>(null);
  const uploadRef = useRef<(token:number) => void>(() => {});
  const returnFocus = useRef(false);
  useEffect(() => {
    if (!deleting && returnFocus.current) {
      returnFocus.current = false;
      tabs.current.saved?.focus({preventScroll:true});
    }
  }, [deleting]);
  const frame = useRef(0);
  useEffect(() => {
    const node = toast.current;
    const liveRegion = announcement.current;
    if (!node || !liveRegion) return;
    notice.current = unsupportedNotice(
      () => {
        if (typeof node.showPopover === 'function') {
          if (!node.matches(':popover-open')) node.showPopover();
        } else node.dataset.fallback = 'true';
        node.dataset.shown = 'true';
        liveRegion.textContent = 'File not supported';
      },
      () => { node.dataset.shown = 'false'; },
      () => {
        if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) node.hidePopover();
        liveRegion.textContent = '';
      },
    );
    return () => {
      notice.current?.dispose();
      notice.current = null;
      cancelAnimationFrame(frame.current);
    };
  }, []);

  useEffect(() => {
    if (tab !== 'upload' || !isTauri()) return;
    let active = true;
    let stop:(() => void) | undefined;
    void listen<DropEvent>('sign-signature-drop', ({payload}) => {
      if (!active) return;
      const rect = dropArea.current?.getBoundingClientRect();
      const hit = Boolean(payload.position && rect && insideDrop(payload.position,rect,window.devicePixelRatio));
      setDropOver(hit && payload.kind === 'over' && !operation.current);
      if (hit && payload.kind === 'drop' && payload.token !== null) uploadRef.current(payload.token);
    }).then(unlisten => {
      if (active) stop = unlisten;
      else unlisten();
    }).catch(() => { if (active) setError('Drag and drop is unavailable. Use Upload.'); });
    return () => { active = false; stop?.(); };
  }, [tab]);

  function changeTab(next:SignatureTab, keyboard:boolean) {
    if (next === tab) return;
    if (panelBody.current) panelBody.current.scrollTop = 0;
    setKeyboardTab(keyboard);
    setTab(next);
    setSaved(undefined);
    setDropOver(false);
    setError('');
  }

  function selectTab(event:KeyboardEvent<HTMLButtonElement>) {
    const next = tabForKey(tab,event.key);
    if (!next) return;
    event.preventDefault();
    changeTab(next,true);
    tabs.current[next]?.focus();
  }

  function padPoint(event:Pick<globalThis.PointerEvent, 'clientX' | 'clientY'>, rect:DOMRect):Point {
    return {
      x:Math.min(pad.width, Math.max(0, (event.clientX - rect.left) * pad.width / rect.width)),
      y:Math.min(pad.height, Math.max(0, (event.clientY - rect.top) * pad.height / rect.height)),
    };
  }

  function start(event:PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || operation.current || pointer.current || history.strokes.length >= pad.maxStrokes) return;
    const remaining = pad.maxPoints - history.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
    if (remaining <= 0) return;
    event.preventDefault();
    const stroke = {color, points:[padPoint(event.nativeEvent,event.currentTarget.getBoundingClientRect())]};
    pointer.current = {id:event.pointerId, stroke, remaining};
    setLive(stroke);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function draw(event:PointerEvent<SVGSVGElement>) {
    const active = pointer.current;
    if (!active || active.id !== event.pointerId || active.stroke.points.length >= active.remaining) return;
    const {points} = active.stroke;
    const samples = event.nativeEvent.getCoalescedEvents?.();
    const rect = event.currentTarget.getBoundingClientRect();
    for (const sample of (samples?.length ? samples : [event.nativeEvent])) {
      const point = padPoint(sample, rect);
      const previous = points[points.length - 1];
      if (Math.hypot(previous.x - point.x, previous.y - point.y) >= 0.65) points.push(point);
      if (points.length >= active.remaining) break;
    }
    if (!frame.current) frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (pointer.current === active) setLive({...active.stroke, points:[...points]});
    });
  }

  function finish(event:PointerEvent<SVGSVGElement>) {
    if (pointer.current?.id !== event.pointerId) return;
    if (event.type === 'pointerup') draw(event);
    const stroke = pointer.current.stroke;
    pointer.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setHistory(previous => drawAction(previous, stroke));
    setLive(undefined);
  }

  async function run(work:() => Promise<void>) {
    if (operation.current || pointer.current) return;
    operation.current = true;
    setPending(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setPending(false);
      operation.current = false;
    }
  }

  function upload(token?:number) {
    void run(async () => {
      const picked = await (token === undefined
        ? invoke<UploadAnswer|null>('pick_signature_image', {sensitivity})
        : invoke<UploadAnswer>('read_dropped_signature_image', {token,sensitivity}));
      if (!picked) return;
      if (picked.kind === 'unsupported') { notice.current?.display(); return; }
      if (picked.kind === 'rejected') { setError(picked.issue); return; }
      setImage(picked.image);
    });
  }
  uploadRef.current = upload;

  function finishDelete(deleted:boolean) {
    if (deleted && deleting) {
      signatures.removed(deleting);
      if (saved?.token === deleting.token) setSaved(undefined);
      returnFocus.current = true;
    }
    setDeleting(undefined);
  }

  function adjust(value:Sensitivity) {
    if (!image) return;
    void run(async () => {
      const next = await invoke<ImagePreview>('adjust_signature_image', {id:image.id, sensitivity:value});
      setImage(next);
      setSensitivity(value);
    });
  }

  const usable = tab === 'saved' ? Boolean(saved) : tab === 'draw' ? usableDrawing(history.strokes) : Boolean(image?.preview);
  return <><AppDialog title="Create signature" pending={pending} onClosed={() => {
    if (image) void invoke('release_signature_resource', {id:image.id}).catch(() => {});
    onClosed(result.current);
  }}>{({close}) => <div className="signature-create">
    <div className="signature-tabs-inset"><div role="tablist" aria-label="Signature method" className="signature-tabs" data-keyboard={keyboardTab}
      style={{'--signature-tab':signatureTabs.indexOf(tab)} as CSSProperties}>
      {signatureTabs.map(name => <button key={name} ref={node => { tabs.current[name] = node; }}
        autoFocus={name === 'saved'} type="button" role="tab" id={'signature-tab-' + name} aria-controls={'signature-' + name}
        aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} disabled={pending || !!live}
        onClick={event => changeTab(name,event.detail === 0)} onKeyDown={selectTab}><Icon name={tabInfo[name][0]} />{tabInfo[name][1]}</button>)}
    </div></div>
    <div className="signature-dialog-body" ref={panelBody}>
    <div id="signature-saved" role="tabpanel" aria-labelledby="signature-tab-saved" hidden={tab !== 'saved'}>
      <SavedSignatures library={signatures.library} selected={saved} disabled={pending}
        onSelect={setSaved} reload={() => { setSaved(undefined); signatures.reload(); }} onDelete={setDeleting} />
    </div>
    <div className="signature-draw-panel" id="signature-draw" role="tabpanel" aria-labelledby="signature-tab-draw" hidden={tab !== 'draw'}>
      <div className="signature-colors" role="group" aria-label="Ink color">
        {(Object.keys(colors) as Color[]).map(ink => <button key={ink} type="button" className="sign-tool-button"
          aria-label={ink.charAt(0).toUpperCase() + ink.slice(1)} aria-pressed={ink === color} disabled={pending || !!live}
          onClick={() => setColor(ink)}><span className="sign-color-sample" style={{background:colors[ink]}} /></button>)}
      </div>
      <div className="signature-pad">
        <svg viewBox="0 0 640 220" aria-label="Signature drawing area" role="img"
          onPointerDown={start} onPointerMove={draw} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
          {history.strokes.map((stroke,index) => <StrokeInk key={index} stroke={stroke} />)}
          {live && <StrokeInk stroke={live} />}
        </svg>
        <span aria-hidden="true">Draw here</span>
      </div>
      <div className="signature-draw-actions">
        <button type="button" className="button button-secondary" aria-label="Undo stroke" title="Undo" disabled={pending || !!live || !history.past.length}
          onClick={() => setHistory(value => drawAction(value,'undo'))}><Icon name="undo" /></button>
        <button type="button" className="button button-secondary" aria-label="Redo stroke" title="Redo" disabled={pending || !!live || !history.future.length}
          onClick={() => setHistory(value => drawAction(value,'redo'))}><Icon name="redo" /></button>
        <button type="button" className="button button-secondary" disabled={pending || !!live || !history.strokes.length}
          onClick={() => setHistory(value => drawAction(value,'clear'))}>Clear</button>
      </div>
      {(history.strokes.length >= pad.maxStrokes || history.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) >= pad.maxPoints) &&
        <p className="field-help" role="status">Drawing limit reached. Undo a stroke or clear the pad to continue.</p>}
    </div>
    <div id="signature-upload" role="tabpanel" aria-labelledby="signature-tab-upload" hidden={tab !== 'upload'}>
      <SignatureUploadPanel image={image} sensitivity={sensitivity} pending={pending} dropArea={dropArea}
        dropOver={dropOver} upload={() => upload()} adjust={adjust}
        invalidDrop={() => { if (!operation.current) notice.current?.display(); }} />
    </div>
    </div>
    <div className="signature-create-actions">
      {error && <p className="selection-error signature-operation-error" role="alert">{error}</p>}
      {pending && <span role="status">Processing signature…</span>}
      <button type="button" className="button button-primary" disabled={!usable || pending || !!live}
        onClick={() => void run(async () => {
          if (tab === 'saved') {
            if (!saved) return;
            result.current = await invoke<Asset>('use_saved_signature',{key:saved});
          } else {
            const input = tab === 'draw' ? {kind:'draw', strokes:history.strokes} : {kind:'image', id:image?.id, sensitivity};
            result.current = await invoke<Asset>('create_signature_asset', {input});
          }
          close();
        })}>{tab === 'saved' ? 'Use signature' : 'Create'}</button>
    </div>
    <span ref={announcement} className="sr-only" role="status" aria-atomic="true" />
    <div ref={toast} className="signature-upload-notice" popover="manual" aria-hidden="true">File not supported</div>
  </div>}</AppDialog>
    {deleting && <DeleteSavedSignatureDialog signature={deleting} onClosed={finishDelete} />}
  </>;
}
