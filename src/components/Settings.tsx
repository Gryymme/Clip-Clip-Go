import HistorySetting from '../history/HistorySetting';
import {useEffect,useState} from 'react';
import {theme} from '../theme-runtime';
import type {ThemePreference} from '../theme';
import CompanionPanel from '../companion/CompanionPanel';
import type {CompanionController} from '../companion/useCompanion';
export default function Settings({companion}:{companion?:CompanionController}) {
 const [value,setValue]=useState(theme.get),[error,setError]=useState(false);
 const [backdrop,setBackdrop]=useState(()=>document.documentElement.dataset.backdrop);
 useEffect(()=>{const update=()=>setBackdrop(document.documentElement.dataset.backdrop);window.addEventListener('appearance-applied',update);return()=>window.removeEventListener('appearance-applied',update);},[]);
 return <div className="settings-categories"><section aria-labelledby="appearance-heading"><h2 id="appearance-heading">Appearance</h2><label className="field-label" htmlFor="theme">Theme</label><select id="theme" value={value} aria-describedby="theme-help" onChange={e=>{const next=e.target.value as ThemePreference;setValue(next);setError(!theme.set(next));}}><option value="system">System Default</option><option value="glass-light">Light</option><option value="glass-dark">Dark</option><option value="light">Light (Opaque)</option><option value="dark">Dark (Opaque)</option></select><p className="field-help" id="theme-help">Light and Dark use the Windows backdrop when available. Opaque uses solid colors. System Default follows Windows with the matching backdrop.</p>{(value==='system'||value.startsWith('glass-')) && <p className="field-help" role="status">{backdrop === 'acrylic' ? 'Windows backdrop enabled. Windows may reduce transparency to save power or improve readability.' : 'Using solid colors. The backdrop requires Windows 11 22H2+ and enabled transparency.'}</p>}{error && <p role="alert" className="selection-error">Theme applied for this session, but the preference could not be saved.</p>}</section><HistorySetting/>{companion&&<CompanionPanel controller={companion}/>}</div>;
}
