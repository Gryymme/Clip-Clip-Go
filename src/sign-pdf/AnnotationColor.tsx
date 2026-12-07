import type {PointerEvent} from 'react';
import Icon from '../components/Icon';
import {colors, type Color} from './model';

export function retainCaret(event:PointerEvent<HTMLButtonElement>) {
  if (event.button === 0) event.preventDefault();
}

export function AnnotationColorButton({label,color,expanded,disabled,toggle}:{
  label:string; color:Color|null; expanded:boolean; disabled:boolean; toggle:()=>void;
}) {
  return <button type="button" className="sign-tool-button" aria-label={label} title={label}
    aria-expanded={expanded} disabled={disabled} onPointerDown={retainCaret} onClick={toggle}>
    {color ? <span className="sign-color-sample" style={{backgroundColor:colors[color]}} /> : <Icon name="image" />}
    <Icon name="chevron" />
  </button>;
}

export function AnnotationColors({label,color,disabled,choose,original}:{
  label:string; color:Color|null; disabled:boolean; choose:(color:Color)=>void; original?:()=>void;
}) {
  return <div className="sign-toolbar-panel" role="group" aria-label={label}>
    {(Object.keys(colors) as Color[]).map(ink => {
      const name = ink[0].toUpperCase() + ink.slice(1);
      return <button type="button" key={ink} className="sign-tool-button" aria-pressed={color === ink}
        aria-label={name} title={name} disabled={disabled} onPointerDown={retainCaret} onClick={() => choose(ink)}>
        <span className="sign-color-sample" style={{backgroundColor:colors[ink]}} />
      </button>;
    })}
    {original && <button type="button" className="sign-tool-button" aria-pressed={color === null}
      disabled={disabled} onPointerDown={retainCaret} onClick={original}>Original color</button>}
  </div>;
}
