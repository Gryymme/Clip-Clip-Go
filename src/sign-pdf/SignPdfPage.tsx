
import {useCallback, useEffect, useRef, useState} from 'react';
import {invoke, isTauri} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {DropSelection, SelectionCard} from '../converter/SelectionCard';
import {FileCard, readableSize} from '../converter/FileSummary';
import {claimPdfDrop} from '../converter/native';
import {selectionError, type NativeFile} from '../converter/selection';
import {featureResults, submitSignPdfExport, useFeatureResult} from '../queue/session';
import {canRepeat} from '../queue/featureResults';
import RemoveButton from '../components/RemoveButton';

type SelectedPdf = NativeFile & {pages:number};
type DraftState = {staged:boolean; editorOpen:boolean; exporting:boolean};
type Action = 'upload' | 'open' | 'remove' | 'export';
const noDraft:DraftState = {staged:false, editorOpen:false, exporting:false};

export function useSignPdfSelection() {
  const [file, setFile] = useState<SelectedPdf | null>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [working, setWorking] = useState<Action | null>(null);
  const [draft, setDraft] = useState(noDraft);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const busy = useRef(false);
  const revision = useRef(0);
  const operationKey = file ? JSON.stringify([file.path, selectionVersion]) : undefined;
  const refresh = useCallback(async () => {
    const version = ++revision.current;
    const state = await invoke<DraftState>('sign_pdf_state');
    if (version === revision.current) setDraft(state);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const listeners: (() => void)[] = [];
    const update = () => { if (alive) void refresh().catch(() => {}); };
    const register = (unlisten: () => void) => {
      if (alive) listeners.push(unlisten);
      else unlisten();
    };
    void listen('sign-pdf-state-changed', update).then(unlisten => {
      register(unlisten);
      update();
    }).catch(() => { if (alive) update(); });
    void listen<string>('sign-pdf-stage-failed', event => {
      if (alive) featureResults.fail('Sign PDF', event.payload);
    }).then(register).catch(() => {});
    window.addEventListener('focus', update);
    return () => { alive = false; revision.current++; listeners.forEach(stop => stop()); window.removeEventListener('focus', update); };
  }, [refresh]);

  async function run(kind: Action, action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setWorking(kind);
    try {
      if (!isTauri()) throw 'Sign PDF is available in the ClipClipGO desktop app.';
      await action();
    } catch (cause) {
      const error = typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : selectionError(cause);
      featureResults.fail('Sign PDF', error, file && kind !== 'upload' ? {title:file.name, source:file.path} : undefined);
    } finally {
      if (isTauri()) await refresh().catch(() => {});
      busy.current = false;
      setWorking(null);
    }
  }

  const choose = (paths?: string[]) => run('upload', async () => {
    let chosen: NativeFile | null;
    if (paths) {
      if (paths.length !== 1) throw 'Drop one PDF at a time.';
      const claim = await claimPdfDrop(paths);
      if (claim.rejected.length || claim.files.length !== 1) throw claim.rejected[0] ?? 'Drop one supported local PDF.';
      chosen = claim.files[0];
    } else {
      chosen = await invoke<NativeFile | null>('select_media_file', {extensions:['pdf'], pdfOnly:true});
    }
    if (!chosen) return;
    const pages = await invoke<number>('probe_sign_pdf', {inputPath:chosen.path});
    await invoke('clear_sign_pdf_draft');
    setSubmittedId(null);
    setSelectionVersion(version => version + 1);
    setFile({...chosen, pages});
  });

  return {
    file, working, draft, submittedId, choose, operationKey,
    remove: () => run('remove', async () => {
      await invoke('clear_sign_pdf_draft');
      setSubmittedId(null);
      setFile(null);
    }),
    open: () => run('open', async () => {
      if (file) await invoke('open_sign_pdf', {inputPath:file.path});
    }),
    exportPdf: () => run('export', async () => {
      const id = await submitSignPdfExport(operationKey);
      if (id) setSubmittedId(id);
    }),
  };
}

export function SignPdfPage({selection:s}: {selection:ReturnType<typeof useSignPdfSelection>}) {
  const upload = useRef<HTMLButtonElement>(null);
  const result = useFeatureResult('Sign PDF');
  const selectingLocked = Boolean(s.working) || s.draft.editorOpen;
  // Publishing releases the draft. Repeating starts a new signing session for the same selection.
  const repeat = !selectingLocked && !s.draft.staged && !s.draft.exporting && canRepeat(result,s.operationKey);
  return <div className="converter">
    <section className="workflow-section" aria-label="PDF file">
      <DropSelection multiple={false} locked={selectingLocked} onDrop={s.choose} onError={message=>featureResults.fail('Sign PDF', message)}>
        {s.file ? <FileCard
          container
          file={{...s.file, format:'pdf', category:'document'}}
          preview={{status:'idle', path:s.file.path}} onPreviewError={() => {}}
          facts={<><span>PDF</span><span>{readableSize(s.file.sizeBytes)}</span><span>{s.file.pages} {s.file.pages === 1 ? 'page' : 'pages'}</span></>}
          actions={<>
            {s.draft.staged && <button type="button" className="button button-primary" onClick={() => void s.exportPdf()}
              disabled={selectingLocked || s.draft.exporting}>{s.working === 'export' ? 'Choosing destination…' : 'Save'}</button>}
            <button type="button" className={'button ' + (s.draft.staged ? 'button-secondary' : 'button-primary')} onClick={() => void s.open()}
              disabled={Boolean(s.working) || s.draft.exporting}>{s.working === 'open' ? 'Opening…' : s.draft.staged ? 'Edit' : repeat ? 'Sign PDF again' : 'Sign PDF'}</button>
            {!s.draft.staged && <button type="button" className="button button-secondary" onClick={() => void s.choose()} disabled={selectingLocked}>{s.working === 'upload' ? 'Checking PDF…' : 'Replace'}</button>}
            <RemoveButton label="Remove selected PDF" onClick={() => {
              void s.remove().then(() => requestAnimationFrame(() => upload.current?.focus()));
            }} disabled={selectingLocked}/>
          </>}
        /> : <SelectionCard title="Choose or drop a PDF" description="Add text or a visual signature."
          actions={<button ref={upload} type="button" className="button button-primary" disabled={selectingLocked} onClick={() => void s.choose()}>{s.working === 'upload' ? 'Checking PDF…' : 'Upload PDF'}</button>}
        />}
      </DropSelection>
      <p className="field-help">Editing may invalidate existing digital signatures.</p>
    </section>
  </div>;
}
