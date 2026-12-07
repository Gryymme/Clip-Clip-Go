
import type {Asset, Placement} from './signatureModel';
import type {PageStroke} from './drawingModel';

export const CSS_PIXELS_PER_POINT = 96 / 72;
export const MAX_BOXES = 150;
export const MAX_TEXT = 1200;
export const colors = {black:'#000000', blue:'#2C74CF', red:'#C52517', green:'#227B21', white:'#FFFFFF'} as const;
export type Color = keyof typeof colors;
export interface PageSize {width:number; height:number}
export interface FontMetrics {local:string; ascent:number; descent:number}
export interface DocumentInfo {
  name:string; pages:PageSize[]; signed:boolean; fonts:FontMetrics[]; boxes:DraftBox[];
  signatures:Placement[]; signatureAssets:Asset[]; drawings:PageStroke[];
}
export interface TextBox {
  id:number; page:number; x:number; y:number; text:string; color:Color;
  sizePx:number; spacingPx:number; lineSpacing:number;
  bold:boolean; italic:boolean;
}
export type DraftBox = Omit<TextBox, 'id'>;
export const textDefaults = {text:'', color:'black', sizePx:16, spacingPx:0, lineSpacing:1.4, bold:false, italic:false} as const;
export const resetTextStyle = ():Pick<TextBox,'color'|'sizePx'> =>
  ({color:textDefaults.color,sizePx:textDefaults.sizePx});
export const fontIndex = (box: Pick<TextBox, 'bold' | 'italic'>) => Number(box.bold) + 2 * Number(box.italic);
export function pageClickAction(hitPage:boolean, selected:boolean, placing:boolean) {
  if (!hitPage) return 'ignore';
  if (selected) return 'deselect';
  return placing ? 'place' : 'ignore';
}
export const hasText = (box: TextBox) => Boolean(box.text.trim());

export const clamp = (value:number, min:number, max:number) => Math.max(min, Math.min(value, max));
export function documentPosition(left:number, top:number, cssScale:number, page:PageSize) {
  return {
    x:clamp(left / cssScale, 0, page.width - 0.01),
    y:clamp(top / cssScale, 0, page.height - 0.01),
  };
}

interface Rect {left:number; top:number; right:number; bottom:number}
export function toolbarPosition(box:Rect, viewport:Rect, width:number, height:number) {
  if (box.right <= viewport.left || box.left >= viewport.right
      || box.bottom <= viewport.top || box.top >= viewport.bottom) return null;
  const gap = 6;
  const above = box.top - height - gap;
  const below = box.bottom + gap;
  return {
    left:clamp(box.left, viewport.left + gap, viewport.right - width - gap),
    top:clamp(above >= viewport.top + gap ? above : below, viewport.top + gap, viewport.bottom - height - gap),
  };
}
