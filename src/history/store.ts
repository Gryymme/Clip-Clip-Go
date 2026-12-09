import {pruneHistoryPreviews,historyPreviewDrain} from './retainPreview.ts';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {useSyncExternalStore} from 'react';
import {afterMainCommit} from '../mainStartup.ts';
import type {HistoryRecord} from './model';
import {savedTitle} from './title.ts';
export interface HistoryState {records:HistoryRecord[];enabled:boolean;loading:boolean;error?:string}
export class HistoryStore {
 private state:HistoryState={records:[],enabled:true,loading:true};
 private listeners=new Set<()=>void>(); private tail=Promise.resolve();
 private transport:(change:unknown,publicationId?:number)=>Promise<{records:HistoryRecord[];enabled:boolean}>;
 constructor(transport:(change:unknown,publicationId?:number)=>Promise<{records:HistoryRecord[];enabled:boolean}>){this.transport=transport;}
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn);};};
 getSnapshot=()=>this.state;
 drain=()=>this.tail.then(()=>historyPreviewDrain());
 change(change:unknown,publicationId?:number){
  this.tail=this.tail.then(async()=>{try{const saved=await this.transport(change,publicationId);this.state={records:saved.records.map(record=>typeof record.title==='string'?{...record,title:savedTitle(record)}:record),enabled:saved.enabled,loading:false};pruneHistoryPreviews(saved.records.map(r=>r.id));}
   catch{this.state={...this.state,loading:false,error:'History is unavailable. Check app-data permissions/disk space or repair history-v1.json, then Retry. Unreadable files are preserved.'};}
   this.listeners.forEach(fn=>fn());});return this.tail;
 }
}
export const history=new HistoryStore((change,publicationId)=>invoke('history_change',{change,publicationId}));
if(isTauri())afterMainCommit(() => { void history.change({action:'load'}); });
export const useHistory=()=>useSyncExternalStore(history.subscribe,history.getSnapshot,history.getSnapshot);
