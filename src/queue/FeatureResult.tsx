import {useId, useState} from 'react';
import {displayPathText} from '../pathDisplay';
import {queue, useFeatureResult, useQueue} from './session';
import JobCard from './JobCard';
import JobDetails from './JobDetails';
import {JobThumbnail} from './JobList';
import OutputActions, {openQueueOutput, outputOpenError} from './OutputActions';
import type {Entry, TaskType} from './scheduler';
import ActiveOperationCard from './ActiveOperationCard';
import {QueueNotice} from './Queue';

export function FeatureResultCard({entry}:{entry:Entry}) {
  const [actionError, setActionError] = useState('');
  const saved = entry.status === 'completed' && !entry.outputDeleted && Boolean(entry.destination);
  function open(folder:boolean) {
    setActionError('');
    void openQueueOutput(entry, folder).catch(() => setActionError(outputOpenError));
  }
  return <JobCard entry={entry} thumbnail={<JobThumbnail entry={entry}/>}
    actions={saved && <OutputActions onOpen={open} folderOnly={entry.type === 'Split PDF' && (entry.outputCount ?? 0) > 1}/>}
    feedback={<>
      {saved && <p className="sr-only" role="status">Output saved.</p>}
      {entry.status === 'failed' && <p className="job-message" data-phase="failed" role="alert">{displayPathText(entry.error || entry.stage)}</p>}
      {entry.status === 'cancelled' && <p className="job-message" role="status">{entry.stage}</p>}
      {actionError && <p className="selection-error" role="alert">{actionError}</p>}
    </>}>
    {Boolean(entry.source || entry.destination || entry.summary || entry.download?.diagnostics?.length) && <JobDetails entry={entry} showOutcome={false}/>}
  </JobCard>;
}

export default function FeatureResult({type}:{type:TaskType}) {
  const entry = useFeatureResult(type);
  const jobs = useQueue();
  const running = jobs.find(job => job.type === type && (job.status === 'running' || job.status === 'cancelling'));
  const heading = useId();
  if (running) return <section className="feature-result feature-active" aria-label="Active operation">
    <ul className="queue-list"><ActiveOperationCard key={running.id} entry={running} cancel={id=>queue.cancel(id)}/></ul>
  </section>;
  const waiting = jobs.find(job => job.type === type && job.status === 'waiting');
  if (waiting && (!entry || type === 'Split PDF')) return <div className="feature-result"><QueueNotice entry={waiting}/></div>;
  if (!entry) return null;
  const [success, failure] = resultHeadings[type];
  return <section className="feature-result" aria-labelledby={heading}>
    <h2 id={heading}>{entry.status === 'completed' ? success : entry.status === 'cancelled' ? 'PDF split cancelled' : failure}</h2>
    <ul className="queue-list"><FeatureResultCard key={entry.id} entry={entry}/></ul>
  </section>;
}

const resultHeadings:Record<TaskType, [success:string, failure:string]> = {
  Downloader:['Downloaded media','Download failed'],
  Converter:['Converted file','Conversion failed'],
  'Images to PDF':['Created PDF','PDF creation failed'],
  'Merge PDF':['Merged PDF','PDF merge failed'],
  'Split PDF':['Split result','PDF split failed'],
  'Sign PDF':['Signed PDF','PDF signing failed'],
};
