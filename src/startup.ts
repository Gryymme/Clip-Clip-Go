// Give the initial document its own paint before evaluating application services.
await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
void import('./main').catch(()=>window.dispatchEvent(new Event('clipclipgo:startup-failed')));
export {};
