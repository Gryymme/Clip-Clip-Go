import {useId,useLayoutEffect,useRef,type ComponentProps} from 'react';

// Match the companion's disclosure timing without importing extension resources.
export default function Disclosure({children,...props}:ComponentProps<'details'>){
 const ref=useRef<HTMLDetailsElement>(null);
 const panelId=useId();
 useLayoutEffect(()=>{
  const details=ref.current!,summary=details.querySelector('summary')!,panel=details.querySelector<HTMLElement>(':scope > .disclosure-panel')!,body=panel.firstElementChild as HTMLElement;
  let expanded=details.open,animation:Animation|null=null,disposed=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  panel.inert=!expanded;panel.hidden=!expanded;
  function settle(){animation?.cancel();animation=null;details.open=expanded;panel.hidden=!expanded;panel.style.height='';panel.style.overflow='';panel.style.opacity='';}
  function move(){
   const height=panel.getBoundingClientRect().height,opacity=panel.hidden?'0.5':getComputedStyle(panel).opacity;
   animation?.cancel();animation=null;
   details.open=true;panel.hidden=false;panel.inert=!expanded;
   summary.setAttribute('aria-expanded',String(expanded));
   if(!expanded&&panel.contains(document.activeElement))summary.focus();
   if(reduced.matches){settle();return;}
   panel.style.overflow='hidden';panel.style.height=`${height}px`;
   const next=panel.animate([{height:`${height}px`,opacity},{height:`${expanded?body.getBoundingClientRect().height:0}px`,opacity:expanded?1:0}],{duration:140,easing:'ease-in-out',fill:'both'});
   animation=next;next.onfinish=()=>{if(!disposed&&animation===next)settle();};
  }
  const click=(event:MouseEvent)=>{if((event.target as Element).closest('a,button,input,select,textarea'))return;event.preventDefault();expanded=!expanded;move();};
  const resize=new ResizeObserver(()=>{if(expanded&&animation)move();});resize.observe(body);
  const preference=()=>{if(reduced.matches)settle();};
  summary.setAttribute('aria-controls',panelId);summary.setAttribute('aria-expanded',String(expanded));summary.addEventListener('click',click);reduced.addEventListener('change',preference);
  return()=>{disposed=true;animation?.cancel();resize.disconnect();summary.removeEventListener('click',click);reduced.removeEventListener('change',preference);};
 },[panelId]);
 // Keep native details/summary semantics and native keyboard activation.
 const nodes=Array.isArray(children)?children:[children];
 return <details {...props} ref={ref}>{nodes[0]}<div id={panelId} className="disclosure-panel" hidden={!props.open}><div className="disclosure-body">{nodes.slice(1)}</div></div></details>;
}
