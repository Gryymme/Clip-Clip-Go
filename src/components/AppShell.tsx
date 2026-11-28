import {trackNavigationHighlight} from './navigationHighlight';
import {useLayoutEffect,useRef,type ReactNode} from 'react';
import { pages, type PageName } from '../navigation';
import Icon from './Icon';
import WindowHeader from './WindowHeader';
import BrandMark from './BrandMark';
export default function AppShell({ activePage, onNavigate, children }: { activePage: PageName; onNavigate: (page: PageName) => void; children: ReactNode }) {
  const navigation=useRef<HTMLElement>(null),highlight=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const nav=navigation.current,bar=highlight.current;if(!nav||!bar)return;
    return trackNavigationHighlight(nav,bar);
  },[]);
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
    <main key={activePage} id="main-content" tabIndex={-1} aria-label={activePage}>
      <div className="workspace"><header className="page-header"><h1>{activePage}</h1></header>{children}</div>
    </main>
  </div>;
}
