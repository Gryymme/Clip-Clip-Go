import {useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject, type ReactNode} from 'react';
import {invoke, isTauri} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {insideDrop} from '../converter/drop';
import SavedSignatures, {DeleteSavedSignatureDialog, useSavedSignatures, type SavedKey} from './SavedSignatures';
import {unsupportedNotice} from './signatureNotice';
import AppDialog from '../components/AppDialog';
import Icon from '../components/Icon';
import {colors, type Color} from './model';
import {drawAction, emptyHistory, maxWeight, pad, signaturePadRadius, signatureTabs, tabForKey, usableDrawing, type Asset, type Point, type Sensitivity, type SignatureTab, type Stroke} from './signatureModel';

type ImagePreview = {id:number; preview:string|null; issue:string|null};
type UploadAnswer = {kind:'ready'; image:ImagePreview} | {kind:'unsupported'} | {kind:'rejected'; issue:string};
type ImageStyle = {sensitivity:Sensitivity; weight:number; ink:Color|null};
const defaultImageStyle:ImageStyle = {sensitivity:'standard',weight:0,ink:'black'};
const imageHistoryLimit = 32;
type DropEvent = {kind:'over' | 'leave' | 'drop'; position:Point|null; token:number|null};
const drawColors = ['black','blue','green','red'] as const;
const tabInfo = {saved:['bookmark','Saved'], draw:['signature','Draw'], upload:['upload','Upload image']} as const;
const message = (cause:unknown) => typeof cause === 'string' ? cause : 'Could not process the signature. Try again.';

function StrokeInk({stroke,radius}:{stroke:Stroke; radius:number}) {
  const first = stroke.points[0];
  const color = colors[stroke.color];
  return stroke.points.length === 1
    ? <circle cx={first.x} cy={first.y} r={radius} fill={color} />
    : <polyline points={stroke.points.map(point => point.x + ',' + point.y).join(' ')}
      fill="none" stroke={color} strokeWidth={radius * 2} strokeLinecap="round" strokeLinejoin="round" />;
}

function SignatureStyle({ink,weight,disabled,includeOriginal,choose,resize}:{
  ink:Color|null; weight:number; disabled:boolean; includeOriginal:boolean;
  choose:(ink:Color|null)=>void; resize:(weight:number)=>void;
}) {
  const width = signaturePadRadius(weight) * 2;
  return <div className="signature-draw-style">
    <div className="signature-colors" role="group" aria-label="Ink color">
      {drawColors.map(color => <button key={color} type="button" className="sign-tool-button"
        aria-label={color[0].toUpperCase() + color.slice(1)} aria-pressed={ink === color} disabled={disabled}
        onClick={() => choose(color)}><span className="sign-color-sample" style={{background:colors[color]}} /></button>)}
      {includeOriginal && <button type="button" className="sign-tool-button signature-original-color" aria-label="Original color" title="Original color"
        aria-pressed={ink === null} disabled={disabled} onClick={() => choose(null)}>Original color</button>}
    </div>
    <div className="signature-draw-weight">
      <input type="range" aria-label="Signature stroke weight" min={-maxWeight} max={maxWeight} step={1}
        value={weight} aria-valuetext={weight === 0 ? 'Original' : Math.abs(weight) + ' steps ' + (weight < 0 ? 'thinner' : 'thicker')}
        disabled={disabled} onChange={event => resize(event.currentTarget.valueAsNumber)} />
      <svg className="signature-width-sample" viewBox="0 0 48 24" aria-hidden="true" style={{'--sample-width':width} as CSSProperties}>
        <path data-black-sample={ink === 'black'} d="M5 15 C18 2 26 24 43 10" fill="none"
          stroke={ink ? colors[ink] : 'currentColor'} strokeWidth={width} strokeLinecap="round" />
      </svg>
    </div>
  </div>;
}

function SignatureActions({undo,redo,children}:{undo?:()=>void;redo?:()=>void;children:ReactNode}) {
  return <div className="signature-draw-actions">
    <button type="button" className="button button-secondary" aria-label="Undo stroke" title="Undo" disabled={!undo}
      onClick={undo}><Icon name="undo" /></button>
    <button type="button" className="button button-secondary" aria-label="Redo stroke" title="Redo" disabled={!redo}
      onClick={redo}><Icon name="redo" /></button>
    {children}
  </div>;
}

export function SignatureUploadPanel({image,pending,dropArea,dropOver,upload,invalidDrop,
  ink='black',weight=0,choose=()=>{},resize=()=>{},undo,redo}:{
  image?:ImagePreview; pending:boolean; dropArea:RefObject<HTMLDivElement | null>; dropOver:boolean;
  upload:() => void; invalidDrop:() => void; ink?:Color|null; weight?:number; choose?:(ink:Color|null)=>void;
  resize?:(weight:number)=>void; undo?:()=>void; redo?:()=>void;
}) {
  return <div className="signature-method-box signature-upload-box" ref={dropArea} data-drag-over={dropOver}
    onDragOver={event => event.preventDefault()}
    onDrop={event => {
      event.preventDefault();
      if (!pending && !Array.from(event.dataTransfer.types).includes('Files')) invalidDrop();
    }}>
    {image?.preview ? <>
      <SignatureStyle ink={ink} weight={weight} disabled={pending} includeOriginal choose={choose} resize={resize} />
      <div className="signature-pad signature-image-pad">
        <img className="signature-upload-preview" src={image.preview} alt="Extracted signature" />
        <span>Signature preview</span>
      </div>
      <SignatureActions undo={undo} redo={redo}>
        <button type="button" className="button button-secondary" disabled={pending} onClick={upload}>Replace image</button>
      </SignatureActions>
    </> : <div className="signature-upload-area">
      <div className="signature-upload-prompt">
        <button type="button" className="button button-primary" disabled={pending} onClick={upload}>Upload image</button>
        <p className="field-help">Or drop images here. Choose a still image up to 8 MiB, one million pixels and 2,048 pixels per side.</p>
      </div>
    </div>}
  </div>;
}

export function SignatureUploadActions({sensitivity,pending,adjust,help}:{
  sensitivity:Sensitivity; pending:boolean; adjust:(value:Sensitivity)=>void; help:()=>void;
}) {
  return <div className="signature-sensitivity">
    <label className="dropdown-label" htmlFor="signature-background">Background removal</label>
    <button type="button" className="sign-tool-button" aria-label="Learn more about background removal" title="Learn more"
      disabled={pending} onClick={event => { event.currentTarget.focus({preventScroll:true}); help(); }}>
      <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.2 1-1.5 1.3-1.5 2.5m0 3h.01" />
      </svg>
    </button>
    <select id="signature-background" value={sensitivity} disabled={pending} onChange={event => adjust(event.currentTarget.value as Sensitivity)}>
      <option value="faint">Keep faint ink</option><option value="standard">Standard</option><option value="clean">Clean edges</option>
    </select>
  </div>;
}

export function BackgroundRemovalHelp({onClosed}:{onClosed:()=>void}) {
  return <AppDialog title="Background removal" onClosed={onClosed}>{() =>
    <dl className="signature-removal-help">
      <dt><strong>Keep faint ink</strong></dt><dd>Try this for light strokes. It keeps strokes close in color to the paper and can leave some paper residue.</dd>
      <dt><strong>Standard</strong></dt><dd>Start here for most signatures. It balances keeping ink with removing the paper background.</dd>
      <dt><strong>Clean edges</strong></dt><dd>Try this if paper residue is still visible. It removes more near-background pixels and can remove faint strokes too.</dd>
    </dl>
  }</AppDialog>;
}

export default function CreateSignatureDialog({onClosed}:{onClosed:(asset?:Asset) => void}) {
  const [tab, setTab] = useState<SignatureTab>('saved');
  const [keyboardTab, setKeyboardTab] = useState(false);
  const [saved, setSaved] = useState<SavedKey>();
  const [renaming,setRenaming] = useState(false);
  const [deleting, setDeleting] = useState<SavedKey>();
  const signatures = useSavedSignatures(tab === 'saved');
  const [dropOver, setDropOver] = useState(false);
  const [color, setColor] = useState<Color>('black');
  const [history, setHistory] = useState(emptyHistory);
  const [live, setLive] = useState<Stroke>();
  const [image, setImage] = useState<ImagePreview>();
  const [showHelp, setShowHelp] = useState(false);
  const [drawWeight,setDrawWeight] = useState(0);
  const [imageStyle,setImageStyle] = useState(defaultImageStyle);
  const [imageWeight,setImageWeight] = useState(0);
  const [imageHistory,setImageHistory] = useState<{past:ImageStyle[];future:ImageStyle[]}>({past:[],future:[]});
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
    if (tab !== 'upload' || showHelp || !isTauri()) return;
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
    }).catch(() => { if (active) setError('Drag and drop is unavailable. Use Upload image.'); });
    return () => { active = false; stop?.(); };
  }, [tab,showHelp]);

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
    const scale = Math.min(rect.width / pad.width, rect.height / pad.height);
    return {
      x:Math.min(pad.width, Math.max(0, (event.clientX - rect.left - (rect.width - pad.width * scale) / 2) / scale)),
      y:Math.min(pad.height, Math.max(0, (event.clientY - rect.top - (rect.height - pad.height * scale) / 2) / scale)),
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
        ? invoke<UploadAnswer|null>('pick_signature_image', imageStyle)
        : invoke<UploadAnswer>('read_dropped_signature_image', {token,...imageStyle}));
      if (!picked) return;
      if (picked.kind === 'unsupported') { notice.current?.display(); return; }
      if (picked.kind === 'rejected') { setError(picked.issue); return; }
      setImage(picked.image);
      setImageHistory({past:[],future:[]});
    });
  }
  uploadRef.current = token => { if (imageWeight === imageStyle.weight) upload(token); };

  function finishDelete(deleted:boolean) {
    if (deleted && deleting) {
      signatures.removed(deleting);
      if (saved?.token === deleting.token) setSaved(undefined);
      returnFocus.current = true;
    }
    setDeleting(undefined);
  }

  async function editImage(next:ImageStyle, action:'edit'|'undo'|'redo' = 'edit') {
    if (!image || operation.current || (next.weight === imageStyle.weight && next.ink === imageStyle.ink && next.sensitivity === imageStyle.sensitivity)) return;
    await run(async () => {
      try {
        const updated = await invoke<ImagePreview>('adjust_signature_image', {id:image.id,...next});
        if (!updated.preview) throw updated.issue || 'Could not adjust the image.';
        setImage(updated);
        setImageStyle(next);
        setImageHistory(({past,future}) => action === 'undo'
          ? {past:past.slice(0,-1),future:[imageStyle,...future]}
          : {past:[...past,imageStyle].slice(-imageHistoryLimit),future:action === 'redo' ? future.slice(1) : []});
        setImageWeight(next.weight);
      } catch (cause) {
        setImageWeight(imageStyle.weight);
        throw cause;
      }
    });
  }

  const imageWeightPending = imageWeight !== imageStyle.weight;
  useEffect(() => {
    if (!imageWeightPending || pending) return;
    const timer = setTimeout(() => void editImage({...imageStyle,weight:imageWeight}),140);
    return () => clearTimeout(timer);
  }, [imageWeightPending,imageWeight,pending]);

  const radius = signaturePadRadius(drawWeight);
  const showUploadActions = tab === 'upload' && Boolean(image);
  const operationIssue = error || (tab === 'upload' ? image?.issue : undefined);
  const usable = tab === 'saved' ? Boolean(saved) : tab === 'draw' ? usableDrawing(history.strokes) : Boolean(image?.preview);
  return <><AppDialog title="Create signature" pending={pending || renaming} onClosed={() => {
    if (image) void invoke('release_signature_resource', {id:image.id}).catch(() => {});
    onClosed(result.current);
  }}>{({close}) => <div className="signature-create">
    <div className="signature-tabs-inset"><div role="tablist" aria-label="Signature method" className="signature-tabs" data-keyboard={keyboardTab}
      style={{'--signature-tab':signatureTabs.indexOf(tab)} as CSSProperties}>
      {signatureTabs.map(name => <button key={name} ref={node => { tabs.current[name] = node; }}
        autoFocus={name === 'saved'} type="button" role="tab" id={'signature-tab-' + name} aria-controls={'signature-' + name}
        aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} disabled={pending || renaming || !!live || imageWeightPending}
        onClick={event => changeTab(name,event.detail === 0)} onKeyDown={selectTab}><Icon name={tabInfo[name][0]} />{tabInfo[name][1]}</button>)}
    </div></div>
    <div className="signature-dialog-body" ref={panelBody}>
    <div id="signature-saved" role="tabpanel" aria-labelledby="signature-tab-saved" hidden={tab !== 'saved'}>
      <SavedSignatures library={signatures.library} selected={saved} disabled={pending || renaming}
        onRename={signatures.rename} onRenaming={setRenaming} onSelect={setSaved} reload={() => { setSaved(undefined); signatures.reload(); }} onDelete={setDeleting} />
    </div>
    <div className="signature-method-box signature-draw-panel" id="signature-draw" role="tabpanel" aria-labelledby="signature-tab-draw" hidden={tab !== 'draw'}>
      <SignatureStyle ink={color} weight={drawWeight} disabled={pending || !!live} includeOriginal={false}
        choose={ink => { if (ink) setColor(ink); }} resize={setDrawWeight} />
      <div className="signature-pad">
        <svg viewBox="0 0 640 220" aria-label="Signature drawing area" role="img"
          onPointerDown={start} onPointerMove={draw} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
          {history.strokes.map((stroke,index) => <StrokeInk key={index} stroke={stroke} radius={radius} />)}
          {live && <StrokeInk stroke={live} radius={radius} />}
        </svg>
        <span aria-hidden="true">Draw here</span>
      </div>
      <SignatureActions
        undo={!pending && !live && history.past.length ? () => setHistory(value => drawAction(value,'undo')) : undefined}
        redo={!pending && !live && history.future.length ? () => setHistory(value => drawAction(value,'redo')) : undefined}>
        <button type="button" className="button button-secondary" disabled={pending || !!live || !history.strokes.length}
          onClick={() => setHistory(value => drawAction(value,'clear'))}>Clear</button>
      </SignatureActions>
      {(history.strokes.length >= pad.maxStrokes || history.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) >= pad.maxPoints) &&
        <p className="field-help" role="status">Drawing limit reached. Undo a stroke or clear the pad to continue.</p>}
    </div>
    <div id="signature-upload" role="tabpanel" aria-labelledby="signature-tab-upload" hidden={tab !== 'upload'}>
      <SignatureUploadPanel image={image} pending={pending} dropArea={dropArea}
        dropOver={dropOver} upload={() => { if (!imageWeightPending) upload(); }}
        ink={imageStyle.ink} weight={imageWeight} resize={setImageWeight}
        choose={ink => { if (!imageWeightPending) void editImage({...imageStyle,ink}); }}
        undo={!pending && !imageWeightPending && imageHistory.past.length ? () => void editImage(imageHistory.past[imageHistory.past.length-1],'undo') : undefined}
        redo={!pending && !imageWeightPending && imageHistory.future.length ? () => void editImage(imageHistory.future[0],'redo') : undefined}
        invalidDrop={() => { if (!operation.current) notice.current?.display(); }} />
    </div>
    {operationIssue && <p className="selection-error" role="alert">{operationIssue}</p>}
    {pending && <p className="field-help signature-processing" role="status">Processing signature…</p>}
    </div>
    <div className="signature-create-actions" data-upload={showUploadActions}>
      {showUploadActions && <SignatureUploadActions sensitivity={imageStyle.sensitivity} pending={pending || imageWeightPending}
        adjust={sensitivity => void editImage({...imageStyle,sensitivity})} help={() => setShowHelp(true)} />}
      <button type="button" className="button button-primary" disabled={!usable || pending || renaming || !!live || (tab === 'upload' && imageWeightPending)}
        onClick={() => void run(async () => {
          if (tab === 'saved') {
            if (!saved) return;
            result.current = await invoke<Asset>('use_saved_signature',{key:saved});
          } else {
            const input = tab === 'draw' ? {kind:'draw', strokes:history.strokes} : {kind:'image', id:image?.id, sensitivity:imageStyle.sensitivity, ink:imageStyle.ink};
            result.current = await invoke<Asset>('create_signature_asset', {input,weight:tab === 'draw' ? drawWeight : imageStyle.weight});
          }
          close();
        })}>{tab === 'saved' ? 'Use signature' : 'Create'}</button>
    </div>
    <span ref={announcement} className="sr-only" role="status" aria-atomic="true" />
    <div ref={toast} className="signature-upload-notice" popover="manual" aria-hidden="true">File not supported</div>
  </div>}</AppDialog>
    {showHelp && <BackgroundRemovalHelp onClosed={() => setShowHelp(false)} />}
    {deleting && <DeleteSavedSignatureDialog signature={deleting}
      name={signatures.library.listing?.cards.find(card => card.key.token === deleting.token)?.name}
      onClosed={finishDelete} />}
  </>;
}
