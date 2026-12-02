import {useId,useLayoutEffect,useRef,type ComponentProps} from 'react';
import {collapseMotion} from './collapseMotion';

// Match the companion's disclosure timing without importing extension resources.
export default function Disclosure({children,...props}:ComponentProps<'details'>){
 const ref=useRef<HTMLDetailsElement>(null);
 const panelId=useId();
 useLayoutEffect(()=>{
  const details=ref.current!,summary=details.querySelector('summary')!,panel=details.querySelector<HTMLElement>(':scope > .disclosure-panel')!;
  let expanded=details.open;
  const motion=collapseMotion(panel,summary,{open:expanded,before:()=>{details.open=true;},settled:open=>{details.open=open;}});
  const click=(event:MouseEvent)=>{if((event.target as Element).closest('a,button,input,select,textarea'))return;event.preventDefault();expanded=!expanded;motion.set(expanded);};
  summary.setAttribute('aria-controls',panelId);summary.addEventListener('click',click);
  return()=>{motion.dispose();summary.removeEventListener('click',click);};
 },[panelId]);
 // Keep native details/summary semantics and native keyboard activation.
 const nodes=Array.isArray(children)?children:[children];
 return <details {...props} ref={ref}>{nodes[0]}<div id={panelId} className="disclosure-panel" hidden={!props.open}><div className="disclosure-body">{nodes.slice(1)}</div></div></details>;
}
