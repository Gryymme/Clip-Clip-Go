import './theme-runtime';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

window.dispatchEvent(new CustomEvent('clipclipgo:startup-stage',{detail:'application-render'}));
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
