import Disclosure from '../components/Disclosure';
import {displayPath,displayPathText} from '../pathDisplay';
import type {Entry} from './scheduler';
import TechnicalDiagnostics from './TechnicalDiagnostics';
export default function JobDetails({entry,history=false}:{entry:Entry;history?:boolean}){
 const destination=entry.destination||entry.historyOutput;
 return <><Disclosure className="file-location"><summary>Source details</summary><p className="queue-source" dir="auto" role="region" aria-label="Source paths" tabIndex={0}>{displayPathText(entry.source)||'Source details unavailable'}</p></Disclosure>
 {destination&&<p className="field-help queue-destination" dir="auto">Destination: {displayPath(destination)}</p>}
 {history&&<p className="field-help numeric-value">{entry.startedAt&&<>Started {new Date(entry.startedAt).toLocaleString()} · </>}Finished {entry.finishedAt?new Date(entry.finishedAt).toLocaleString():'Unavailable'}</p>}
 {entry.summary&&<p className="field-help">{entry.summary}</p>}
 {(history||!['running','cancelling','waiting'].includes(entry.status))&&<p className="job-message" data-phase={entry.status} role={entry.status==='failed'?'alert':undefined}>{displayPathText(entry.error||entry.stage)}</p>}
 <TechnicalDiagnostics items={history?entry.savedDiagnostics?.items:entry.download?.diagnostics}/></>;
}
