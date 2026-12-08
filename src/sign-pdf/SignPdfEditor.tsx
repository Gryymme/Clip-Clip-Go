
import {useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import Icon from '../components/Icon';
import {AnnotationHistoryControls, PdfDrawingControls, PdfDrawingLayer, usePdfDrawing} from './DrawOnPdf';
import {drawingShortcut, type PageStroke} from './drawingModel';
import {annotationHistory, retainedAssets} from './annotationHistory';
import {usePdfEraser} from './usePdfEraser';
import PageNavigator, {usePageNavigation} from './PageNavigator';
import TextToolbar from './TextToolbar';
import SignCloseDialog from './SignCloseDialog';
import CreateSignatureDialog from './CreateSignatureDialog';
import {SignatureBox, SignatureToolbar, useSignaturePreviews} from './SignatureBox';
import {initialInk, maxSignatures, movementKey, placeSignature, type Asset, type Signature} from './signatureModel';
import {usePagePreviews} from './usePagePreviews';
import {draftSnapshot, editorCloseAction} from './save';
import {clamp, colors, CSS_PIXELS_PER_POINT, documentPosition, fontIndex, hasText, MAX_BOXES, MAX_TEXT,
  pageClickAction, textDefaults, type DocumentInfo, type FontMetrics, type PageSize, type TextBox} from './model';

const errorMessage = (error:unknown, fallback:string) => typeof error === 'string' ? error : fallback;
const inputId = (id:number) => 'sign-input-' + id;

export default function SignPdfEditor() {
  const [doc, setDoc] = useState<DocumentInfo | null>(null);
  const [error, setError] = useState('');
  const close = useRef<(main:boolean) => void>(() => { void invoke('close_sign_pdf'); });
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    void (async () => {
      stop = await listen<boolean>('sign-pdf-close-requested', event => close.current(event.payload));
      if (!active) { stop(); return; }
      const [info, fonts] = await Promise.all([
        invoke<Omit<DocumentInfo, 'fonts'>>('sign_pdf_document'),
        invoke<FontMetrics[]>('sign_pdf_font'),
      ]);
      const faces = await Promise.all(fonts.map(async (font, index) => {
        const face = new FontFace('ClipClipGO Arial', 'local("' + font.local + '")', {
          weight:index % 2 ? '700' : '400',
          style:index >= 2 ? 'italic' : 'normal',
          ascentOverride:(font.ascent * 100) + '%',
          descentOverride:(font.descent * 100) + '%',
          lineGapOverride:'0%',
        });
        return face.load().catch(() => { throw 'The editor could not load the local ' + font.local + ' face.'; });
      }));
      if (active) {
        faces.forEach(face => document.fonts.add(face));
        setDoc({...info, fonts});
      }
    })().catch(cause => {
      if (active) setError(errorMessage(cause, 'Could not load the PDF editor or its text font.'));
    });
    return () => { active = false; stop?.(); };
  }, []);

  if (!doc) return <main className="sign-startup">
    <p role={error ? 'alert' : 'status'}>{error || 'Opening PDF…'}</p>
    {error && <button type="button" className="button button-secondary" onClick={() => void invoke('close_sign_pdf').catch(cause => setError(errorMessage(cause, 'Could not close the editor.')))}>Close editor</button>}
  </main>;
  return <EditorWorkspace doc={doc} onCloseRequest={close} />;
}

export function EditorWorkspace({doc, onCloseRequest}:{
  doc:DocumentInfo;
  onCloseRequest: {current:(main:boolean) => void};
}) {
  const [history,dispatch] = useReducer(annotationHistory,doc,initial => {
    const assets = new Map(initial.signatureAssets.map(asset => [asset.id,asset]));
    return {
      boxes:initial.boxes.map((box,index) => ({...box,id:index+1})),
      signatures:initial.signatures.map((item,index) => ({...item,id:index+1,asset:assets.get(item.assetId)!})),
      strokes:initial.drawings,past:[],future:[],
    };
  });
  const {boxes,signatures} = history;
  const setBoxes = (update:(items:TextBox[])=>TextBox[]) => dispatch({kind:'boxes',update});
  const [baseline, setBaseline] = useState(() => JSON.stringify({boxes:doc.boxes,signatures:doc.signatures,drawings:doc.drawings}));
  const [drawingMode, setDrawingMode] = useState(false);
  const [erasingMode,setErasingMode] = useState(false);
  const ownedAssets = useRef(new Set(doc.signatures.map(item => item.assetId)));
  const draw = usePdfDrawing(doc.drawings,{
    strokes:history.strokes,add:stroke => dispatch({kind:'add',stroke}),edit:editHistory,
    canUndo:history.past.length > 0,canRedo:history.future.length > 0,
  });
  const strokesByPage = useMemo(() => {
    const pages = new Map<number,PageStroke[]>();
    for (const stroke of draw.strokes) {
      const list = pages.get(stroke.page);
      if (list) list.push(stroke);
      else pages.set(stroke.page,[stroke]);
    }
    return pages;
  }, [draw.strokes]);
  const [activeSignatureId, setActiveSignatureId] = useState<number | null>(null);
  const [showSignatureDialog, setShowSignatureDialog] = useState(false);
  const [pendingSignature, setPendingSignature] = useState<Asset>();
  const pendingAsset = useRef<Asset | undefined>(undefined);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [placing, setPlacing] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [busy, setBusy] = useState(false);
  const [showCloseDialog, setShowCloseDialog] = useState(false);
  const closeAfterDialog = useRef(false);
  const returnToMain = useRef(false);
  const [error, setError] = useState('');
  const [mainClose, setMainClose] = useState(false);
  const sequence = useRef(doc.boxes.length);
  const signatureSequence = useRef(doc.signatures.length);
  const focusId = useRef<number | null>(null);
  const saveLock = useRef(false);
  const drag = useRef<{box:TextBox; x:number; y:number; pointer:number} | null>(null);
  const placement = useRef<{page:number; x:number; y:number} | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const eraser = usePdfEraser(scroll,doc.pages,history,hits => dispatch({kind:'erase',hits}));
  const gesturePending = draw.isDrawing || Boolean(eraser.hits);
  const active = boxes.find(box => box.id === activeId);
  const boxesByPage = useMemo(() => {
    const pages = new Map<number,TextBox[]>();
    for (const box of boxes) {
      const group = pages.get(box.page);
      if (group) group.push(box);
      else pages.set(box.page, [box]);
    }
    return pages;
  }, [boxes]);
  const activeSignature = signatures.find(item => item.id === activeSignatureId);
  const signaturePreviews = useSignaturePreviews(signatures);
  const snapshot = useMemo(() => ({
    boxes:draftSnapshot(boxes),
    signatures:signatures.map(({assetId,page,x,y,width,weight,ink,angle}) => ({assetId,page,x,y,width,weight,ink,angle})),
    drawings:draw.strokes,
  }), [boxes,signatures,draw.strokes]);
  const serializedSnapshot = useMemo(() => JSON.stringify(snapshot), [snapshot]);
  const dirty = serializedSnapshot !== baseline;
  const cssScale = CSS_PIXELS_PER_POINT * (zoom / 100);
  const {previews, retry} = usePagePreviews(scroll, doc.pages, cssScale);
  const navigation = usePageNavigation(scroll,cssScale);

  useEffect(() => {
    const live = retainedAssets(history);
    for (const id of live) ownedAssets.current.add(id);
    for (const id of ownedAssets.current) {
      if (live.has(id)) continue;
      ownedAssets.current.delete(id);
      releaseAsset(id);
    }
  }, [history]);

  useLayoutEffect(() => {
    if (focusId.current !== null) {
      document.getElementById(inputId(focusId.current))?.focus({preventScroll:true});
      focusId.current = null;
    }
  }, [activeId]);

  useLayoutEffect(() => {
    if (pendingSignature) scroll.current?.focus({preventScroll:true});
  }, [pendingSignature]);

  function select(id: number | null) {
    setBoxes(previous => previous.filter(box => box.id === id || hasText(box)));
    setActiveId(id);
    setActiveSignatureId(null);
  }

  function editHistory(kind:'undo'|'redo') {
    if (saveLock.current || eraser.active.current) return;
    setActiveId(null);
    setActiveSignatureId(null);
    dispatch({kind});
  }

  function releaseAsset(id:number) {
    void invoke('release_signature_resource', {id}).catch(cause => setError(errorMessage(cause, 'Could not release the signature resource.')));
  }

  function setPlacement(asset?:Asset) {
    pendingAsset.current = asset;
    setPendingSignature(asset);
  }

  function cancelPlacement() {
    const asset = pendingAsset.current;
    setPlacement(undefined);
    if (asset) releaseAsset(asset.id);
  }

  function selectSignature(id:number) {
    select(null);
    setActiveSignatureId(id);
  }

  function changeSignature(id:number, patch:Partial<Signature>) {
    if (!saveLock.current) dispatch({kind:'signatures',update:items => items.map(item => item.id === id ? {...item,...patch} : item)});
  }

  function removeSignature(item:Signature) {
    dispatch({kind:'signatures',update:items => items.filter(other => other.id !== item.id),remove:true});
    setActiveSignatureId(null);
    scroll.current?.focus({preventScroll:true});
  }

  function pageAction(page: number, left: number, top: number) {
    if (saveLock.current || drawingMode || erasingMode) return;
    const asset = pendingAsset.current;
    const action = pageClickAction(true, activeId !== null || activeSignatureId !== null, placing || Boolean(asset));
    if (action === 'deselect') { select(null); return; }
    if (action !== 'place') return;
    if (asset) {
      const point = documentPosition(left, top, cssScale, doc.pages[page]);
      const id = ++signatureSequence.current;
      setPlacement(undefined);
      dispatch({kind:'placeSignature',signature:{id,asset,assetId:asset.id,page,
        ...placeSignature(point,asset,doc.pages[page]),weight:asset.initialWeight,ink:initialInk(asset),angle:0}});
      selectSignature(id);
      setError('');
      return;
    }
    if (boxes.filter(hasText).length >= MAX_BOXES) {
      setError('This PDF has reached the 150-textbox limit. Delete a textbox before adding another.');
      return;
    }
    const id = ++sequence.current;
    const point = documentPosition(left, top, cssScale, doc.pages[page]);
    focusId.current = id;
    setError('');
    setBoxes(previous => previous.filter(hasText));
    dispatch({kind:'placeText',box:{id,page,...point,...textDefaults}});
    setActiveId(id);
  }

  function change(id: number, patch: Partial<TextBox>) {
    if (!saveLock.current) setBoxes(previous => previous.map(box => box.id === id ? {...box,...patch} : box));
  }

  function reposition(box: TextBox, page:PageSize, left: number, top: number) {
    change(box.id, documentPosition(left * cssScale, top * cssScale, cssScale, page));
  }

  function moveStart(event:PointerEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (!active || event.button !== 0 || saveLock.current || drag.current) return;
    placement.current = null;
    const pageRect = event.currentTarget.closest('.sign-page')?.getBoundingClientRect();
    if (!pageRect) return;
    const {left,top} = pageRect;
    drag.current = {box:active, x:event.clientX - left, y:event.clientY - top, pointer:event.pointerId};
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event:PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    const pageRect = event.currentTarget.closest('.sign-page')?.getBoundingClientRect();
    if (!start || start.pointer !== event.pointerId || !pageRect) return;
    reposition(start.box, doc.pages[start.box.page],
      start.box.x + (event.clientX - pageRect.left - start.x) / cssScale,
      start.box.y + (event.clientY - pageRect.top - start.y) / cssScale);
  }

  function moveKey(event:KeyboardEvent<HTMLButtonElement>) {
    if (!active) return;
    const delta = movementKey(event.key,event.shiftKey);
    if (!delta) return;
    event.preventDefault();
    reposition(active, doc.pages[active.page], active.x + delta.x, active.y + delta.y);
  }

  async function closeEditor() {
    try {
      await invoke('close_sign_pdf', {returnToMain:returnToMain.current});
    } catch (cause) {
      setError(errorMessage(cause, 'Could not close the editor.'));
    } finally {
      returnToMain.current = false;
      saveLock.current = false;
      setBusy(false);
    }
  }

  function requestClose(fromMain: boolean) {
    const action = editorCloseAction(saveLock.current, dirty);
    if (action === 'wait' || showCloseDialog || showSignatureDialog || draw.recording.current || eraser.active.current) return;
    if (action === 'close') { finishClose(); return; }
    setError('');
    setMainClose(fromMain);
    setShowCloseDialog(true);
  }
  useLayoutEffect(() => {
    onCloseRequest.current = requestClose;
  });

  function closeAfterAction(close?: () => void) {
    if (close) {
      closeAfterDialog.current = true;
      close();
    } else {
      void closeEditor();
    }
  }

  function finishClose(close?: () => void) {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    closeAfterAction(close);
  }

  async function save(close?: () => void) {
    if (saveLock.current || draw.recording.current || eraser.active.current) return;
    if (!dirty) { returnToMain.current = true; finishClose(close); return; }
    saveLock.current = true;
    setBusy(true);
    setError('');
    try {
      await invoke('stage_sign_pdf_draft', snapshot);
      returnToMain.current = true;
      setBaseline(serializedSnapshot);
      closeAfterAction(close);
    } catch (cause) {
      setError(errorMessage(cause, 'Could not stage the PDF. Your changes are still open.'));
      saveLock.current = false;
      setBusy(false);
    }
  }

  return <main className="sign-editor" onKeyDown={event => {
    if (busy || draw.recording.current || eraser.active.current || showCloseDialog || showSignatureDialog || event.defaultPrevented) return;
    const editable = event.target instanceof Element &&
      Boolean(event.target.closest('textarea,[contenteditable="true"],input:not([type="range"]):not([type="color"])'));
    const action = drawingShortcut(event.key,event.ctrlKey,event.shiftKey,event.altKey,event.metaKey,editable);
    if (action && (draw.canUndo || draw.canRedo)) {
      event.preventDefault();
      draw.edit(action);
    }
  }}>
      <header className="sign-document-bar">
        <h1 dir="auto">{doc.name}</h1>
        <div className="sign-document-controls">
        <div className="sign-zoom" role="group" aria-label="Document zoom">
          <button type="button" className="sign-tool-button" title="Zoom out" aria-label="Zoom out" disabled={zoom === 50 || gesturePending} onClick={() => setZoom(clamp(zoom - 25, 50, 200))}><span aria-hidden="true">−</span></button>
          <output aria-label="Zoom">{zoom}%</output>
          <button type="button" className="sign-tool-button" title="Zoom in" aria-label="Zoom in" disabled={zoom === 200 || gesturePending} onClick={() => setZoom(clamp(zoom + 25, 50, 200))}><span aria-hidden="true">+</span></button>
        </div>
        <PageNavigator page={navigation.page} total={doc.pages.length} goTo={navigation.goTo} />
        </div>
        {doc.signed && <p className="sign-notice sign-tool-tip">This PDF contains digital signatures. Editing may invalidate them.</p>}
        {error && !showCloseDialog && <p className="sign-notice sign-tool-tip selection-error" role="alert">{error}</p>}
        {busy && !showCloseDialog && <p className="sign-notice sign-tool-tip" role="status">Closing editor…</p>}
      </header>
    <aside className="sign-tools" aria-label="PDF tools">
      <div className="sign-tools-list">
        <button type="button" className="button button-quiet sign-tool" aria-pressed={drawingMode && !showSignatureDialog} disabled={busy || gesturePending}
          onClick={() => { cancelPlacement(); setPlacing(false); select(null); setErasingMode(false); setDrawingMode(!drawingMode); }}>
          <Icon name="draw" /><span>Draw</span>
        </button>
        {drawingMode && <PdfDrawingControls draw={draw} disabled={busy || gesturePending} />}
        <button type="button" className="button button-quiet sign-tool" aria-pressed={placing && !showSignatureDialog}
          disabled={busy || gesturePending} onClick={() => { cancelPlacement(); setDrawingMode(false); setErasingMode(false); if (placing || activeSignature) select(null); setPlacing(!placing); }}>
          <Icon name="text" /><span>Add Text</span>
        </button>
        <button type="button" className="button button-quiet sign-tool" aria-haspopup="dialog" aria-pressed={Boolean(pendingSignature) || showSignatureDialog}
          disabled={busy || gesturePending || Boolean(pendingSignature) || signatures.length >= maxSignatures} onClick={() => {
            setDrawingMode(false);
            setPlacing(false);
            setErasingMode(false);
            select(null);
            dispatch({kind:'reserveAsset'});
            setShowSignatureDialog(true);
          }}>
          <Icon name="signature" /><span>Add Signature</span>
        </button>
        <button type="button" className="button button-quiet sign-tool" aria-pressed={erasingMode && !showSignatureDialog}
          disabled={busy || gesturePending}
          onClick={() => { cancelPlacement(); setPlacing(false); select(null); setDrawingMode(false); setErasingMode(!erasingMode); }}>
          <Icon name="eraser" /><span>Eraser</span>
        </button>
        {erasingMode && <div className="sign-tool-tip">
          <AnnotationHistoryControls draw={draw} disabled={busy || gesturePending} />
        </div>}
        {signatures.length >= maxSignatures && <p className="field-help sign-tool-tip">Remove a signature to add another.</p>}
        {pendingSignature && <div className="signature-placement-help sign-tool-tip">
          <p className="field-help" role="status">{active || activeSignature ? 'Click empty page space to deselect.' : 'Click a page to place the signature.'}</p>
          <button type="button" className="button button-secondary" disabled={busy} onClick={cancelPlacement}>Cancel placement</button>
        </div>}
        {placing && <p className="field-help sign-tool-tip">{active || activeSignature ? 'Click empty page space to deselect.' : 'Click a page to add text.'}</p>}
      </div>
      <button type="button" className="button button-primary sign-save" disabled={busy || gesturePending || (!dirty && !doc.boxes.length && !doc.signatures.length && !doc.drawings.length)}
        onClick={() => void save()}>Save and close</button>
    </aside>
    <section className="sign-document" aria-label="PDF document">
      <div ref={scroll} className="sign-document-scroll" aria-label="Document pages" tabIndex={0}
        onScroll={navigation.sync} onPointerMove={eraser.move} onPointerUp={event => eraser.finish(event)}
        onPointerCancel={event => eraser.finish(event)} onLostPointerCapture={event => eraser.finish(event)}
        onClick={event => { if (event.target === event.currentTarget && !busy) select(null); }}>
        {doc.pages.map((page, index) => {
          const preview = previews[index];
          const canPlace = Boolean(preview?.url && !busy && activeId === null && activeSignatureId === null);
          return <section key={index} className="sign-page" data-sign-page={index}
            data-erasing={erasingMode && !busy} data-placing={placing && canPlace} data-signature-placement={Boolean(pendingSignature) && canPlace}
            style={{width:page.width * cssScale, height:page.height * cssScale}}
            tabIndex={(placing || pendingSignature) && preview?.url && !busy ? 0 : undefined}
            aria-label={'Page ' + (index + 1)}
            onPointerDownCapture={event => { if (erasingMode && !busy) eraser.begin(event); }}
            onPointerDown={event => {
              const hitPage = event.target instanceof HTMLImageElement && event.target.parentElement === event.currentTarget;
              placement.current = hitPage && event.button === 0
                ? {page:index, x:event.clientX, y:event.clientY} : null;
            }}
            onClick={event => {
              const start = placement.current;
              placement.current = null;
              if (!(event.target instanceof HTMLImageElement) || event.target.parentElement !== event.currentTarget || !preview?.url || start?.page !== index
                || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
              const rect = event.currentTarget.getBoundingClientRect();
              pageAction(index, event.clientX - rect.left, event.clientY - rect.top);
            }}
            onKeyDown={event => {
              if (event.target !== event.currentTarget || event.key !== 'Enter' || !preview?.url) return;
              event.preventDefault();
              pageAction(index, Math.min(24, page.width / 4) * cssScale, Math.min(24, page.height / 4) * cssScale);
            }}>
            {preview?.url ? <img src={preview.url} alt="" draggable={false} />
              : <div className="sign-page-placeholder" onClick={event => event.stopPropagation()}>
                <span>Page {index + 1}</span>
                {preview?.error && <button type="button" className="button button-secondary" title={preview.error} onClick={() => retry(index)}>Retry preview</button>}
              </div>}
            {boxesByPage.get(index)?.filter(box => !eraser.hits?.boxes.has(box.id)).map(box => {
              const fontSize = box.sizePx * zoom / 100;
              const font = doc.fonts[fontIndex(box)];
              const padding = Math.max(0, (font.ascent + font.descent - box.lineSpacing) * fontSize / 2);
              const side = box.italic ? fontSize / 5 : 0;
              const style = {
                left:box.x * cssScale - side, top:box.y * cssScale - padding, maxWidth:(page.width - box.x) * cssScale + side,
                fontSize, color:colors[box.color], fontWeight:box.bold ? 700 : 400, fontStyle:box.italic ? 'italic' : 'normal',
                lineHeight:box.lineSpacing, letterSpacing:box.spacingPx * zoom / 100,
                '--sign-text-padding':padding + 'px', '--sign-text-side':side + 'px',
                '--sign-grip-left':Math.max(-20, -(box.x * cssScale - side) - 10) + 'px',
              } as CSSProperties;
              return <div className="sign-textbox" id={'sign-textbox-' + box.id} key={box.id}
                data-active={box.id === activeId} style={style}
                onPointerDown={event => { placement.current = null; event.stopPropagation(); }}
                onClick={event => { event.stopPropagation(); if (!busy && box.id !== activeId) select(box.id); }}>
                {box.id === activeId && <button type="button" className="sign-text-grip" aria-label="Move textbox"
                  title="Drag or use arrow keys to move the textbox" disabled={busy}
                  onPointerDown={moveStart} onPointerMove={move}
                  onPointerUp={event => { if (drag.current?.pointer === event.pointerId) { move(event); drag.current = null; } }}
                  onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
                  onKeyDown={moveKey}>
                  <svg viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
                    {[4,8,12].map(y => <g key={y}><circle cx="4" cy={y} r="1" /><circle cx="8" cy={y} r="1" /></g>)}
                  </svg>
                </button>}
                <span aria-hidden="true">{box.text}{'\u200b'}</span>
                <textarea id={inputId(box.id)} value={box.text} aria-label={'Added text on page ' + (index + 1)}
                  rows={1} wrap="off" spellCheck={false} dir="ltr" maxLength={MAX_TEXT} readOnly={busy || erasingMode} tabIndex={drawingMode || erasingMode ? -1 : undefined}
                  onFocus={() => { if (!busy && !erasingMode && activeId !== box.id) select(box.id); }}
                  onChange={event => change(box.id, {text:event.currentTarget.value})}
                  onKeyDown={event => {
                    if (event.altKey && event.key === 'F10') {
                      event.preventDefault();
                      document.querySelector<HTMLButtonElement>('.sign-text-toolbar button')?.focus();
                    }
                  }} />
              </div>;
            })}
            {signatures.filter(item => item.page === index && !eraser.hits?.signatures.has(item.id)).map(item => <SignatureBox key={item.id} item={item}
              page={page} scale={cssScale} selected={item.id === activeSignatureId} preview={signaturePreviews.preview(item)}
              disabled={busy || drawingMode || erasingMode} select={() => { placement.current = null; selectSignature(item.id); }}
              change={patch => changeSignature(item.id,patch)} retry={() => signaturePreviews.retry(item)} />)}
            {preview?.url && <PdfDrawingLayer page={page} index={index} strokes={strokesByPage.get(index)?.filter(stroke => !eraser.hits?.strokes.has(stroke)) ?? []}
              draw={draw} enabled={drawingMode && !busy} textLines={preview.textLines ?? []} />}
          </section>;
        })}
      </div>
      {active && <TextToolbar key={active.id} box={active} scroll={scroll} disabled={busy}
        change={patch => change(active.id, patch)}
        remove={() => { setBoxes(previous => previous.filter(box => box.id !== active.id)); setActiveId(null); scroll.current?.focus({preventScroll:true}); }} />}
      {activeSignature && <SignatureToolbar key={activeSignature.id} item={activeSignature} scroll={scroll} disabled={busy}
        change={patch => changeSignature(activeSignature.id,patch)}
        remove={() => removeSignature(activeSignature)} />}
    </section>
    {showSignatureDialog && <CreateSignatureDialog onClosed={asset => {
      setShowSignatureDialog(false);
      if (!asset) return;
      cancelPlacement();
      setPlacing(false);
      setDrawingMode(false);
      setErasingMode(false);
      select(null);
      setPlacement(asset);
    }} />}
    {showCloseDialog && <SignCloseDialog pending={busy} error={error} fromMain={mainClose}
      stage={close => void save(close)} discard={finishClose}
      onClosed={() => {
        setShowCloseDialog(false);
        if (closeAfterDialog.current) {
          closeAfterDialog.current = false;
          void closeEditor();
        }
      }} />}
  </main>;
}
