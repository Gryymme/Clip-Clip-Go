
import {useRef, useState, type RefObject} from 'react';
import Icon from '../components/Icon';
import {clamp, resetTextStyle, type TextBox} from './model';
import {AnnotationColorButton, AnnotationColors, retainCaret} from './AnnotationColor';
import {useAnchoredToolbar} from './useAnchoredToolbar';

interface Props {
  box: TextBox;
  scroll: RefObject<HTMLDivElement | null>;
  change: (patch: Partial<TextBox>) => void;
  remove: () => void;
  disabled: boolean;
}



export default function TextToolbar({box, scroll, change, remove, disabled}:Props) {
  const toolbar = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<'color' | 'spacing' | null>(null);

  useAnchoredToolbar(toolbar, scroll, 'sign-textbox-' + box.id);


  return <div ref={toolbar} className="sign-text-toolbar" role="group" aria-label="Textbox formatting"
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setPanel(null);
      document.getElementById('sign-input-' + box.id)?.focus({preventScroll:true});
    }}>
    <div className="sign-toolbar-row">
      <AnnotationColorButton label="Text color" color={box.color} expanded={panel === 'color'} disabled={disabled}
        toggle={() => setPanel(panel === 'color' ? null : 'color')} />
      <div className="sign-tool-group" role="group" aria-label="Font size at 100 percent zoom">
        <button type="button" className="sign-tool-button" aria-label="Decrease font size" title="Decrease font size" disabled={disabled || box.sizePx <= 6}
          onPointerDown={retainCaret} onClick={() => change({sizePx:box.sizePx - 1})}>−</button>
        <output className="sign-size" aria-label="Font size">{box.sizePx} px</output>
        <button type="button" className="sign-tool-button" aria-label="Increase font size" title="Increase font size" disabled={disabled || box.sizePx >= 72}
          onPointerDown={retainCaret} onClick={() => change({sizePx:box.sizePx + 1})}>+</button>
      </div>
      <button type="button" className="sign-tool-button sign-bold" aria-label="Bold" title="Bold" aria-pressed={box.bold}
        disabled={disabled} onPointerDown={retainCaret} onClick={() => change({bold:!box.bold})}>B</button>
      <button type="button" className="sign-tool-button sign-italic" aria-label="Italic" title="Italic" aria-pressed={box.italic}
        disabled={disabled} onPointerDown={retainCaret} onClick={() => change({italic:!box.italic})}><Icon name="italic" /></button>
      <button type="button" className="sign-tool-button" aria-label="Text spacing" title="Text spacing" aria-expanded={panel === 'spacing'}
        disabled={disabled} onPointerDown={retainCaret} onClick={() => setPanel(panel === 'spacing' ? null : 'spacing')}><Icon name="spacing" /></button>
      <button type="button" className="sign-tool-button" aria-label="Reset text style" title="Reset text style"
        disabled={disabled} onPointerDown={retainCaret} onClick={() => change(resetTextStyle())}><Icon name="reset" /></button>
      <button type="button" className="sign-tool-button sign-delete" aria-label="Delete textbox" title="Delete textbox"
        disabled={disabled} onPointerDown={retainCaret} onClick={remove}><Icon name="trash" /></button>
    </div>
    {panel === 'color' && <AnnotationColors label="Text colors" color={box.color} disabled={disabled}
      choose={color => change({color})} />}
    {panel === 'spacing' && <div className="sign-toolbar-panel sign-spacing-panel">
      <div className="sign-tool-group" role="group" aria-label="Character spacing">
        <span>Character:</span>
        <button type="button" className="sign-tool-button" aria-label="Decrease character spacing" disabled={disabled || box.spacingPx <= 0}
          onPointerDown={retainCaret} onClick={() => change({spacingPx:clamp(box.spacingPx - 0.25, 0, 2)})}>−</button>
        <output aria-label="Character spacing">{box.spacingPx} px</output>
        <button type="button" className="sign-tool-button" aria-label="Increase character spacing" disabled={disabled || box.spacingPx >= 2}
          onPointerDown={retainCaret} onClick={() => change({spacingPx:clamp(box.spacingPx + 0.25, 0, 2)})}>+</button>
      </div>
      <div className="sign-tool-group" role="group" aria-label="Line spacing">
        <span>Line:</span>
        <button type="button" className="sign-tool-button" aria-label="Decrease line spacing" disabled={disabled || box.lineSpacing <= 1}
          onPointerDown={retainCaret} onClick={() => change({lineSpacing:clamp(Math.round(box.lineSpacing * 10 - 1) / 10, 1, 2.5)})}>−</button>
        <output aria-label="Line spacing">{box.lineSpacing.toFixed(1)}×</output>
        <button type="button" className="sign-tool-button" aria-label="Increase line spacing" disabled={disabled || box.lineSpacing >= 2.5}
          onPointerDown={retainCaret} onClick={() => change({lineSpacing:clamp(Math.round(box.lineSpacing * 10 + 1) / 10, 1, 2.5)})}>+</button>
      </div>
    </div>}
  </div>;
}
