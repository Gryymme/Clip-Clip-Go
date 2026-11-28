import {displayPath} from '../pathDisplay';
import {useEffect,useRef,useState} from 'react';

import {invoke} from '@tauri-apps/api/core';

import {setupDialogLifecycle} from '../companion/setupDialogLifecycle';

import type {HistoryRecord} from './model';

import {history} from './store';

import {forgetHistoryThumbnails} from './thumbnails';

export default function RemoveDialog({record,onClosed}:{record:HistoryRecord;onClosed:()=>void}){

 const node=useRef<HTMLDialogElement>(null),lifecycle=useRef<ReturnType<typeof setupDialogLifecycle>>(null),lock=useRef(false);

 const [pending,setPending]=useState(false),[error,setError]=useState('');

 useEffect(()=>{const n=node.current!;const owner=setupDialogLifecycle(n,()=>{onClosed();if(document.activeElement===document.body)document.getElementById('main-content')?.focus();});lifecycle.current=owner;const cancel=(e:Event)=>{e.preventDefault();if(!lock.current)owner.close();};n.addEventListener('cancel',cancel);return()=>{n.removeEventListener('cancel',cancel);owner.dispose();};},[onClosed]);

 async function remove(recycle:boolean){if(lock.current)return;lock.current=true;setPending(true);setError('');try{if(recycle)await invoke('history_delete',{id:record.id});await history.change(recycle?{action:'load'}:{action:'remove',id:record.id});if(history.getSnapshot().error)throw Error(history.getSnapshot().error);forgetHistoryThumbnails();lifecycle.current?.close();}catch(e){setError(String(e));lock.current=false;setPending(false);}}

 const files=record.publishedFiles??[];
 const outputs=(files.length?files.map(f=>f.path):[record.output??'Output unavailable']).map(displayPath);
 const filename=(path:string)=>path.split(/[\\/]/).pop()||path;
 const names=outputs.map(filename);

 return <dialog ref={node} className="companion-dialog" aria-labelledby="remove-history-title"><header className="setup-dialog-heading"><h2 id="remove-history-title">Delete File</h2><button type="button" className="button button-secondary button-destructive" aria-label="Close Delete File" disabled={pending} onClick={()=>lifecycle.current?.close()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div className="companion-dialog-content"><ul className="removal-output-list">{outputs.map((path,index)=><li key={path} title={path}>{names.filter(name=>name===names[index]).length>1?path:names[index]}</li>)}</ul>{error&&<p role="alert" className="selection-error">{error}</p>}</div><footer className="removal-dialog-footer"><button autoFocus className="button button-secondary" disabled={pending} onClick={()=>void remove(false)}>Remove from the list</button><button className="button button-secondary button-destructive" disabled={pending||!files.length} onClick={()=>void remove(true)}>Delete file</button></footer></dialog>;

}

