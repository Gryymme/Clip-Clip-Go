import {useState, useSyncExternalStore} from 'react';
import {displayPathText} from '../pathDisplay';
import {featureResults} from './session';
import JobCard from './JobCard';
import JobDetails from './JobDetails';
import {JobThumbnail} from './JobList';
import OutputActions, {openQueueOutput, outputOpenError} from './OutputActions';
import type {Entry, TaskType} from './scheduler';

export function FeatureResultCard({entry}:{entry:Entry}) {
  const [actionError, setActionError] = useState('');
  const saved = entry.status === 'completed' && Boolean(entry.destination);
  function open(folder:boolean) {
    setActionError('');
    void openQueueOutput(entry, folder).catch(() => setActionError(outputOpenError));
  }
  return <JobCard entry={entry} thumbnail={<JobThumbnail entry={entry}/>}
    actions={saved && <OutputActions onOpen={open}/>}
    feedback={<>
      {saved && <p className="sr-only" role="status">Output saved.</p>}
      {entry.status === 'failed' && <p className="job-message" data-phase="failed" role="alert">{displayPathText(entry.error || entry.stage)}</p>}
      {actionError && <p className="selection-error" role="alert">{actionError}</p>}
    </>}>
    {Boolean(entry.source || entry.destination || entry.summary || entry.download?.diagnostics?.length) && <JobDetails entry={entry} showOutcome={false}/>}
  </JobCard>;
}

export default function FeatureResult({type}:{type:TaskType}) {
  const entry = useSyncExternalStore(featureResults.subscribe, featureResults.getSnapshot, featureResults.getSnapshot)[type];
  if (!entry) return null;
  return <section className="feature-result" aria-label="Latest result">
    <ul className="queue-list"><FeatureResultCard key={entry.id} entry={entry}/></ul>
  </section>;
}
