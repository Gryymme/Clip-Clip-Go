import {useEffect, useMemo, useRef, useState} from 'react';
import JobCard from './JobCard';
import {JobThumbnail} from './JobList';
import {advanceVisualProgress, progressEta, progressReading} from './featureProgress';
import type {Entry, TaskType} from './scheduler';
import OutputActions, {queueDestinationFolder} from './OutputActions';

const activity: Record<TaskType, string> = {
  Downloader:'Downloading media…',
  Converter:'Converting file…',
  'Images to PDF':'Converting images…',
  'Merge PDF':'Merging PDFs…',
  'Split PDF':'Splitting PDF…',
  'Sign PDF':'Signing PDF…',
};

function formatEta(seconds: number) {
  const [value, unit] = seconds < 60 ? [Math.ceil(seconds), 'second']
    : seconds < 3600 ? [Math.ceil(seconds / 60), 'minute'] : [Math.ceil(seconds / 3600), 'hour'];
  return `About ${value} ${unit}${value === 1 ? '' : 's'} remaining…`;
}

export default function ActiveOperationCard({entry, cancel}:{entry:Entry;cancel:(id:string)=>void}) {
  const {observed,percent} = progressReading(entry);
  const highestReading = useRef(observed);
  const [visual,setVisual] = useState(() => advanceVisualProgress(entry.type === 'Split PDF' ? 0 : 2, observed, false));
  const cancelling = entry.status === 'cancelling';
  const destination = entry.type === 'Split PDF' ? undefined : entry.plannedDestination;
  const [approvedDestination,setApprovedDestination] = useState<string>();
  const [folderError,setFolderError] = useState('');
  useEffect(() => {
    if (!destination) return;
    let current = true;
    void queueDestinationFolder(destination, false).then(approved => {
      if (current && approved) setApprovedDestination(destination);
    }).catch(() => {});
    return () => { current = false; };
  }, [destination]);
  async function openFolder() {
    if (!destination || approvedDestination !== destination) return;
    setFolderError('');
    try {
      if (await queueDestinationFolder(destination, true)) return;
      setApprovedDestination(undefined);
    } catch { /* The folder may have become unavailable since validation. */ }
    setFolderError('Could not open the destination folder. Check that it is still accessible.');
  }
  useEffect(() => {
    highestReading.current = Math.max(highestReading.current, observed);
    const reading = highestReading.current;
    setVisual(value => advanceVisualProgress(value, reading, false));
    if (cancelling || entry.type === 'Split PDF') return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const lastReading = Date.now();
    const timer = setInterval(() => {
      if (!motion.matches && (percent === undefined || Date.now() - lastReading >= 1200))
        setVisual(value => advanceVisualProgress(value, reading, true));
    },200);
    return () => clearInterval(timer);
  },[observed, percent, cancelling, entry.type]);

  const download = entry.download;
  const category = entry.thumbnail?.category;
  const name = entry.type === 'Downloader' && (category === 'audio' || category === 'video')
    ? `Downloading ${category}…` : activity[entry.type];
  const input = entry.type === 'Converter' || entry.type === 'Sign PDF' || entry.type === 'Split PDF';
  const path = input ? entry.source : entry.destination;
  const title = path?.split(/[\\/]/).pop() || entry.title;
  const label = cancelling ? 'Cancelling…' : name;
  const unit = download?.stage === 'downloading' ? download.progressKind === 'fragments' ? ' of source fragments' : ' of the current source'
    : entry.conversion?.pagesTotal ? ' of pages' : entry.type === 'Split PDF' ? ' of PDFs prepared' : download?.stage === 'converting' ? ' of conversion' : '';
  const measured = !cancelling && percent !== undefined
    ? `${download?.progressKind === 'estimated' ? 'About ' : ''}${Math.floor(Math.min(99,percent))}%${unit}` : undefined;
  const eta = useMemo(() => progressEta(entry, Date.now()), [entry]);

  return <JobCard entry={entry} thumbnail={<JobThumbnail entry={entry}/>} active={{title, label}}
    feedback={<>
      <div className="feature-progress-track" role="progressbar" aria-label={`${title} progress`}
        aria-valuenow={measured ? Math.min(99,percent!) : undefined} aria-valuetext={measured}>
        <span style={{transform:`scaleX(${visual/100})`}}/>
      </div>
      {eta !== undefined && <p className="field-help numeric-value">{formatEta(eta)}</p>}
      {entry.type === 'Split PDF' && <p className="field-help numeric-value" role="status">{entry.stage}</p>}
      {folderError && <p className="selection-error" role="alert">{folderError}</p>}
    </>}
    actions={<>
      {entry.type !== 'Split PDF' && <OutputActions outputDisabled folderDisabled={!destination || approvedDestination !== destination} onOpen={() => void openFolder()}/>}
      <button type="button" className="button button-secondary button-destructive active-operation-cancel" disabled={cancelling}
        onClick={() => cancel(entry.id)}>{cancelling?'Cancelling…':'Cancel'}</button>
    </>}
  />;
}
