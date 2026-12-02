// Shared 140 ms disclosure motion for native details and History presentation.
export function collapseMotion(panel:HTMLElement,trigger:HTMLElement,{open=false,before=()=>{},settled=()=>{}}:{open?:boolean;before?:()=>void;settled?:(open:boolean)=>void}={}){
 const body=panel.firstElementChild as HTMLElement,reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let expanded=open,animation:Animation|null=null,disposed=false;
 panel.hidden=!expanded;panel.inert=!expanded;trigger.setAttribute('aria-expanded',String(expanded));
 function settle(){animation?.cancel();animation=null;panel.hidden=!expanded;panel.inert=!expanded;panel.style.height='';panel.style.overflow='';panel.style.opacity='';settled(expanded);}
 function move(){
  const height=panel.getBoundingClientRect().height,opacity=panel.hidden?'0.5':getComputedStyle(panel).opacity;
  animation?.cancel();animation=null;before();panel.hidden=false;panel.inert=!expanded;trigger.setAttribute('aria-expanded',String(expanded));
  if(!expanded&&panel.contains(document.activeElement))trigger.focus();
  if(reduced.matches){settle();return;}
  panel.style.overflow='hidden';panel.style.height=`${height}px`;
  const next=panel.animate([{height:`${height}px`,opacity},{height:`${expanded?body.getBoundingClientRect().height:0}px`,opacity:expanded?1:0}],{duration:140,easing:'ease-in-out',fill:'both'});
  animation=next;next.onfinish=()=>{if(!disposed&&animation===next)settle();};
 }
 const resize=new ResizeObserver(()=>{if(expanded&&animation)move();});resize.observe(body);
 const preference=()=>{if(reduced.matches)settle();};reduced.addEventListener('change',preference);
 return {set(next:boolean){if(next===expanded&&!animation)return;expanded=next;move();},dispose(){disposed=true;animation?.cancel();resize.disconnect();reduced.removeEventListener('change',preference);}};
}
