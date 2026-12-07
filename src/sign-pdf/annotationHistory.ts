import type {PageStroke} from './drawingModel';
import type {TextBox} from './model';
import type {Signature} from './signatureModel';

export type Annotations = {boxes:TextBox[]; signatures:Signature[]; strokes:PageStroke[]};
export type EraseHits = {boxes:Set<number>; signatures:Set<number>; strokes:Set<PageStroke>};
export const emptyHits = ():EraseHits => ({boxes:new Set(),signatures:new Set(),strokes:new Set()});
type Removed<T> = {index:number;item:T}[];
type Entry = {stroke:PageStroke} | {box:TextBox} | {signature:Signature}
  | {boxes:Removed<TextBox>; signatures:Removed<Signature>; strokes:Removed<PageStroke>};
export type AnnotationHistory = Annotations & {past:Entry[]; future:Entry[]};
type Action =
  | {kind:'boxes'; update:(boxes:TextBox[])=>TextBox[]}
  | {kind:'signatures'; update:(items:Signature[])=>Signature[]; remove?:boolean}
  | {kind:'add'; stroke:PageStroke}
  | {kind:'placeText'; box:TextBox}
  | {kind:'placeSignature'; signature:Signature}
  | {kind:'erase'; hits:EraseHits}
  | {kind:'undo'|'redo'|'reserveAsset'};

const pick = <T>(items:T[], hit:(item:T)=>boolean):Removed<T> =>
  items.flatMap((item,index) => hit(item) ? [{item,index}] : []);
const without = <T>(items:T[], removed:Removed<T>) => {
  const hits = new Set(removed.map(entry => entry.item));
  return items.filter(item => !hits.has(item));
};
const restore = <T>(items:T[], removed:Removed<T>) => {
  const next = items.slice();
  for (const {index,item} of removed) next.splice(index,0,item);
  return next;
};

function apply(items:Annotations, entry:Entry, undo:boolean):Annotations {
  if ('stroke' in entry) {
    return {...items,strokes:undo ? items.strokes.filter(item => item !== entry.stroke) : [...items.strokes,entry.stroke]};
  }
  if ('box' in entry) return {...items,boxes:undo
    ? items.boxes.filter(item => item.id !== entry.box.id) : [...items.boxes,entry.box]};
  if ('signature' in entry) return {...items,signatures:undo
    ? items.signatures.filter(item => item.id !== entry.signature.id) : [...items.signatures,entry.signature]};
  if (undo) return {
    boxes:restore(items.boxes,entry.boxes),signatures:restore(items.signatures,entry.signatures),strokes:restore(items.strokes,entry.strokes),
  };
  // Text and signatures can be edited after an undo, so resolve their current
  // objects by ID when applying the original erasure again.
  const boxes = new Set(entry.boxes.map(({item}) => item.id));
  const signatures = new Set(entry.signatures.map(({item}) => item.id));
  return {boxes:items.boxes.filter(item => !boxes.has(item.id)),
    signatures:items.signatures.filter(item => !signatures.has(item.id)), strokes:without(items.strokes,entry.strokes)};
}

export function retainedAssets(history:AnnotationHistory) {
  const ids = new Set(history.signatures.map(item => item.assetId));
  for (const entry of [...history.past,...history.future]) {
    if ('signature' in entry) ids.add(entry.signature.assetId);
    if ('signatures' in entry) for (const {item} of entry.signatures) ids.add(item.assetId);
  }
  return ids;
}

export function annotationHistory(state:AnnotationHistory, action:Action):AnnotationHistory {
  if (action.kind === 'boxes') {
    const boxes = action.update(state.boxes);
    if (state.boxes.length === boxes.length) return {...state,boxes};
    return {...state,boxes,past:state.past.filter(entry => !('box' in entry) || boxes.some(box => box.id === entry.box.id)),future:[]};
  }
  if (action.kind === 'signatures') {
    const signatures = action.update(state.signatures);
    return action.remove ? {...state,signatures,future:[],past:state.past.filter(entry =>
      !('signature' in entry) || signatures.some(item => item.id === entry.signature.id))} : {...state,signatures};
  }
  if (action.kind === 'reserveAsset') {
    if (retainedAssets(state).size < 16) return state;
    const next = {...state,past:state.past.slice(),future:[]};
    while (retainedAssets(next).size >= 16 && next.past.length) next.past.shift();
    return next;
  }
  if (action.kind === 'undo') {
    const entry = state.past.at(-1);
    if (!entry) return state;
    const saved = 'signature' in entry ? {signature:state.signatures.find(item => item.id === entry.signature.id) ?? entry.signature}
      : 'box' in entry ? {box:state.boxes.find(item => item.id === entry.box.id) ?? entry.box} : entry;
    return {...apply(state,entry,true),past:state.past.slice(0,-1),future:[...state.future,saved]};
  }
  if (action.kind === 'redo') {
    const entry = state.future.at(-1);
    if (!entry) return state;
    const refreshed = 'signatures' in entry ? {
      boxes:pick(state.boxes,box => entry.boxes.some(({item}) => item.id === box.id)),
      signatures:pick(state.signatures,signature => entry.signatures.some(({item}) => item.id === signature.id)),
      strokes:entry.strokes,
    } : entry;
    return {...apply(state,entry,false),past:[...state.past,refreshed],future:state.future.slice(0,-1)};
  }
  if (action.kind !== 'add' && action.kind !== 'erase' && action.kind !== 'placeText' && action.kind !== 'placeSignature') return state;
  let entry:Entry;
  if (action.kind === 'add') entry = {stroke:action.stroke};
  else if (action.kind === 'placeText') entry = {box:action.box};
  else if (action.kind === 'placeSignature') entry = {signature:action.signature};
  else {
    const {hits} = action;
    entry = {boxes:pick(state.boxes,item => hits.boxes.has(item.id)),
      signatures:pick(state.signatures,item => hits.signatures.has(item.id)),
      strokes:pick(state.strokes,item => hits.strokes.has(item))};
    if (!entry.boxes.length && !entry.signatures.length && !entry.strokes.length) return state;
  }
  return {...apply(state,entry,false),past:[...state.past,entry].slice(-200),future:[]};
}
