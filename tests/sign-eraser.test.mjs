import assert from 'node:assert/strict';
import test from 'node:test';
import {annotationHistory, emptyHits, retainedAssets} from '../src/sign-pdf/annotationHistory.ts';
import {drawingPoint} from '../src/sign-pdf/drawingModel.ts';
import {clipSegment, signatureHit, strokeHit} from '../src/sign-pdf/eraserGeometry.ts';
import {textDefaults} from '../src/sign-pdf/model.ts';

const point = (x,y) => ({x,y});
const page = {width:300,height:400};
const pen = {page:0,brush:'pen',color:[0,0,0],thickness:1.5,points:[point(20,40),point(100,40)]};
const highlight = {page:0,brush:'highlighter',color:[255,220,0],thickness:12,
  points:[point(20,60),point(65,60),point(95,60),point(150,60)],breaks:[2]};
const signature = {id:1,assetId:4,page:0,x:130,y:90,width:60,angle:90,weight:0,ink:null,
  asset:{id:4,width:120,height:20,isImage:false,initialWeight:0}};
const box = {id:7,page:0,x:80,y:130,...textDefaults,text:'Erase me'};
const kept = {...box,id:8,page:1,text:'Keep me'};
const initial = {boxes:[box,kept],signatures:[signature],strokes:[pen,highlight],past:[],future:[]};

test('eraser sweeps through ink and rotated signatures at every zoom and scroll offset', () => {
  for (const zoom of [.5,1,2]) {
    const rect = {left:250,top:-100,width:page.width*zoom,height:page.height*zoom};
    const xy = (x,y) => drawingPoint(point(rect.left+x*zoom,rect.top+y*zoom),rect,page);
    const tap = (x,y) => [xy(x,y),xy(x,y)];
    assert.equal(strokeHit(pen,[xy(55,18),xy(55,55)],3/zoom),true);
    assert.equal(strokeHit(pen,tap(55,54),3/zoom),false);
    assert.equal(strokeHit(highlight,tap(40,65),3/zoom),true);
    assert.equal(strokeHit(highlight,tap(80,60),3/zoom),false,'gap between highlight subpaths');
    assert.equal(signatureHit(signature,[xy(158,60),xy(158,135)],3/zoom),true);
    assert.equal(signatureHit(signature,tap(138,95),3/zoom),false,'outside rotated hit area');
    assert.equal(Boolean(clipSegment([xy(20,135),xy(210,135)],{left:80,top:130,right:120,bottom:145})),true);
    assert.equal(clipSegment([xy(-15,40),xy(-20,100)],{left:0,top:0,right:page.width,bottom:page.height}),undefined);
  }
});

test('one mixed eraser gesture is one undo step and redo preserves unrelated edits', () => {
  const hits = {...emptyHits(),boxes:new Set([box.id]),signatures:new Set([signature.id]),strokes:new Set([pen,highlight])};
  const erased = annotationHistory(initial,{kind:'erase',hits});
  assert.equal(erased.past.length,1);
  assert.deepEqual(erased.boxes,[kept]);
  assert.deepEqual(erased.strokes,[]);
  assert.deepEqual(erased.signatures,[]);
  assert.deepEqual([...retainedAssets(erased)],[signature.assetId]);
  const empty = annotationHistory(erased,{kind:'erase',hits});
  assert.equal(empty,erased);
  const restored = annotationHistory(erased,{kind:'undo'});
  assert.deepEqual(restored.boxes,initial.boxes);
  assert.deepEqual(restored.strokes,initial.strokes);
  assert.deepEqual(restored.signatures,initial.signatures);
  const edited = annotationHistory(restored,{kind:'boxes',update:items => items.map(item =>
    ({...item,text:item.id === box.id ? 'Edited after undo' : 'Unrelated edit'}))});
  const redone = annotationHistory(edited,{kind:'redo'});
  assert.equal(redone.boxes[0].text,'Unrelated edit');
  assert.equal(annotationHistory(redone,{kind:'undo'}).boxes[0].text,'Edited after undo');
  const branched = annotationHistory(restored,{kind:'add',stroke:{...pen,page:1}});
  assert.deepEqual(branched.future,[]);
});
