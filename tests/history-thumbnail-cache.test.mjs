import {Scheduler} from '../src/queue/scheduler.ts';
import test from 'node:test';import assert from 'node:assert/strict';
import {thumbnailCache,validThumbnail,nativeThumbnailStorage} from '../src/history/thumbnailCache.ts';
const image={dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=',width:1,height:1};
function memory(){const rows=new Map();return {rows,get:async k=>rows.get(k),put:async r=>{rows.set(r.key,structuredClone(r));},list:async()=>[...rows.values()].map(({key,bytes,at})=>({key,bytes,at})),remove:async k=>{rows.delete(k);}};}
test('independent copies survive Queue mutation, cache recreation and cleanup of another reference',async()=>{
 const storage=memory();const cache=thumbnailCache(storage);const queued={...image};assert.equal(await cache.put('job-one',queued),true);await cache.put('job-two',queued);queued.dataUrl='blob:expired';
 const restarted=thumbnailCache(storage);assert.deepEqual(await restarted.get('job-one'),image);await restarted.prune(['job-two']);assert.equal(await restarted.get('job-one'),null);assert.deepEqual(await restarted.get('job-two'),image);
});
test('invalid references, remote/object URLs, corrupt cache, quota failure and eviction fall back safely',async()=>{
 const storage=memory(),cache=thumbnailCache(storage,1,2000);assert.ok(validThumbnail(image));assert.equal(await cache.put('../media.png',image),false);assert.equal(await cache.put('job',{...image,dataUrl:'https://example.test/secret?token=private'}),false);assert.equal(await cache.put('job',{...image,dataUrl:'blob:temporary'}),false);
 await cache.put('first',image);await cache.put('second',image);assert.equal(await cache.get('first'),null);storage.rows.get('second').image.dataUrl+='AA';assert.equal(await cache.get('second'),null);assert.equal(storage.rows.size,0);
 const failing=thumbnailCache({...storage,put:async()=>{throw Error('quota');}});assert.equal(await failing.put('job',image),false);assert.equal(await failing.get('job'),null);
});

test('clearing completed Queue entries leaves the independently persisted History image',async()=>{
 const storage=memory(),cache=thumbnailCache(storage),queue=new Scheduler();let recordId,write;
 queue.onTerminal(entry=>{recordId=entry.attemptId;write=cache.put(recordId,entry.thumbnail.state.image);});
 queue.submit({type:'Converter',title:'Disposable thumbnail fixture',source:'fixture.png',destination:'output.png',thumbnail:{category:'image',state:{status:'ready',path:'fixture.png',image}}},{run:async()=>{}});
 while(!recordId)await new Promise(r=>setImmediate(r));await write;queue.clearFinished();assert.equal(queue.getSnapshot().length,0);assert.deepEqual(await thumbnailCache(storage).get(recordId),image);
});

test('native cache migrates valid legacy data and prunes both backends without media paths',async()=>{
 const legacy=memory(),old=thumbnailCache(legacy);await old.put('legacy-one',image);await old.put('legacy-two',image);
 const rows=new Map(),previous=globalThis.window;
 globalThis.window={__TAURI_INTERNALS__:{invoke:async(cmd,{change})=>{assert.equal(cmd,'history_thumbnail_cache');assert.ok(!JSON.stringify(change).includes('https:'));if(change.action==='get')return rows.get(change.key)??null;if(change.action==='list')return [...rows.values()];if(change.action==='put')rows.set(change.row.key,structuredClone(change.row));if(change.action==='remove')rows.delete(change.key);}}};
 try{const cache=thumbnailCache(nativeThumbnailStorage(legacy));assert.deepEqual(await cache.get('legacy-one'),image);assert.ok(rows.has('legacy-one'));await cache.prune(['legacy-one']);assert.equal(legacy.rows.has('legacy-two'),false);assert.deepEqual(await thumbnailCache(nativeThumbnailStorage(legacy)).get('legacy-one'),image);await cache.prune([]);assert.equal(rows.size,0);assert.equal(legacy.rows.size,0);}finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
