import {useState} from 'react';
import {queue,useQueue} from './session';
import type {Entry} from './scheduler';
import {QueueView} from './JobList';
import {openQueueOutput,outputOpenError} from './OutputActions';
export {QueueView} from './JobList';
export function QueueNotice({entry}:{entry:Entry}) {
  if (entry.status !== 'waiting') return null;
  return <p className="field-help queue-notice" role="status">Added to Queue.</p>;
}
export default function Queue() {
  const entries = useQueue();
  const [actionError, setActionError] = useState<string>();
  function open(entry:Entry, folder:boolean) {
    setActionError(undefined);
    void openQueueOutput(entry, folder).catch(() => setActionError(outputOpenError));
  }
  return <QueueView entries={entries} cancel={id => queue.cancel(id)} move={(id, direction) => queue.move(id, direction)} remove={id => queue.remove(id)} clear={() => queue.clearFinished()} open={open} actionError={actionError}/>;
}
