import test from 'node:test';import assert from 'node:assert/strict';
import {historyThumbnail,forgetHistoryThumbnails} from '../src/history/thumbnails.ts';
test('History thumbnail requests deduplicate, serialize, cache fallback and clear on removal',async()=>{
 const saved=globalThis.window;const pending=[],calls=[];globalThis.window={__TAURI_INTERNALS__:{invoke(cmd,args){calls.push({cmd,args});return new Promise((resolve,reject)=>pending.push({resolve,reject}));}}};
 try{forgetHistoryThumbnails();const a=historyThumbnail('first','C:/output.png');assert.equal(historyThumbnail('first','C:/output.png'),a);const b=historyThumbnail('second','C:/other.png');await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);
 const image={dataUrl:'data:image/png;base64,fixture',width:16,height:16};pending.shift().resolve(image);assert.equal(await a,image);await new Promise(r=>setImmediate(r));assert.equal(calls.length,2);pending.shift().reject(Error('unsupported provider'));assert.equal(await b,null);assert.equal(await historyThumbnail('second','C:/other.png'),null);assert.equal(calls.length,2);
 forgetHistoryThumbnails();const c=historyThumbnail('second','C:/other.png');await new Promise(r=>setImmediate(r));assert.equal(calls.length,3);pending.shift().resolve(image);assert.equal(await c,image);
 const hung=historyThumbnail('hung','C:/hung.png');await new Promise(r=>setImmediate(r));assert.equal(await hung,null);
 }finally{globalThis.window=saved;forgetHistoryThumbnails();}
});
