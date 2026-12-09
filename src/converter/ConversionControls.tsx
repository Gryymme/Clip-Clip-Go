import Disclosure from '../components/Disclosure';
import {QueueNotice} from '../queue/Queue';
import {displayPath, displayPathText} from '../pathDisplay';
import type { ConversionController } from './useConversion';
import { displayDuration, isImageFormat, isTextFormat, jobIsBusy } from './conversion';
import {useFeatureResult} from '../queue/session';
import {canRepeat} from '../queue/featureResults';

export function EngineSetup({ controller: c, selecting }: { controller: ConversionController; selecting: boolean }) {
  const disabled = selecting || c.busy || c.engineLoading || c.probing;
  if (c.engineLoading) return <div className="process-status"><p className="field-help" role="status">Checking audio/video engines…</p></div>;
  if (!c.engine?.ready) return <div className="process-status" role="alert"><p className="selection-error">{displayPathText(c.engine?.message ?? 'Repair ClipClipGO to restore its audio/video engines.')}</p><button className="button" type="button" disabled={disabled} onClick={() => void c.configure('bundled')}>Check engines again</button></div>;
  return null;
}
export function JobStatus({ controller: c }: { controller: ConversionController }) {
  if (!c.job || !jobIsBusy(c.job)) return c.lastEntry?.status === 'waiting' ? <section className="process-status"><QueueNotice entry={c.lastEntry}/></section> : null;
  const job = c.job;
  const pageOrStillJob = isImageFormat(job.format) || isTextFormat(job.format) || job.format === 'pdf' || Boolean(job.pagesTotal);
  return <section className="conversion-job workflow-section process-status" aria-labelledby="job-heading">
    <h2 id="job-heading">Conversion status</h2>
    <p className="job-message" data-phase={job.phase} role="status">{displayPathText(job.message)}</p>
    <>
      <progress aria-label="Conversion progress" max={100} value={job.phase === 'running' ? job.percent ?? undefined : undefined} />
      {job.pagesTotal != null ? <p className="field-help numeric-value">{job.pagesDone ?? 0} of {job.pagesTotal} pages processed</p> : !pageOrStillJob && job.phase === 'running' && <p className="field-help numeric-value">{job.format==='gif' && job.percent===null ? 'Progress is indeterminate for this stage.' : <>{job.percent === null ? 'Duration unavailable · ' : `${Math.floor(job.percent)}% · `}{displayDuration(job.seconds)} processed</>}</p>}
    </>
    <Disclosure className="file-location job-paths"><summary>Job file details</summary><dl><div><dt>Input</dt><dd dir="auto">{displayPathText(job.inputPath)}</dd></div>{job.destination && <div><dt>Destination</dt><dd dir="auto">{displayPath(job.destination)}</dd></div>}</dl></Disclosure>
    <button className="button button-secondary button-destructive" type="button" disabled={c.cancelling || job.phase === 'cancelling'} onClick={() => void c.cancel()}>{c.cancelling || job.phase === 'cancelling' ? 'Cancelling…' : 'Cancel conversion'}</button>
  </section>;
}
export function ConversionAction({controller:c, task, label, disabled, onStart}:{
  controller:ConversionController; task:keyof ConversionController['operationKeys']; label:string; disabled:boolean; onStart:()=>Promise<void>;
}) {
  const result = useFeatureResult(task);
  const repeat = !disabled && canRepeat(result, c.operationKeys?.[task]);
  return <button className="button button-primary" type="button" disabled={disabled} onClick={() => void onStart()}>
    {c.starting ? 'Preparing…' : (c.queueBusy ? 'Add to queue' : label) + (repeat ? ' again' : '')}
  </button>;
}
