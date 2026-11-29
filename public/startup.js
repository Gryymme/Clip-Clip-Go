// Small classic script: no React, engine, thumbnail or network dependency.
(() => {
  const html = document.documentElement, splash = document.getElementById('startup-splash'), root = document.getElementById('root');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let phase = 'loading', animations = [], firstFrame = 0, secondFrame = 0;
  const invoke = (command) => window.__TAURI_INTERNALS__?.invoke(command, {label:'main'});
  const show = () => { Promise.resolve(invoke('plugin:window|show')).catch(() => fail()); };
  document.getElementById('startup-retry').addEventListener('click', () => location.reload());
  function cleanup() {
    clearTimeout(watchdog); cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame);
    animations.forEach(animation => animation.cancel()); animations = [];
  }
  function finish() {
    if (phase !== 'finishing') return;
    phase = html.dataset.startup = 'ready';
    const focused = splash.contains(document.activeElement);
    cleanup(); root.inert = false; splash.remove();
    reduced.removeEventListener('change', preference);
    window.removeEventListener('clipclipgo:shell-ready', ready);
    window.removeEventListener('clipclipgo:startup-failed', fail);
    window.removeEventListener('error', error, true);
    if (focused) document.querySelector('main')?.focus({preventScroll:true});
  }
  function ready() {
    if (phase !== 'loading') return;
    phase = 'scheduled'; clearTimeout(watchdog);
    firstFrame = requestAnimationFrame(() => { secondFrame = requestAnimationFrame(() => {
      if (phase !== 'scheduled') return;
      phase = html.dataset.startup = 'finishing';
      if (reduced.matches) { finish(); return; }
      const options = {duration:240,easing:'ease-out',fill:'both'};
      animations = [splash.animate([{opacity:1},{opacity:0}], options), root.animate([{opacity:0},{opacity:1}], options)];
      Promise.all(animations.map(animation => animation.finished)).then(finish).catch(() => {});
    }); });
  }
  function fail() {
    if (phase === 'ready' || phase === 'failed') return;
    phase = html.dataset.startup = 'failed'; cleanup();
    document.getElementById('startup-error').hidden = false;
    document.getElementById('startup-retry').focus();
  }
  function error(event) { if (event instanceof ErrorEvent || event.target instanceof HTMLScriptElement) fail(); }
  function preference() { if (reduced.matches) finish(); }
  reduced.addEventListener('change', preference);
  window.addEventListener('clipclipgo:shell-ready', ready);
  window.addEventListener('clipclipgo:startup-failed', fail);
  window.addEventListener('error', error, true);
  // Failure deadline only; successful startup has no minimum delay and never waits for optional work.
  const watchdog = setTimeout(fail, 15000);
  // The document/styles already exist. Show before rAF: hidden WebViews can suspend frames.
  show();
})();
