import './theme-runtime';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

declare global {
  interface Window {
    __CLIPCLIPGO_CONVERTER_LAUNCH__?: boolean;
  }
}

export function mountMain() {
  window.dispatchEvent(new CustomEvent('clipclipgo:startup-stage',{detail:'application-render'}));
  const root = createRoot(document.getElementById('root')!);
  // A queued React commit can outlive the startup deadline.
  window.addEventListener('clipclipgo:startup-retired', () => queueMicrotask(() => root.unmount()), {once:true});
  root.render(
    <StrictMode>
      <App openConverter={window.__CLIPCLIPGO_CONVERTER_LAUNCH__ === true} />
    </StrictMode>,
  );
}
