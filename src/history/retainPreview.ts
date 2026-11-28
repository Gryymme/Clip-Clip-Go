import {isTauri} from '@tauri-apps/api/core';
import {forgetHistoryThumbnails} from './thumbnails.ts';
import type {Entry} from '../queue/scheduler';
import type {Thumbnail} from '../converter/preview';
import {queueBitmap,queuePreviewImage} from '../downloader/thumbnailSnapshot.ts';
import {savedThumbnails,validThumbnail,pruneLegacyThumbnails} from './thumbnailCache.ts';
const live=new Map<string,ImageBitmap>();
const pending=new Set<Promise<unknown>>();
export function retainedHistoryBitmap(id:string){return live.get(id);}
export function pruneHistoryPreviews(ids:string[]){const keep=new Set(ids);for(const [id,image] of live)if(!keep.has(id)){image.close();live.delete(id);}if(isTauri())void pruneLegacyThumbnails(ids);else void savedThumbnails.prune(ids);}
export async function historyPreviewDrain(){if(!pending.size)return savedThumbnails.drain();let timer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([Promise.allSettled([...pending]).then(()=>savedThumbnails.drain()),new Promise(r=>{timer=setTimeout(r,10000);})]);}finally{clearTimeout(timer);}}
// Begin the copy synchronously at completion, before Queue removal can release it.
export function captureHistoryPreview(entry:Entry):Promise<Thumbnail|ImageBitmap|null>{
 const preview=entry.thumbnail;if(!preview)return Promise.resolve(null);
 const bitmap=preview.bitmapKey?queueBitmap(preview.bitmapKey):undefined;
 if(bitmap){const fallback=createImageBitmap(bitmap).catch(()=>null);const clean=preview.bitmapKey?queuePreviewImage(preview.bitmapKey):undefined;return clean?clean.then(async image=>{const copy=await fallback;if(image){copy?.close();return image;}return copy;}):fallback;}
 return Promise.resolve(preview.state.status==='ready'&&validThumbnail(preview.state.image)?{...preview.state.image}:null);
}
function notify(id:string){forgetHistoryThumbnails(id);if(typeof window!=='undefined'&&window.dispatchEvent)window.dispatchEvent(new CustomEvent('history-preview-ready',{detail:id}));}
export function retainHistoryPreview(id:string,copy:Promise<Thumbnail|ImageBitmap|null>,ready:Promise<unknown>,exists:()=>boolean){
 const task=(async()=>{const image=await copy;await ready;if(!image)return;if(!exists()){if(!('dataUrl' in image))image.close();return;}
 if('dataUrl' in image){await savedThumbnails.put(id,image);notify(id);return;}
 live.get(id)?.close();live.set(id,image);while(live.size>80){const key=live.keys().next().value!;live.get(key)!.close();live.delete(key);}
 // Export only origin-clean pixels. A tainted canvas is retained in memory;
 // never fetch the source again or bypass browser readback protections.
 try{const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d')!.drawImage(image,0,0);const dataUrl=canvas.toDataURL('image/png');if(exists())await savedThumbnails.put(id,{dataUrl,width:image.width,height:image.height});}catch{}
 notify(id);
 })().catch(()=>{});pending.add(task);void task.finally(()=>pending.delete(task));
}
