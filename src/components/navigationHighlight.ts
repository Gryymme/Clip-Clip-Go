// easeInOutCubic approximation from easings.net; WAAPI accepts cubic-bezier timing.
export function trackNavigationHighlight(nav:HTMLElement,bar:HTMLElement){
    let placed=false,keyboard=false;
    const measure=()=>{
      const item=nav.querySelector<HTMLElement>('[aria-current="page"]');if(!item)return;
      const outer=nav.getBoundingClientRect(),rect=item.getBoundingClientRect();
      const previous=bar.getBoundingClientRect();bar.getAnimations().forEach(a=>a.cancel());
      const top=rect.top-outer.top+nav.scrollTop,left=rect.left-outer.left;
      const scroll=item.closest?.('.navigation-scroll')?.getBoundingClientRect();
      const clipTop=scroll?Math.max(0,scroll.top-rect.top):0,clipBottom=scroll?Math.max(0,rect.bottom-scroll.bottom):0;
      Object.assign(bar.style,{top:`${top}px`,left:`${left}px`,width:`${rect.width}px`,height:`${rect.height}px`,visibility:'visible',clipPath:`inset(${clipTop}px 0 ${clipBottom}px 0)`});
      if(placed&&!keyboard&&!matchMedia('(prefers-reduced-motion: reduce)').matches)bar.animate([{transform:`translate(${previous.left-rect.left}px,${previous.top-rect.top}px) scale(${previous.width/rect.width},${previous.height/rect.height})`},{transform:'none'}],{duration:180,easing:'cubic-bezier(.65,0,.35,1)'});
      placed=true;
    };
    measure();const resize=new ResizeObserver(()=>{placed=false;measure();});resize.observe(nav);nav.querySelectorAll('button').forEach(el=>resize.observe(el));
    const changes=new MutationObserver(measure);changes.observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
    const scroll=()=>{placed=false;measure();},key=()=>{keyboard=true;},pointer=()=>{keyboard=false;};
    nav.addEventListener('scroll',scroll,true);nav.addEventListener('keydown',key);nav.addEventListener('pointerdown',pointer);
    return()=>{resize.disconnect();changes.disconnect();nav.removeEventListener('scroll',scroll,true);nav.removeEventListener('keydown',key);nav.removeEventListener('pointerdown',pointer);bar.getAnimations().forEach(a=>a.cancel());};
}
