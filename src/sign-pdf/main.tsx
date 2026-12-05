
import {createRoot} from 'react-dom/client';
import {preference, themeKey} from '../theme';
import SignPdfEditor from './SignPdfEditor';
import '../styles.css';
import './editor.css';
import './signature.css';

const media = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  let saved: string | null = null;
  try { saved = localStorage.getItem(themeKey); } catch { /* Follow the system theme if storage is unavailable. */ }
  const choice = preference(saved);
  const dark = choice === 'system' ? media.matches : choice.endsWith('dark');
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}
applyTheme();
media.addEventListener('change', applyTheme);
window.addEventListener('storage', applyTheme);
createRoot(document.getElementById('root')!).render(<SignPdfEditor />);
