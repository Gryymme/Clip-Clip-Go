
import {useCallback, useEffect, useRef, useState} from 'react';
import {invoke, isTauri} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {DropSelection, EmptySelectionCard} from '../converter/SelectionCard';
import {FileCard, readableSize} from '../converter/FileSummary';
import {claimPdfDrop} from '../converter/native';
import {selectionError, type NativeFile} from '../converter/selection';
import {displayPathText} from '../pathDisplay';
import {submitSignPdfExport, useQueue} from '../queue/session';

type SelectedPdf = NativeFile & {pages:number};
type DraftState = {staged:boolean; editorOpen:boolean; exporting:boolean};
type Action = 'upload' | 'open' | 'remove' | 'export';
const noDraft:DraftState = {staged:false, editorOpen:false, exporting:false};

export function useSignPdfSelection() {
  const [file, setFile] = useState<SelectedPdf | null>(null);
  const [working, setWorking] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(noDraft);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const busy = useRef(false);
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++revision.current;
    const state = await invoke<DraftState>('sign_pdf_state');
    if (version === revision.current) setDraft(state);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    let stop: (() => void) | undefined;
    const update = () => { if (alive) void refresh().catch(() => {}); };
    void listen('sign-pdf-state-changed', update).then(unlisten => {
      if (!alive) { unlisten(); return; }
      stop = unlisten;
      update();
    }).catch(() => { if (alive) update(); });
    window.addEventListener('focus', update);
    return () => { alive = false; revision.current++; stop?.(); window.removeEventListener('focus', update); };
  }, [refresh]);

  async function run(kind: Action, action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setWorking(kind);
    setError('');
    try {
      if (!isTauri()) throw 'Sign PDF is available in the ClipClipGO desktop app.';
      await action();
    } catch (cause) {
      setError(typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : selectionError(cause));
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
    setFile({...chosen, pages});
  });

  return {
    file, working, error, draft, submittedId, choose, setError,
    remove: () => run('remove', async () => {
      await invoke('clear_sign_pdf_draft');
      setSubmittedId(null);
      setFile(null);
    }),
    open: () => run('open', async () => {
      if (file) await invoke('open_sign_pdf', {inputPath:file.path});
    }),
    exportPdf: () => run('export', async () => {
      const id = await submitSignPdfExport();
      if (id) setSubmittedId(id);
    }),
  };
}

export function SignPdfPage({selection:s}: {selection:ReturnType<typeof useSignPdfSelection>}) {
  const upload = useRef<HTMLButtonElement>(null);
  const entries = useQueue();
  const job = entries.find(item => item.id === s.submittedId);
  const selectingLocked = Boolean(s.working) || s.draft.editorOpen;
  return <div className="converter">
    <section className="workflow-section" aria-labelledby="sign-input-heading">
      <h2 id="sign-input-heading">PDF file</h2>
      <DropSelection multiple={false} locked={selectingLocked} onDrop={s.choose} onError={s.setError}>
        {s.file ? <FileCard
          file={{...s.file, format:'pdf', category:'document'}}
          preview={{status:'idle', path:s.file.path}} onPreviewError={() => {}}
          facts={<><span>PDF</span><span>{readableSize(s.file.sizeBytes)}</span><span>{s.file.pages} {s.file.pages === 1 ? 'page' : 'pages'}</span></>}
          actions={<>
            <button type="button" className={'button ' + (s.draft.staged ? 'button-secondary' : 'button-primary')} onClick={() => void s.open()}
              disabled={Boolean(s.working) || s.draft.exporting}>{s.working === 'open' ? 'Opening…' : s.draft.staged ? 'Edit PDF' : 'Sign PDF'}</button>
            <button type="button" className="button button-secondary" onClick={() => void s.choose()} disabled={selectingLocked}>Replace</button>
            <button type="button" className="button button-secondary button-destructive button-file-remove" onClick={() => {
              void s.remove().then(() => requestAnimationFrame(() => upload.current?.focus()));
            }} disabled={selectingLocked}>Remove</button>
          </>}
        /> : <EmptySelectionCard title="Choose a PDF" description="Drop one PDF here or upload it to add text or a visual signature."
          actions={<button ref={upload} type="button" className="button button-primary" disabled={selectingLocked} onClick={() => void s.choose()}>{s.working === 'upload' ? 'Checking PDF…' : 'Upload PDF'}</button>}
        />}
      </DropSelection>
      {s.working === 'upload' && s.file && <p className="field-help" role="status">Checking PDF…</p>}
      <p className="field-help">Editing may invalidate existing digital signatures.</p>
    </section>
    {s.file && s.draft.staged && <section className="destination-section workflow-section" aria-labelledby="sign-output-heading">
      <h2 id="sign-output-heading">Destination</h2>
      <div className="destination-row">
        <p className="field-help">Choose a new filename to save a PDF copy.</p>
        <button type="button" className="button button-primary" onClick={() => void s.exportPdf()}
          disabled={selectingLocked || s.draft.exporting}>{s.working === 'export' ? 'Choosing destination…' : 'Save PDF'}</button>
      </div>
    </section>}
    {job && <p className={job.status === 'failed' ? 'selection-error' : 'field-help'} role={job.status === 'failed' ? 'alert' : 'status'}>{job.stage}</p>}
    {s.error && <p className="selection-error" role="alert">{displayPathText(s.error)}</p>}
  </div>;
}
