import {listen} from '@tauri-apps/api/event';
import {savedThumbnails} from './thumbnailCache.ts';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {afterMainCommit} from '../mainStartup.ts';
import type {Thumbnail} from '../converter/preview';
let tail:Promise<unknown>=Promise.resolve();
const cache=new Map<string,Promise<Thumbnail|null>>();
export function historyThumbnail(id:string,output:string){
 const key=id+'|'+output;let task=cache.get(key);if(task)return task;
 task=tail.then(async()=>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([savedThumbnails.get(id).then(image=>image??invoke<Thumbnail>('history_thumbnail',{id}).catch(()=>null)),new Promise<null>(r=>{timer=setTimeout(()=>r(null),4000);})]);}finally{clearTimeout(timer);}});
 tail=task;
 cache.set(key,task);while(cache.size>80)cache.delete(cache.keys().next().value!);return task;
}
export function forgetHistoryThumbnails(id?:string){if(id){for(const key of cache.keys())if(key.startsWith(id+'|'))cache.delete(key);}else cache.clear();}

if(isTauri())afterMainCommit(() => {
 void listen<string>('history-preview-ready',event=>{forgetHistoryThumbnails(event.payload);window.dispatchEvent(new CustomEvent('history-preview-ready',{detail:event.payload}));}).catch(()=>{});
});
