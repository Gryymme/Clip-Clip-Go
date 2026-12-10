import {useId, useRef, useState} from 'react';
import AppDialog from '../components/AppDialog';
import HelpButton from '../components/HelpButton';
import RemoveButton from '../components/RemoveButton';
import {featureResults, submitConversion, useQueue} from '../queue/session';
import {finished} from '../queue/scheduler';
import {FileCard, readableSize} from './FileSummary';
import {claimPdfDrop, chooseQueueDestination, chooseSplitFolder, probeSplitPdf, selectPdf, startSplitPdf} from './native';
import {DropSelection, SelectionCard} from './SelectionCard';
import type {NativeFile} from './selection';
import {splitFilename, splitPlan, type SplitMode, type SplitRequest} from './splitPdfPlan';

const task = 'Split PDF';
const defaultMode: SplitMode = 'pageRanges';
type SelectedPdf = NativeFile & {pages: number};

export function useSplitPdf() {
  const [file, setFile] = useState<SelectedPdf | null>(null);
  const [mode, setMode] = useState<SplitMode>(defaultMode);
  const [ranges, setRanges] = useState('');
  const [rangeTouched, setRangeTouched] = useState(false);
  const [working, setWorking] = useState<'selecting' | 'saving' | null>(null);
  const busy = useRef(false);
  const pending = useQueue().some(job => job.type === task && !finished(job.status));
  const locked = Boolean(working) || pending;
  const plan = file ? splitPlan(mode, ranges, file.pages) : null;

  const fail = (cause: unknown) => featureResults.fail(task, cause, file ? {title:file.name, source:file.path} : undefined);
  async function run(kind: NonNullable<typeof working>, action: () => Promise<void>) {
    if (busy.current || locked) return;
    busy.current = true;
    setWorking(kind);
    try { await action(); }
    catch (cause) { fail(cause); }
    finally { busy.current = false; setWorking(null); }
  }
  function resetSettings() {
    setMode(defaultMode);
    setRanges('');
    setRangeTouched(false);
  }

  return {
    file, mode, ranges, rangeTouched, setMode, setRanges, working, locked, plan, fail,
    touchRanges: () => setRangeTouched(true),
    choose: (paths?: string[]) => run('selecting', async () => {
      let chosen: NativeFile | null;
      if (paths) {
        if (paths.length !== 1) throw 'Drop one PDF at a time.';
        const {files, rejected} = await claimPdfDrop(paths);
        if (rejected.length || files.length !== 1) throw rejected[0] ?? 'Drop one supported local PDF.';
        chosen = files[0];
      } else {
        chosen = await selectPdf();
      }
      if (!chosen) return;
      const pages = await probeSplitPdf(chosen.path);
      resetSettings();
      setFile({...chosen, pages});
    }),
    remove: () => {
      if (busy.current || locked) return;
      setFile(null);
      resetSettings();
    },
    start: () => run('saving', async () => {
      if (!file || !plan || 'error' in plan) return;
      const destination = plan.count === 1
        ? await chooseQueueDestination(splitFilename(file.name, plan.first), 'pdf')
        : await chooseSplitFolder(file.path);
      if (!destination) return;
      const request: SplitRequest = {mode, ranges:plan.ranges, outputCount:plan.count};
      submitConversion(task, file.name, file.path, destination, request, snapshot => startSplitPdf(file.path, destination, snapshot));
    }),
  };
}

export default function SplitPdf({controller:c}: {controller:ReturnType<typeof useSplitPdf>}) {
  const chooseButton = useRef<HTMLButtonElement>(null);
  const modeControl = useRef<HTMLSelectElement>(null);
  const [showHelp, setShowHelp] = useState(false);
  const settingsId = useId();
  const rangeError = c.plan && 'error' in c.plan && (c.rangeTouched || c.ranges.length > 0) ? c.plan.error : null;
  const count = c.plan && 'count' in c.plan ? c.plan.count : 0;
  const chooseLabel = c.working === 'selecting' ? 'Checking PDF…' : c.file ? 'Replace' : 'Choose PDF';
  const settings = c.file && <section aria-labelledby={`${settingsId}-heading`}>
    <h3 id={`${settingsId}-heading`}>Split settings</h3>
    <p className="field-help numeric-value">{c.file.pages.toLocaleString()} {c.file.pages === 1 ? 'page' : 'pages'}</p>
    <div className="split-fields">
      <div>
        <div className="split-field-label">
          <label className="field-label" htmlFor={`${settingsId}-mode`}>Split mode</label>
          <HelpButton topic="split modes" onOpen={() => setShowHelp(true)} />
        </div>
        <select ref={modeControl} id={`${settingsId}-mode`} value={c.mode} disabled={c.locked} onChange={event => c.setMode(event.target.value === 'everyPage' ? 'everyPage' : defaultMode)}>
          <option value="pageRanges">Page ranges</option>
          <option value="everyPage">Every page</option>
        </select>
      </div>
      {c.mode === 'pageRanges' && <div>
        <div className="split-field-label"><label className="field-label" htmlFor={`${settingsId}-pages`}>Pages to split</label></div>
        <input id={`${settingsId}-pages`} className="text-input" type="text" value={c.ranges} disabled={c.locked}
          aria-invalid={rangeError ? true : undefined} aria-describedby={`${settingsId}-help${rangeError ? ` ${settingsId}-error` : ''}`}
          onBlur={c.touchRanges} onChange={event => c.setRanges(event.target.value)} />
        <p className="field-help" id={`${settingsId}-help`}>Separate entries with commas, for example 1–3, 4, 5–8.</p>
        {rangeError && <p className="selection-error" id={`${settingsId}-error`} role="alert">{rangeError}</p>}
      </div>}
    </div>
    {count > 1 && <p className="field-help">{count.toLocaleString()} PDFs will be saved in a new folder inside the location you choose.</p>}
    {showHelp && <AppDialog title="Split modes" onClosed={() => setShowHelp(false)}>{() =>
      <dl className="option-help">
        <dt><strong>Page ranges</strong></dt>
        <dd>Each comma-separated entry creates one PDF, in the order entered. For example, 1–3, 5 creates one PDF with pages 1 through 3 and a second PDF with page 5.</dd>
        <dt><strong>Every page</strong></dt>
        <dd>Creates a separate one-page PDF for each page in the original document.</dd>
      </dl>
    }</AppDialog>}
  </section>;

  return <div className="converter split-pdf">
    <section className="workflow-section" aria-label="PDF file">
      <DropSelection multiple={false} locked={c.locked} onDrop={c.choose} onError={message => {if (!c.locked) c.fail(message);}}>
        {c.file ? <FileCard container file={{...c.file, format:'pdf', category:'document'}}
          preview={{status:'idle', path:c.file.path}} onPreviewError={() => {}}
          facts={<><span>PDF</span><span>{readableSize(c.file.sizeBytes)}</span></>} footer={settings}
          actions={<>
            <button type="button" className="button button-primary" disabled={c.locked || count === 0} onClick={() => void c.start()}>
              {c.working === 'saving' ? 'Choosing destination…' : 'Split PDF'}
            </button>
            <button type="button" className="button button-secondary" disabled={c.locked} onClick={() => void c.choose()}>{chooseLabel}</button>
            <RemoveButton label="Remove selected PDF" disabled={c.locked} onClick={() => {
              c.remove();
              requestAnimationFrame(() => chooseButton.current?.focus());
            }}/>
          </>}
        /> : <SelectionCard title="Choose or drop a PDF" description="Choose one PDF with up to 500 pages and a size of up to 128 MiB."
          actions={<button ref={chooseButton} type="button" className="button button-primary" disabled={c.locked} onClick={() => {
            void c.choose().then(() => requestAnimationFrame(() => modeControl.current?.focus()));
          }}>{chooseLabel}</button>}
        />}
      </DropSelection>
    </section>
  </div>;
}
