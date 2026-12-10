import {useCallback,useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {queue,useQueue,markOutputDeleted} from './session';
import {finished,type Entry} from './scheduler';
import {QueueView} from './JobList';
import {openQueueOutput,outputOpenError} from './OutputActions';
import RemoveDialog from '../history/RemoveDialog';
import {history} from '../history/store';
import {forgetHistoryThumbnails} from '../history/thumbnails';
export {QueueView} from './JobList';
export function QueueNotice({entry}:{entry:Entry}) {
  if (entry.status !== 'waiting') return null;
  return <p className="field-help queue-notice" role="status">Added to Queue.</p>;
}
function QueueRemoval({entry,onClosed}:{entry:Entry;onClosed:()=>void}) {
  const [files,setFiles]=useState<string[]>([]);
  const {publicationId,destination}=entry;
  useEffect(()=>{
    if(publicationId==null||entry.outputDeleted||entry.status!=='completed')return;
    let active=true;
    void invoke<string[]>('queue_removal_paths',{output:destination,publicationId})
      .then(paths=>{if(active)setFiles(paths);}).catch(()=>{});
    return ()=>{active=false;};
  },[publicationId,destination,entry.outputDeleted,entry.status]);
  return <RemoveDialog paths={files.length?files:[destination||'Output unavailable']} canDelete={files.length>0}
    multiple={entry.type==='Split PDF'&&(entry.outputCount??0)>1}
    onClosed={onClosed} removeFromList={()=>queue.remove(entry.id)} deleteFile={async()=>{
      if(publicationId==null)return;
      await history.drain();
      await invoke('queue_delete_output',{output:destination,publicationId,attemptId:entry.attemptId});
      markOutputDeleted(publicationId);
      queue.remove(entry.id);
      await history.change({action:'load'});
      forgetHistoryThumbnails();
    }}/>;
}
export default function Queue() {
  const entries = useQueue();
  const [actionError, setActionError] = useState<string>();
  const [removing, setRemoving] = useState<Entry>();
  const closeRemoval=useCallback(()=>setRemoving(undefined),[]);
  function open(entry:Entry, folder:boolean) {
    setActionError(undefined);
    void openQueueOutput(entry, folder).catch(() => setActionError(outputOpenError));
  }
  function remove(id:string) {
    const entry=entries.find(job=>job.id===id);
    if(entry&&finished(entry.status))setRemoving(entry);
    else queue.remove(id);
  }
  return <QueueView entries={entries} cancel={id => queue.cancel(id)} move={(id, direction) => queue.move(id, direction)} remove={remove} clear={() => queue.clearFinished()} open={open} actionError={actionError}
    support={removing&&<QueueRemoval key={removing.id} entry={removing} onClosed={closeRemoval}/>}/>;
}
