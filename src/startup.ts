// Give the initial document its own paint before evaluating application services.
await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
window.dispatchEvent(new CustomEvent('clipclipgo:startup-stage',{detail:'application-import'}));
void import('./main').catch(error=>window.dispatchEvent(new CustomEvent('clipclipgo:startup-failed',{detail:{stage:'application-import',error}})));
export {};
