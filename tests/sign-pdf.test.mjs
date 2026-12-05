
import assert from 'node:assert/strict';
import test from 'node:test';
import {CSS_PIXELS_PER_POINT, colors, documentPosition, fontIndex, pageClickAction, textDefaults, toolbarPosition} from '../src/sign-pdf/model.ts';
import {draftSnapshot, editorCloseAction} from '../src/sign-pdf/save.ts';
import {setupDialogLifecycle} from '../src/companion/setupDialogLifecycle.ts';

test('page placement and movement use document points at every zoom', () => {
  const page = {width:200, height:320};
  for (const zoom of [0.5, 0.75, 1, 1.25, 2]) {
    const scale = CSS_PIXELS_PER_POINT * zoom;
    const result = documentPosition(40 * scale, 64 * scale, scale, page);
    assert.ok(Math.abs(result.x - 40) < 1e-9);
    assert.ok(Math.abs(result.y - 64) < 1e-9);
    assert.deepEqual(documentPosition(-10, 5000, scale, page), {x:0, y:319.99});
  }
  assert.equal(textDefaults.sizePx, 16);
  assert.equal(textDefaults.sizePx / CSS_PIXELS_PER_POINT, 12);
  assert.deepEqual(colors, {black:'#000000', blue:'#2C74CF', red:'#C52517', green:'#227B21', white:'#FFFFFF'});
});

test('empty page click deselects before another click can place; other targets cannot place', () => {
  assert.equal(pageClickAction(true, true, true), 'deselect');
  assert.equal(pageClickAction(true, false, true), 'place');
  assert.equal(pageClickAction(true, true, false), 'deselect');
  assert.equal(pageClickAction(true, false, false), 'ignore');
  for (const selected of [true, false]) assert.equal(pageClickAction(false, selected, true), 'ignore');
});

test('the four faces are independent and a reopened draft keeps explicit text and formatting', () => {
  const flags = [[false, false], [true, false], [false, true], [true, true]];
  const boxes = flags.map(([bold, italic], index) => ({
    ...textDefaults, bold, italic, id:index + 1, page:index, x:40, y:32,
    text:'Mélanie\nSecond line', sizePx:20 + index, spacingPx:1.25, lineSpacing:1.8,
  }));
  assert.deepEqual(boxes.map(fontIndex), [0,1,2,3]);
  const snapshot = draftSnapshot([...boxes, {...boxes[0], id:8, text:' '}]);
  const reopened = structuredClone(snapshot).map((box, index) => ({...box, id:index + 1}));
  assert.deepEqual(reopened, boxes);
  reopened[0].sizePx = 40;
  assert.equal(snapshot[0].sizePx, 20);
  assert.deepEqual(draftSnapshot([]), []);
});

test('toolbar flips below, clamps at the viewport edges, and hides off page', () => {
  const viewport = {left:150, top:40, right:540, bottom:360};
  assert.deepEqual(toolbarPosition({left:200, top:150, right:240, bottom:165}, viewport, 220, 34), {left:200, top:110});
  assert.deepEqual(toolbarPosition({left:495, top:45, right:535, bottom:60}, viewport, 220, 34), {left:314, top:66});
  assert.deepEqual(toolbarPosition({left:130, top:45, right:535, bottom:300}, viewport, 300, 100), {left:156, top:254});
  assert.equal(toolbarPosition({left:100, top:370, right:200, bottom:450}, viewport, 220, 34), null);
});

test('a busy editor defers close; closing a clean reopened draft needs no staging', () => {
  assert.equal(editorCloseAction(true, true), 'wait');
  assert.equal(editorCloseAction(false, true), 'confirm');
  assert.equal(editorCloseAction(false, false), 'close');
});

test('shared dialog close, Escape, and backdrop only dismiss; pending work blocks all three', () => {
  const original = [globalThis.matchMedia, globalThis.getComputedStyle];
  globalThis.matchMedia = () => ({matches:true,addEventListener(){},removeEventListener(){}});
  globalThis.getComputedStyle = () => ({getPropertyValue:() => ''});
  try {
    for (const kind of ['x','escape','backdrop']) {
      class Dialog extends EventTarget {
        dataset = {};
        open = false;
        showModal() { this.open = true; }
        close() { this.open = false; }
        getBoundingClientRect() { return {left:0,top:0,right:100,bottom:100}; }
      }
      const dialog = new Dialog();
      let pending = true, dismissed = 0;
      const controls = setupDialogLifecycle(dialog, () => dismissed++, () => !pending);
      const input = () => {
        if (kind === 'x') controls.dismiss();
        if (kind === 'escape') dialog.dispatchEvent(new Event('cancel', {cancelable:true}));
        if (kind === 'backdrop') {
          for (const type of ['pointerdown','pointerup']) {
            dialog.dispatchEvent(Object.assign(new Event(type), {pointerId:1, button:0, clientX:-5, clientY:10}));
          }
        }
      };
      input();
      assert.equal(dialog.open, true);
      pending = false;
      input();
      assert.equal(dialog.open, false);
      assert.equal(dismissed, 1);
      controls.dispose();
    }
  } finally {
    [globalThis.matchMedia, globalThis.getComputedStyle] = original;
  }
});

test('dismissing the nested delete dialog keeps the owner open and restores the card action', () => {
  const original = [globalThis.matchMedia, globalThis.getComputedStyle];
  globalThis.matchMedia = () => ({matches:true,addEventListener(){},removeEventListener(){}});
  globalThis.getComputedStyle = () => ({getPropertyValue:() => ''});
  let focused = 'Add Signature';
  class Dialog extends EventTarget {
    constructor(initial) { super(); this.initial = initial; }
    dataset = {};
    open = false;
    showModal() { this.opener = focused; this.open = true; focused = this.initial; }
    close() { this.open = false; focused = this.opener; }
  }
  try {
    const owner = new Dialog('Saved tab'), child = new Dialog('Cancel');
    const keepOwner = setupDialogLifecycle(owner,() => assert.fail('owner closed'));
    focused = 'Delete saved signature 7';
    let pending = true, closed = 0;
    const remove = setupDialogLifecycle(child,() => closed++,() => !pending);
    assert.equal(focused,'Cancel');
    child.dispatchEvent(new Event('cancel',{cancelable:true}));
    assert.equal(child.open,true);
    pending = false;
    child.dispatchEvent(new Event('cancel',{cancelable:true}));
    assert.equal(child.open,false);
    assert.equal(owner.open,true);
    assert.equal(focused,'Delete saved signature 7');
    assert.equal(closed,1);
    remove.dispose();
    keepOwner.dispose();
  } finally {
    [globalThis.matchMedia, globalThis.getComputedStyle] = original;
  }
});