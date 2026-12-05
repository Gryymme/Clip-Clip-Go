import assert from 'node:assert/strict';
import test from 'node:test';
import {CSS_PIXELS_PER_POINT, documentPosition, pageClickAction} from '../src/sign-pdf/model.ts';
import {unsupportedNotice, signatureNoticeDuration, signatureNoticeExit} from '../src/sign-pdf/signatureNotice.ts';
import {drawAction, draggedRotation, emptyHistory, initialInk, maxWeight, normalizedRotation, rotateVector,
  rotationStep, signatureCenter, signatureInkClip, weightStepPercent, movementKey, placeSignature, positionSignature, resizeSignature, tabForKey, usableDrawing} from '../src/sign-pdf/signatureModel.ts';

test('draw history preserves colored strokes, clears reversibly, and branches after undo', () => {
  const blue = {color:'blue',points:[{x:1,y:5},{x:20,y:12}]};
  const red = {color:'red',points:[{x:2,y:6},{x:8,y:13}]};
  const dot = {color:'green',points:[{x:20,y:40}]};
  assert.equal(usableDrawing([dot]), false);
  assert.equal(usableDrawing([blue,dot]), true);
  let history = drawAction(drawAction(emptyHistory,blue),red);
  history = drawAction(history,'undo');
  assert.deepEqual(history.strokes,[blue]);
  history = drawAction(history,'redo');
  assert.deepEqual(history.strokes,[blue,red]);
  history = drawAction(history,'clear');
  assert.equal(usableDrawing(history.strokes),false);
  history = drawAction(history,'undo');
  assert.deepEqual(history.strokes,[blue,red]);
  history = drawAction(history,dot);
  assert.deepEqual(history.strokes,[blue,red,dot]);
  assert.equal(history.future.length,0);
  assert.deepEqual(emptyHistory.strokes,[]);
});

test('all three tabs wrap by arrow keys and Home/End choose the edge tab', () => {
  assert.equal(tabForKey('draw','ArrowRight'),'upload');
  assert.equal(tabForKey('upload','ArrowRight'),'saved');
  assert.equal(tabForKey('saved','ArrowRight'),'draw');
  assert.equal(tabForKey('draw','ArrowLeft'),'saved');
  assert.equal(tabForKey('saved','ArrowLeft'),'upload');
  assert.equal(tabForKey('upload','Home'),'saved');
  assert.equal(tabForKey('draw','End'),'upload');
  assert.equal(tabForKey('draw','Tab'),undefined);
  assert.equal(tabForKey('upload','Escape'),undefined);
});

test('size and movement are in PDF points and stay on varied page sizes at different zooms', () => {
  const asset = {id:1,width:300,height:90};
  for (const page of [{width:200,height:300},{width:300,height:200},{width:12,height:8}]) {
    for (const zoom of [0.5,0.75,1,1.5,2]) {
      const scale = CSS_PIXELS_PER_POINT * zoom;
      const point = documentPosition(70 * scale,140 * scale,scale,page);
      const placed = placeSignature(point,asset,page);
      assert.equal(placed.width,Math.min(144,page.width));
      assert.ok(placed.x + placed.width <= page.width);
      assert.ok(placed.y + placed.width * 0.3 <= page.height);
      const moved = positionSignature({x:-400,y:700},placed.width,0.3,page);
      assert.equal(moved.x,0);
      assert.equal(moved.y,page.height - moved.width * 0.3);
    }
  }
  assert.equal(pageClickAction(false,false,true),'ignore');
  assert.equal(pageClickAction(true,true,true),'deselect');
  assert.equal(pageClickAction(true,true,false),'deselect');
  assert.equal(maxWeight,8);
  assert.equal(weightStepPercent,0.05);
  assert.equal(initialInk({...asset,isImage:true}),'black');
  assert.equal(initialInk({...asset,isImage:false}),null);
});

test('all four resize handles retain the opposite corner and keep the same aspect ratio', () => {
  const page = {width:246,height:300};
  const original = {assetId:1,page:0,x:80,y:90,width:60,weight:3,angle:0};
  const ratio = 0.42;
  const opposite = (corner,item) => ({
    x:item.x + (corner.endsWith('w') ? item.width : 0),
    y:item.y + (corner.startsWith('n') ? item.width * ratio : 0),
  });
  for (const corner of ['nw','ne','sw','se']) {
    for (const factor of [30,1000,-1000]) {
      const delta = {x:corner.endsWith('w') ? -factor : factor,y:corner.startsWith('n') ? -factor : factor};
      const resized = resizeSignature(original,corner,delta,ratio,page);
      const before = opposite(corner,original), after = opposite(corner,resized);
      assert.ok(Math.abs(before.x - after.x) < 1e-8);
      assert.ok(Math.abs(before.y - after.y) < 1e-8);
      assert.ok(resized.width >= 12);
      assert.ok(resized.x >= 0 && resized.y >= 0);
      assert.ok(resized.x + resized.width <= page.width + 1e-8);
      assert.ok(resized.y + resized.width * ratio <= page.height + 1e-8);
    }
  }
  assert.deepEqual(movementKey('ArrowLeft',false),{x:-1,y:0});
  assert.deepEqual(movementKey('ArrowDown',true),{x:0,y:10});
  assert.equal(movementKey('Home',false),undefined);
});

test('rotation preserves the center and follows a clockwise drag across zoom and the angle seam', () => {
  const placement = {assetId:1,page:0,x:35,y:15,width:80,weight:2,ink:'red',angle:345};
  const center = signatureCenter(placement,0.5);
  assert.equal(normalizedRotation(placement.angle + rotationStep),0);
  assert.equal(normalizedRotation(-15),345);
  assert.equal(normalizedRotation(359.99999),0);
  for (const zoom of [0.5,1,1.25,2]) {
    const page = {width:200,height:280};
    const scale = CSS_PIXELS_PER_POINT * zoom;
    const from = documentPosition((center.x+20)*scale,center.y*scale,scale,page);
    const to = documentPosition(center.x*scale,(center.y+20)*scale,scale,page);
    const angle = draggedRotation(placement.angle,center,from,to);
    assert.equal(angle,75);
    assert.deepEqual(signatureCenter({...placement,angle},0.5),center);
    assert.deepEqual({...placement,angle},{...placement,angle:75});
  }
  const seamFrom = rotateVector({x:20,y:0},175), seamTo = rotateVector({x:20,y:0},185);
  assert.equal(draggedRotation(0,{x:0,y:0},seamFrom,seamTo),10);
  const polygon = signatureInkClip({...placement,angle:90},0.5,{width:200,height:280});
  assert.match(polygon,/^polygon\(/);
  const first = polygon.match(/^polygon\(([^%]+)% ([^%]+)%/);
  assert.ok(Math.abs(Number(first[1]) - 6.25) < 1e-8);
  assert.ok(Math.abs(Number(first[2]) - 237.5) < 1e-8);
});

test('rotated resizing follows the dragged diagonal and keeps the opposite corner fixed', () => {
  const page = {width:240,height:300}, ratio = 0.55;
  for (const angle of [45,90,213,315]) {
    const start = {assetId:1,page:0,x:70,y:80,width:70,weight:0,ink:null,angle};
    for (const corner of ['nw','ne','sw','se']) {
      const signX = corner.endsWith('w') ? -1 : 1;
      const signY = corner.startsWith('n') ? -1 : 1;
      const anchor = (item) => {
        const center = signatureCenter(item,ratio);
        const delta = rotateVector({x:-signX*item.width / 2,y:-signY*item.width*ratio / 2},angle);
        return {x:center.x + delta.x,y:center.y + delta.y};
      };
      const delta = rotateVector({x:signX*20,y:signY*20*ratio},angle);
      const moved = {...start,...resizeSignature(start,corner,delta,ratio,page)};
      assert.ok(Math.abs(moved.width - 90) < 1e-8);
      assert.ok(Math.hypot(anchor(start).x-anchor(moved).x,anchor(start).y-anchor(moved).y) < 1e-8);
      const edge = {...start,...resizeSignature(start,corner,{x:delta.x*50,y:delta.y*50},ratio,page)};
      assert.ok(edge.x >= 0 && edge.y >= 0 && edge.x+edge.width <= page.width+1e-8);
      assert.ok(edge.y+edge.width*ratio <= page.height+1e-8);
    }
  }
});

test('unsupported-image notice lasts three seconds, restarts, and clears both timers on disposal', () => {
  let now = 0, nextId = 0;
  const events = [], timers = new Map();
  const notice = unsupportedNotice(
    () => events.push('show'), () => events.push('exit'), () => events.push('hide'),
    (task, wait) => { timers.set(++nextId,{task, at:now + wait}); return nextId; },
    id => timers.delete(id),
  );
  function tick(ms) {
    const end = now + ms;
    while (true) {
      const next = [...timers].sort((a,b) => a[1].at-b[1].at)[0];
      if (!next || next[1].at > end) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].task();
    }
    now = end;
  }
  notice.display();
  tick(1000);
  notice.display();
  tick(signatureNoticeDuration - 1);
  assert.deepEqual(events,['show','show']);
  tick(1);
  assert.deepEqual(events,['show','show','exit']);
  notice.display();
  tick(signatureNoticeExit);
  assert.equal(events.at(-1),'show');
  tick(signatureNoticeDuration);
  assert.deepEqual(events.slice(-2),['exit','hide']);
  notice.display();
  notice.dispose();
  tick(signatureNoticeDuration + signatureNoticeExit);
  assert.equal(timers.size,0);
  assert.deepEqual(events.slice(-2),['show','hide']);
});
