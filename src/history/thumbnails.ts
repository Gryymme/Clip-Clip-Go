import {invoke} from '@tauri-apps/api/core';
import type {Thumbnail} from '../converter/preview';
let tail:Promise<unknown>=Promise.resolve();
const cache=new Map<string,Promise<Thumbnail|null>>();
export function historyThumbnail(id:string,output:string){
 const key=id+'|'+output;let task=cache.get(key);if(task)return task;
 task=tail.then(async()=>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([invoke<Thumbnail>('history_thumbnail',{id}).catch(()=>null),new Promise<null>(r=>{timer=setTimeout(()=>r(null),4000);})]);}finally{clearTimeout(timer);}});
 tail=task;
 cache.set(key,task);while(cache.size>80)cache.delete(cache.keys().next().value!);return task;
}
export function forgetHistoryThumbnails(){cache.clear();}
