import test from 'node:test';import assert from 'node:assert/strict';
import {captureLoadedThumbnail,loadedThumbnail,queueBitmap,retainQueueBitmaps} from '../src/downloader/thumbnailSnapshot.ts';
test('loaded pixels retain submission identity across edits/navigation and bounded eviction',async()=>{
 const saved=globalThis.createImageBitmap;let n=0;const bitmaps=[];
 globalThis.createImageBitmap=async()=>{const image={id:++n,closed:false,close(){this.closed=true;}};bitmaps.push(image);return image;};
 try{const element={src:'https://example.test/first.png'};captureLoadedThumbnail(element);element.src='https://example.test/later.png';await new Promise(r=>setImmediate(r));
 const first=loadedThumbnail('https://example.test/first.png');assert.ok(first);assert.equal(loadedThumbnail(element.src),undefined);const image=queueBitmap(first);retainQueueBitmaps([first]);
 for(let i=0;i<90;i++){captureLoadedThumbnail({src:'https://example.test/'+i+'.png'});await new Promise(r=>setImmediate(r));}
 assert.equal(queueBitmap(first),image);assert.equal(image.closed,false);assert.ok(bitmaps.some(b=>b.closed));retainQueueBitmaps([]);
 }finally{globalThis.createImageBitmap=saved;}
});
