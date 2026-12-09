import {displayPath,displayPathText} from '../pathDisplay';
import type {Entry} from './scheduler';
import TechnicalDiagnostics from './TechnicalDiagnostics';

function pathKey(value:string) {
 return /^(?:[a-z]:[\\/]|\\\\)/i.test(value) ? value.replaceAll('/', '\\').toLowerCase() : value;
}

export default function JobDetails({entry,history=false,showOutcome=true}:{entry:Entry;history?:boolean;showOutcome?:boolean}){
 const destination=displayPath(entry.destination||entry.historyOutput||'');
 const seen=new Set(destination?[pathKey(destination)]:[]);
 const sources=entry.source.split(/\r?\n/).filter(Boolean).map(displayPathText).filter(source=>{
  const key=pathKey(source);
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 });
 return <>{(sources.length>0||showOutcome&&!entry.source)&&<section className="job-source-details" aria-label="Source details">
   <h4>Source details</h4>
   <p className="queue-source field-help" dir="auto" role="region" aria-label="Source paths" tabIndex={0}>{sources.join('\n')||'Source details unavailable'}</p>
 </section>}
 {destination&&<section className="job-output-details" aria-label="Destination">
   <h4>Destination</h4>
   <p className="field-help queue-destination" dir="auto">{destination}</p>
 </section>}
 {history&&<p className="field-help numeric-value">{entry.startedAt&&<>Started {new Date(entry.startedAt).toLocaleString()} · </>}Finished {entry.finishedAt?new Date(entry.finishedAt).toLocaleString():'Unavailable'}</p>}
 {entry.summary&&<p className="field-help">{entry.summary}</p>}
 {showOutcome&&(history||!['running','cancelling','waiting'].includes(entry.status))&&<p className="job-message" data-phase={entry.status} role={entry.status==='failed'?'alert':undefined}>{displayPathText(entry.error||entry.stage)}</p>}
 <TechnicalDiagnostics items={history?entry.savedDiagnostics?.items:entry.download?.diagnostics}/></>;
}
