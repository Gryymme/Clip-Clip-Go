import assert from 'node:assert/strict';
import test from 'node:test';
import {brushes, colorAtPoint, drawingHistory, drawingPoint, drawingShortcut, highlighterColors, highlighterOpacity, rgbFromInk} from '../src/sign-pdf/drawingModel.ts';
import {brushPoints, brushShape, highlightSnap, strokePath} from '../src/sign-pdf/strokeGeometry.ts';
import {pad, signaturePadRadius} from '../src/sign-pdf/signatureModel.ts';

test('one completed stroke is one undo step and a new stroke drops redo', () => {
  const original = {page:0,color:[22,103,224],brush:'pen',thickness:1.5,points:[{x:7,y:8},{x:22,y:9}]};
  const second = {...original,page:1,brush:'marker',thickness:5};
  const third = {...original,brush:'highlighter',thickness:12};
  let history = drawingHistory({strokes:[original],redo:[]},second);
  history = drawingHistory(history,'undo');
  assert.deepEqual(history,{strokes:[original],redo:[second]});
  history = drawingHistory(history,'redo');
  assert.deepEqual(history,{strokes:[original,second],redo:[]});
  history = drawingHistory(drawingHistory(history,'undo'),third);
  assert.deepEqual(drawingHistory(history,'redo'),{strokes:[original,third],redo:[]});
});

test('Ctrl+Z and Ctrl+Shift+Z target drawings only outside text editing', () => {
  assert.equal(drawingShortcut('z',true,false,false,false,false),'undo');
  assert.equal(drawingShortcut('Z',true,true,false,false,false),'redo');
  for (const shift of [true,false]) {
    assert.equal(drawingShortcut('z',true,shift,false,false,true),undefined);
  }
  assert.equal(drawingShortcut('z',true,false,true,false,false),undefined);
  assert.equal(drawingShortcut('z',false,false,false,true,false),undefined);
  assert.equal(drawingShortcut('y',true,false,false,false,false),undefined);
});

test('partial pointer travel stays in page coordinates across scrolling and zoom', () => {
  const page = {width:215,height:345};
  for (const zoom of [0.5,1,1.5,2]) {
    const rect = {left:110,top:-24,width:page.width*zoom,height:page.height*zoom};
    const pointAt = (x,y) => drawingPoint({x:rect.left+x*zoom,y:rect.top+y*zoom},rect,page);
    assert.deepEqual(pointAt(24,74),{x:24,y:74});
    assert.deepEqual(pointAt(-12,77),{x:-12,y:77});
    assert.deepEqual(pointAt(12,84),{x:12,y:84});
    assert.deepEqual(pointAt(-1000,6000),{x:-215,y:690});
  }
});

test('the wheel yields RGB colors and the brushes have distinct defaults', () => {
  assert.deepEqual(colorAtPoint(0,-1),{hue:0,saturation:1});
  assert.deepEqual(colorAtPoint(1,0),{hue:90,saturation:1});
  assert.deepEqual(rgbFromInk({hue:120,saturation:1,value:1}),[0,255,0]);
  assert.deepEqual(rgbFromInk({hue:220,saturation:0,value:0.5}),[128,128,128]);
  assert.deepEqual(rgbFromInk({hue:30,saturation:1,value:0}),[0,0,0]);
  assert.equal(highlighterOpacity,0.32);
  assert.deepEqual(Object.values(brushes).map(brush=>brush.initial),[4.5,1.5,12]);
});

test('the drawn signature pad previews subtle, bounded weight steps', () => {
  const ink = [{color:'red',points:[{x:8,y:55},{x:615,y:53}]}];
  assert.equal(signaturePadRadius(0,ink),pad.radius);
  assert.ok(signaturePadRadius(-8,ink) >= pad.radius/2);
  assert.ok(signaturePadRadius(-8,ink) < signaturePadRadius(-1,ink));
  assert.ok(signaturePadRadius(-1,ink) < signaturePadRadius(0,ink));
  assert.ok(signaturePadRadius(1,ink) > signaturePadRadius(0,ink));
  assert.equal(signaturePadRadius(0,ink),pad.radius);
});

const testPage = {width:200,height:240};
const geometryFor = (points,lines,page=testPage,textOnly=false) => {
  const snap = highlightSnap(lines,page,textOnly);
  points.forEach((point,index) => snap.sample(point,points[index-1]));
  return snap.geometry(points,4096);
};

test('Pen connects raw samples while Marker smooths stored geometry without moving the ends', () => {
  const raw = [{x:3,y:4},{x:10,y:13},{x:20,y:4}];
  assert.strictEqual(brushPoints('pen',raw),raw);
  assert.equal(strokePath({points:brushPoints('pen',raw)}),'M3 4L10 13L20 4');
  const smoothed = brushPoints('marker',raw);
  assert.deepEqual(smoothed,[raw[0],{x:10.75,y:8.5},raw[2]]);
  const staged = JSON.parse(JSON.stringify(smoothed));
  assert.equal(strokePath({points:staged}),'M3 4L10.75 8.5L20 4');
  assert.deepEqual(brushShape('highlighter'),{cap:'butt',join:'bevel'});
});

test('ten distinct named neon inks are available independent of the custom wheel', () => {
  assert.equal(highlighterColors.length,10);
  assert.equal(new Set(highlighterColors.map(ink => ink.name)).size,10);
  assert.equal(new Set(highlighterColors.map(ink => ink.color.join(','))).size,10);
  assert.ok(highlighterColors.every(({color}) => Math.max(...color) === 255));
});

test('Highlighter locks to one line through wobble, contraction, reversal and draft reopen', () => {
  const rows = [
    {start:{x:12,y:30},end:{x:144,y:30},halfHeight:4},
    {start:{x:12,y:52},end:{x:144,y:52},halfHeight:4},
  ];
  const first = [{x:35,y:30},{x:55,y:28},{x:114,y:52},{x:132,y:77}];
  const point = (x,y) => ({x,y});
  const expected = x => ({points:[point(35,30),point(x,30)]});
  assert.deepEqual(geometryFor(first,rows),expected(132));
  assert.deepEqual(geometryFor([...first,point(57,52)],rows,testPage,true),expected(57));
  assert.deepEqual(geometryFor([...first,point(15,52)],rows,testPage,true),expected(15));
  assert.deepEqual(geometryFor([...first,point(-20,90)],rows),expected(12));
  assert.equal(geometryFor([...first,point(35,52)],rows),undefined);

  const next = geometryFor([point(106,49),point(70,53),point(20,30)],rows);
  assert.deepEqual(next,{points:[point(106,52),point(20,52)]});
  const stroke = {page:0,brush:'highlighter',color:[100,220,110],thickness:10,...next};
  const initial = {strokes:[{...stroke,...expected(57)},stroke],redo:[]};
  const undone = drawingHistory(initial,'undo');
  assert.equal(undone.strokes.length,1);
  assert.deepEqual(drawingHistory(undone,'redo').strokes,JSON.parse(JSON.stringify(initial.strokes)));

  // Sparse sampling across both bands acquires the first one crossed.
  const swept = geometryFor([point(30,16),point(100,64)],rows,testPage,true);
  assert.ok(swept.points.every(p => p.y === 30));
  assert.equal(swept.points[1].x,100);
});

test('rotated text snaps in the same page coordinates at every zoom and scan fallback is freehand', () => {
  const rotated = [{start:{x:66,y:10},end:{x:66,y:148},halfHeight:5}];
  const raw = [{x:69,y:25},{x:64,y:45},{x:68,y:104}];
  for (const zoom of [0.5,1.25,2]) {
    const rect = {left:-40,top:70,width:testPage.width*zoom,height:testPage.height*zoom};
    const samples = raw.map(p=>drawingPoint({x:rect.left+p.x*zoom,y:rect.top+p.y*zoom},rect,testPage));
    assert.deepEqual(geometryFor(samples,rotated),{points:[{x:66,y:25},{x:66,y:104}]});
  }
  assert.strictEqual(geometryFor(raw,[]).points,raw);
  const outside = raw.map(p=>({...p,x:p.x+80}));
  assert.strictEqual(geometryFor(outside,rotated).points,outside);
  assert.equal(geometryFor(raw,[],testPage,true),undefined);
  assert.equal(geometryFor(outside,rotated,testPage,true),undefined);

  // A long coalesced step can cross a narrow glyph strip with neither endpoint in it.
  const crossed = geometryFor([{x:32,y:11},{x:99,y:105}],rotated);
  assert.equal(crossed.points.length,2);
  assert.ok(crossed.points.every(point=>point.x===66));
});