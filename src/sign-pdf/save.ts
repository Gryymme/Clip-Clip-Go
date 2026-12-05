
import {hasText, type TextBox} from './model.ts';

export function editorCloseAction(busy:boolean, dirty:boolean) {
  if (busy) return 'wait';
  return dirty ? 'confirm' : 'close';
}

export const draftSnapshot = (boxes:readonly TextBox[]) => boxes.filter(hasText).map(({id: _id, ...box}) => box);
