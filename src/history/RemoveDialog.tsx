import {displayPath} from '../pathDisplay';
import {useEffect,useRef,useState} from 'react';

import {invoke} from '@tauri-apps/api/core';

import {setupDialogLifecycle} from '../companion/setupDialogLifecycle';

import type {HistoryRecord} from './model';

import {history} from './store';

import {forgetHistoryThumbnails} from './thumbnails';
import {markOutputDeleted} from '../queue/session';

export function HistoryRemoveDialog({record,onClosed}:{record:HistoryRecord;onClosed:()=>void}) {
 const files=record.publishedFiles?.map(file=>file.path)??[];
 const [canDelete,setCanDelete]=useState(false);
 const hasReceipt=files.length>0&&!record.outputDeleted;
 useEffect(()=>{
  if(!hasReceipt)return;
  let active=true;
  void invoke<string[]>('history_removal_paths',{id:record.id})
    .then(paths=>{if(active)setCanDelete(paths.length>0);}).catch(()=>{});
  return ()=>{active=false;};
 },[hasReceipt,record.id]);
 return <RemoveDialog paths={files.length?files:[record.output??'Output unavailable']} canDelete={canDelete&&hasReceipt}
  multiple={record.task==='Split PDF'&&(record.outputCount??0)>1}
  onClosed={onClosed} removeFromList={async()=>{
   await history.change({action:'remove',id:record.id});
   const {error}=history.getSnapshot();
   if(error)throw Error(error);
   forgetHistoryThumbnails();
  }} deleteFile={async()=>{
   const id=await invoke<number|null>('history_delete',{id:record.id});
   if(typeof id==='number')markOutputDeleted(id);
   await history.change({action:'load'});
   forgetHistoryThumbnails();
  }}/>;
}

export default function RemoveDialog({paths,canDelete,multiple=false,onClosed,removeFromList,deleteFile}:{
 paths:string[];canDelete:boolean;multiple?:boolean;onClosed:()=>void;removeFromList:()=>Promise<void>|void;deleteFile:()=>Promise<void>;
}){

 const node=useRef<HTMLDialogElement>(null),lifecycle=useRef<ReturnType<typeof setupDialogLifecycle>>(null),lock=useRef(false);

 const [pending,setPending]=useState(false),[error,setError]=useState('');

 useEffect(()=>{const n=node.current!;const owner=setupDialogLifecycle(n,()=>{onClosed();if(document.activeElement===document.body)document.getElementById('main-content')?.focus();},()=>!lock.current);lifecycle.current=owner;return()=>owner.dispose();},[onClosed]);

 async function remove(action:()=>Promise<void>|void){if(lock.current)return;lock.current=true;setPending(true);setError('');try{await action();lifecycle.current?.close();}catch(e){setError(e instanceof Error?e.message:String(e));lock.current=false;setPending(false);}}

 const title=multiple?'Delete Files':'Delete File';
 return <dialog ref={node} className="companion-dialog" aria-labelledby="remove-history-title"><header className="setup-dialog-heading"><h2 id="remove-history-title">{title}</h2><button type="button" className="button button-secondary button-destructive" aria-label={`Close ${title}`} disabled={pending} onClick={()=>lifecycle.current?.dismiss()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div className="companion-dialog-content"><ul className="removal-output-list">{paths.map(path=><li key={path}>{displayPath(path)}</li>)}</ul>{error&&<p role="alert" className="selection-error">{error}</p>}</div><footer className="removal-dialog-footer"><button type="button" autoFocus className="button button-secondary" disabled={pending} onClick={()=>void remove(removeFromList)}>Remove from list</button><button type="button" className="button button-secondary button-destructive" disabled={pending||!canDelete} onClick={()=>void remove(deleteFile)}>{multiple?'Delete files':'Delete file'}</button></footer></dialog>;

}

