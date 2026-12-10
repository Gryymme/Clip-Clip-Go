import {trackNavigationHighlight} from './navigationHighlight';
import {useLayoutEffect,useRef,type ReactNode} from 'react';
import { isFeaturePage, pages, type PageName } from '../navigation';
import Icon from './Icon';
import WindowHeader from './WindowHeader';
import BrandMark from './BrandMark';
export default function AppShell({ activePage, onNavigate, children }: { activePage: PageName; onNavigate: (page: PageName) => void; children: ReactNode }) {
  const navigation=useRef<HTMLElement>(null),highlight=useRef<HTMLDivElement>(null);
  const content=useRef<HTMLDivElement>(null),scrollport=useRef<HTMLElement>(null),previousPage=useRef(activePage);
  useLayoutEffect(()=>{
    if(previousPage.current===activePage)return;
    previousPage.current=activePage;
    // Keep one native scroll node. Replacing it during wheel/elastic scrolling
    // can leave a retired compositor layer behind the new page's heading.
    if(scrollport.current){scrollport.current.scrollTop=0;scrollport.current.scrollLeft=0;}
    if(document.documentElement.dataset.startup&&document.documentElement.dataset.startup!=='ready')return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    if(reduced.matches)return;
    const easing='cubic-bezier(.2,.8,.2,1)';
    const animations=[
      content.current?.animate([{transform:'translateY(10px)'},{transform:'translateY(0)'}],{duration:720,easing}),
      content.current?.animate([{opacity:0},{opacity:1}],{duration:420,easing}),
    ];
    const cancel=()=>animations.forEach(animation=>animation?.cancel());
    const preference=()=>{if(reduced.matches)cancel();};
    reduced.addEventListener('change',preference);
    return()=>{cancel();reduced.removeEventListener('change',preference);};
  },[activePage]);
  useLayoutEffect(()=>{
    const nav=navigation.current,bar=highlight.current;if(!nav||!bar)return;
    return trackNavigationHighlight(nav,bar);
  },[]);
  useLayoutEffect(()=>{window.dispatchEvent(new Event('clipclipgo:shell-ready'));},[]);
  const page = pages.find(page => page.name === activePage);
  const heading = page && 'heading' in page ? page.heading : activePage;
  const description = isFeaturePage(activePage) ? page?.description : undefined;
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <WindowHeader />
    <aside className="sidebar" aria-label="Application sidebar">
      <header className="sidebar-header"><BrandMark/><h2 className="brand-name" aria-label="ClipClipGO"><span>ClipClip</span><span className="brand-accent">GO</span></h2></header>
      <nav ref={navigation} className="sidebar-navigation" aria-label="Main navigation">
        <div ref={highlight} className="navigation-highlight" aria-hidden="true"/><div className="navigation-scroll"><ul className="navigation-list">{pages.filter(page=>page.name !== 'Settings').map(page => <li key={page.name} className={'groupStart' in page ? 'navigation-group-start' : undefined}>
          <button className="navigation-button" type="button" aria-current={activePage === page.name ? 'page' : undefined} onClick={() => onNavigate(page.name)}><Icon name={page.icon} /><span>{page.name}</span></button>
        </li>)}</ul></div>
        <div className="navigation-settings"><button className="navigation-button" type="button" aria-current={activePage === 'Settings' ? 'page' : undefined} onClick={()=>onNavigate('Settings')}><Icon name="settings" /><span>Settings</span></button></div>
      </nav>
      <footer className="sidebar-footer"><p className="brand-attribution">GRYYMME © {new Date().getFullYear()}</p></footer>
    </aside>
    <div className="main-viewport"><main ref={scrollport} id="main-content" tabIndex={-1} aria-label={activePage}>
      <div className="workspace"><header className="page-header"><h1>{heading}</h1>{description&&<p className="field-help">{description}</p>}</header><div ref={content} className="page-content">{children}</div></div>
    </main></div>
  </div>;
}
