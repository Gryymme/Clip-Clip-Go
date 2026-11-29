import Disclosure from '../components/Disclosure';
import {retainedHistoryBitmap} from '../history/retainPreview';
import {queueBitmap} from '../downloader/thumbnailSnapshot';
import type {Entry as QueueEntry} from './scheduler';
import {Thumbnail} from '../converter/FileSummary';
import {historyThumbnail} from '../history/thumbnails';
import type {PreviewState} from '../converter/preview';
import Icon from '../components/Icon';
import {displayPath, displayPathText} from '../pathDisplay';
import {useState,useEffect,useRef,type ReactNode} from 'react';
import {finished, type Entry, type Status} from './scheduler';
import {bytes} from '../downloader/model';

function QueueBitmap({image}:{image:ImageBitmap}){const node=useRef<HTMLCanvasElement>(null);useEffect(()=>{node.current?.getContext('2d')?.drawImage(image,0,0,image.width,image.height);},[image]);return <figure className="file-preview"><canvas ref={node} width={image.width} height={image.height} aria-label="Submitted source thumbnail" style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:'center',borderRadius:'inherit'}}/></figure>;}
function JobThumbnail({entry}:{entry:QueueEntry}) {
  const [revision,setRevision]=useState(0);
  useEffect(()=>{const ready=(event:Event)=>{if((event as CustomEvent).detail===entry.id)setRevision(n=>n+1);};window.addEventListener('history-preview-ready',ready);return()=>window.removeEventListener('history-preview-ready',ready);},[entry.id]);
  const [failed,setFailed]=useState(false),[output,setOutput]=useState<PreviewState>();
  useEffect(()=>{let active=true;setOutput(undefined);setFailed(false);if(entry.historyThumbnailId||entry.historyOutput)void historyThumbnail(entry.historyThumbnailId??entry.id,entry.historyOutput??'').then(image=>{if(active&&image)setOutput({status:'ready',path:entry.historyOutput!,image});});return ()=>{active=false;};},[entry.id,entry.historyOutput,entry.historyThumbnailId,revision]);
  const retained=entry.historyThumbnailId||entry.historyOutput?retainedHistoryBitmap(entry.id):undefined;
  if(retained)return <QueueBitmap image={retained}/>;
  if(output) return <div className="queue-thumbnail-wrap" title={entry.historyOutput}><Thumbnail file={{category:entry.thumbnail?.category??'document'}} state={failed?{status:'fallback',path:''}:output} onError={()=>setFailed(true)}/></div>;
  const bitmap=entry.thumbnail?.bitmapKey?queueBitmap(entry.thumbnail.bitmapKey):undefined;
  if(bitmap)return <QueueBitmap image={bitmap}/>;
  if(entry.thumbnail) return <Thumbnail file={{category:entry.thumbnail.category}} state={failed?{status:'fallback',path:''}:entry.thumbnail.state} onError={()=>setFailed(true)}/>;
  return <figure className="file-preview" aria-label={entry.type+' file'}><Icon name={entry.type==='Images to PDF'?'images':entry.type==='Downloader'?'video':'document'}/></figure>;
}
const labels: Record<Status, string> = {waiting:'Waiting', running:'Running', cancelling:'Cancelling', completed:'Completed', failed:'Failed', cancelled:'Cancelled'};
export interface QueueViewProps {
  entries: readonly Entry[];
  cancel:(id:string)=>void; move:(id:string, direction:-1|1)=>void; remove:(id:string)=>void; clear:()=>void; open?:(entry:Entry, folder:boolean)=>void; actionError?:string; historyMode?:boolean; support?:ReactNode; canClear?:boolean; resetKey?:string; emptyTitle?:string;
}
// Data-only boundary also supports isolated adversarial SSR fixtures; no demo jobs enter the app.
export function QueueView({entries, cancel, move, remove, clear, open, actionError, historyMode=false,support,canClear,resetKey,emptyTitle}:QueueViewProps) {
  const [page, setPage] = useState(0);
  useEffect(()=>setPage(0),[resetKey]);
  const pageSize = 40, pages = Math.max(1, Math.ceil(entries.length / pageSize)), currentPage = Math.min(page, pages - 1);
  const waiting = entries.filter(e => e.status === 'waiting');
  const running = entries.filter(e => ['running','cancelling'].includes(e.status)).length;
  return <div className="session-queue">
    <div className="section-heading-row"><h2>{historyMode?'Saved jobs':'Session jobs'}</h2><button className="button button-secondary button-destructive" type="button" disabled={canClear===undefined?!entries.some(e => finished(e.status)):!canClear} onClick={clear}>{historyMode?'Clear history':'Clear finished'}</button></div>
    {support}
    {!historyMode && <p className="field-help numeric-value" role="status">{running.toLocaleString()} processing · {waiting.length.toLocaleString()} waiting · {entries.filter(e => finished(e.status)).length.toLocaleString()} finished</p>}
    {actionError && <p className="selection-error" role="alert">{actionError}</p>}
    {!entries.length ? <div className="empty-image-list"><h2>{emptyTitle??(historyMode?'No matching saved jobs':'No jobs in this session')}</h2>{!historyMode&&<p>Configure a task in Converter, Images to PDF, Merge PDF or Downloader, then use its primary action.</p>}</div>
      : <ol className="queue-list" start={currentPage * pageSize + 1}>{entries.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(entry => {
        const active = entry.status === 'running' || entry.status === 'cancelling', index = waiting.findIndex(e => e.id === entry.id);
        const percent = entry.percent !== null && Number.isFinite(entry.percent) ? Math.max(0, Math.min(100, entry.percent)) : undefined;
        const download = entry.download;
        const measured = download?.stage === 'downloading' ? [download.stream && download.streams ? `Source ${download.stream} of ${download.streams}` : null, download.bytes !== null ? bytes(download.bytes) : null, download.speed !== null ? `${bytes(download.speed)}/s` : null].filter(Boolean).join(' · ') : null;
        const progressUnit = download?.progressKind === 'fragments' ? 'fragments' : download?.stage === 'downloading' ? 'current source' : entry.conversion?.pagesTotal ? 'pages processed' : 'current stage';
        return <li className="queue-card" key={entry.id}><JobThumbnail entry={entry}/><div className="queue-card-content">
          <div className="queue-card-heading"><div><p className="field-help">{entry.type}</p><h3 dir="auto">{entry.title || 'Untitled task'}</h3></div><span className="queue-state" data-status={entry.status}>{labels[entry.status]}</span></div>
          <Disclosure className="file-location"><summary>Source details</summary><p className="queue-source" dir="auto" role="region" aria-label="Source paths" tabIndex={0}>{displayPathText(entry.source) || 'Source details unavailable'}</p></Disclosure>
          {entry.destination&&<p className="field-help queue-destination" dir="auto">Destination: {displayPath(entry.destination)}</p>}
          {historyMode&&<><p className="field-help numeric-value">{entry.startedAt&&<>Started {new Date(entry.startedAt).toLocaleString()} · </>}Finished {entry.finishedAt&&new Date(entry.finishedAt).toLocaleString()}</p><p className="field-help">{entry.summary}</p></>}
          <p className="job-message" data-phase={entry.status} role={entry.status === 'failed' ? 'alert' : undefined}>{displayPathText(entry.error || entry.stage)}</p>
          {Boolean(download?.diagnostics?.length) && <Disclosure className="download-diagnostics field-help"><summary>Technical diagnostics</summary><ol>{download!.diagnostics!.map((d,i)=><li key={i}><p>{d.stage} · {d.engine} · {d.exitCode===null?'no exit status':'exit '+d.exitCode}{d.selectedIds.length?' · formats '+d.selectedIds.join(', '):''}</p>{d.detail&&<pre>{displayPathText(d.detail)}</pre>}</li>)}</ol></Disclosure>}
          {entry.status === 'waiting' && <p className="field-help numeric-value">Waiting position {(index + 1).toLocaleString()} of {waiting.length.toLocaleString()}</p>}
          {active && <><progress max={100} value={percent} aria-label={`${entry.title} progress`} aria-valuetext={percent === undefined ? 'Progress unavailable for this stage' : `${download?.progressKind === 'estimated' ? 'About ' : ''}${Math.floor(percent)} percent of ${progressUnit}`}/>{percent !== undefined && <p className="field-help numeric-value">{download?.progressKind === 'estimated' ? 'About ' : ''}{Math.floor(percent)}% of {progressUnit}</p>}{measured && <p className="field-help numeric-value">{measured}</p>}</>}
          <div className="queue-actions" role="group" aria-label={`Actions for ${entry.title}`}>
            {entry.status === 'completed' && open && <><button className="button button-secondary" type="button" onClick={() => open(entry, false)}>Open output</button><button className="button button-secondary" type="button" onClick={() => open(entry, true)}>Open folder</button></>}
            {(active || entry.status === 'waiting') && <button className="button button-secondary button-destructive" type="button" disabled={entry.status === 'cancelling'} onClick={() => cancel(entry.id)}>{entry.status === 'cancelling' ? 'Cancelling…' : 'Cancel'}</button>}
            {entry.status === 'waiting' && <><button className="button button-secondary" type="button" disabled={index === 0} onClick={() => move(entry.id, -1)}>Move up<span className="sr-only"> in waiting jobs</span></button><button className="button button-secondary" type="button" disabled={index === waiting.length - 1} onClick={() => move(entry.id, 1)}>Move down<span className="sr-only"> in waiting jobs</span></button></>}
            {!active && <button className="button button-secondary button-destructive" type="button" onClick={() => remove(entry.id)}>Remove</button>}
          </div>
        </div></li>;
      })}</ol>}
    {pages > 1 && <nav className="queue-pagination" aria-label="Queue pages"><button className="button button-secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span className="numeric-value">Page {currentPage + 1} of {pages}</span><button className="button button-secondary" disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>Next</button></nav>}
  </div>;
}
