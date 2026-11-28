import {invoke,isTauri} from '@tauri-apps/api/core';
import type {Thumbnail} from '../converter/preview';
export interface CacheRow {key:string;image:Thumbnail;hash:number;bytes:number;at:number}
export interface ThumbnailStorage {get(key:string):Promise<CacheRow|undefined>;put(row:CacheRow):Promise<void>;list():Promise<Pick<CacheRow,'key'|'bytes'|'at'>[]>;remove(key:string):Promise<void>}
const validKey=(key:string)=>/^[a-zA-Z0-9-]{1,100}$/.test(key);
function hash(value:string){let n=2166136261;for(let i=0;i<value.length;i++)n=Math.imul(n^value.charCodeAt(i),16777619);return n>>>0;}
export function validThumbnail(image:Thumbnail){
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||image.width>320||image.height>240||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image.dataUrl)||image.dataUrl.length>524310)return false;
 try{const data=atob(image.dataUrl.slice(22));const size=(p:number)=>[0,1,2,3].reduce((v,i)=>v*256+data.charCodeAt(p+i),0);return data.slice(0,8)==='\x89PNG\r\n\x1a\n'&&size(16)===image.width&&size(20)===image.height;}catch{return false;}
}
// Dedicated app-origin IndexedDB, containing only small PNG copies and opaque IDs.
export function browserThumbnailStorage():ThumbnailStorage {
 let opened:Promise<IDBDatabase>|undefined;
 const db=()=>opened??=new Promise((resolve,reject)=>{const request=indexedDB.open('clipclipgo-history-thumbnails-v1',1);request.onupgradeneeded=()=>{request.result.createObjectStore('images',{keyPath:'key'});request.result.createObjectStore('meta',{keyPath:'key'});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Thumbnail storage blocked'));});
 async function read<T>(store:string,key?:string):Promise<T>{const database=await db();return new Promise((resolve,reject)=>{const t=database.transaction(store,'readonly'),r=key===undefined?t.objectStore(store).getAll():t.objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function write(row:CacheRow|undefined,key:string){const database=await db();return new Promise<void>((resolve,reject)=>{const t=database.transaction(['images','meta'],'readwrite');if(row){t.objectStore('images').put(row);t.objectStore('meta').put({key,bytes:row.bytes,at:row.at});}else{t.objectStore('images').delete(key);t.objectStore('meta').delete(key);}t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
 return {get:key=>read('images',key),list:()=>read('meta'),put:row=>write(row,row.key),remove:key=>write(undefined,key)};
}
export function thumbnailCache(storage:ThumbnailStorage,maxItems=128,maxBytes=24*1024*1024){
 let tail:Promise<unknown>=Promise.resolve();
 function serial<T>(run:()=>Promise<T>){const result=tail.then(run);tail=result.catch(()=>{});return result;}
 return {
 get:(key:string)=>serial(async()=>{if(!validKey(key))return null;const row=await storage.get(key);if(!row)return null;if(row.key!==key||!validThumbnail(row.image)||row.hash!==hash(row.image.dataUrl)){await storage.remove(key);return null;}return row.image;}).catch(()=>null),
 put:(key:string,image:Thumbnail)=>serial(async()=>{if(!validKey(key)||!validThumbnail(image))return false;const copy={dataUrl:image.dataUrl,width:image.width,height:image.height};const bytes=copy.dataUrl.length*2;if(bytes>maxBytes)return false;const rows=(await storage.list()).filter(r=>r.key!==key).sort((a,b)=>a.at-b.at);let size=rows.reduce((n,r)=>n+r.bytes,bytes);while(rows.length>=maxItems||size>maxBytes){const old=rows.shift();if(!old)break;await storage.remove(old.key);size-=old.bytes;}await storage.put({key,image:copy,hash:hash(copy.dataUrl),bytes,at:Date.now()});return true;}).catch(()=>false),
 prune:(keys:string[])=>serial(async()=>{const keep=new Set(keys.filter(validKey));for(const row of await storage.list())if(!keep.has(row.key))await storage.remove(row.key);}).catch(()=>{}),
 drain:()=>tail,
 };
}
const legacyStorage=browserThumbnailStorage();
const legacyCleanup=thumbnailCache(legacyStorage);
export const pruneLegacyThumbnails=(ids:string[])=>legacyCleanup.prune(ids);
// Native production cache survives WebView profile/origin changes. Valid legacy
// IndexedDB rows are migrated on demand; the presentation path remains a data URL.
export function nativeThumbnailStorage(legacy:ThumbnailStorage=legacyStorage):ThumbnailStorage {
 const call=<T>(change:unknown)=>invoke<T>('history_thumbnail_cache',{change});
 return {
 get:async key=>{const row=await call<CacheRow|undefined>({action:'get',key}).catch(()=>undefined);if(row)return row;const old=await legacy.get(key).catch(()=>undefined);if(old&&validThumbnail(old.image)){await call({action:'put',row:old});return old;}return undefined;},
 put:row=>call({action:'put',row}),list:async()=>{const rows=await call<Pick<CacheRow,'key'|'bytes'|'at'>[]>({action:'list'});const old=await legacy.list().catch(()=>[]);return [...rows,...old.filter(r=>!rows.some(n=>n.key===r.key))];},remove:async key=>{await call({action:'remove',key});await legacy.remove(key).catch(()=>{});},
 };
}
export const savedThumbnails=thumbnailCache(isTauri()?nativeThumbnailStorage():browserThumbnailStorage(),isTauri()?500:128,isTauri()?512*1024*1024:24*1024*1024);
