import {useState, type MouseEvent} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';

export default function WindowHeader() {
  const [error, setError] = useState('');
  async function action(kind: 'minimize' | 'close' | 'startDragging') {
    if (!isTauri()) return;
    try {
      setError('');
      // close() emits CloseRequested, preserving session confirmation and cleanup.
      await getCurrentWindow()[kind]();
    } catch { setError('Window action unavailable. Try again or use Alt+F4 to close.'); }
  }
  function drag(event: MouseEvent) {
    if (event.button !== 0 || event.detail !== 1) return;
    event.preventDefault();
    void action('startDragging');
  }
  return <header className="window-header" aria-label="Window controls">
    <div className="window-drag-region" aria-hidden="true" onMouseDown={drag} onDoubleClick={e=>e.preventDefault()} />
    {error && <p className="window-error" role="alert">{error}</p>}
    <div className="window-controls">
      <button type="button" className="window-button window-minimize" aria-label="Minimize window" title="Minimize" onClick={()=>void action('minimize')}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10" /></svg></button>
      <button type="button" className="window-button window-close" aria-label="Close window" title="Close" onClick={()=>void action('close')}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg></button>
    </div>
  </header>;
}
