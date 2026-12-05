// Small classic script: no React, engine, thumbnail or network dependency.
(() => {
  const html = document.documentElement, splash = document.getElementById('startup-splash'), root = document.getElementById('root');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let phase = 'loading', animations = [], firstFrame = 0, secondFrame = 0, minimumTimer = 0, visibleAt = null, shellReady = false;
  let stage = 'window-show', failure = null, unhandled = null, windowShown = false;
  let admitImport;
  const firstPaint = new Promise(resolve => { admitImport = resolve; });
  window.clipclipgoBootstrap = Object.freeze({firstPaint, mayMount: () => phase === 'loading'});
  // Read-only, bounded and memory-only. Never retain error messages, URLs or stacks.
  Object.defineProperty(window, 'clipclipgoStartupDiagnostics', {get: () => Object.freeze({phase,stage,windowShown,shellReady,paintObserved:visibleAt !== null,failure,unhandled})});
  function exception(error) {
    const name = ['Error','TypeError','ReferenceError','SyntaxError','RangeError','SecurityError'].includes(error?.name) ? error.name : 'Error';
    const message = typeof error?.message === 'string' ? error.message : '';
    const category = /ResizeObserver loop/.test(message) ? 'resize-observer-loop' : /Maximum update depth/.test(message) ? 'render-cycle' : /before initialization/.test(message) ? 'initialization-order' : /not defined/.test(message) ? 'missing-binding' : /export named|does not provide an export/.test(message) ? 'missing-export' : /dynamically imported module|module script/.test(message) ? 'module-load' : /Cannot read properties/.test(message) ? 'invalid-property-access' : 'details-omitted';
    return Object.freeze({name,category});
  }
  function progress(event) {if (['application-import','application-render'].includes(event.detail)) stage = event.detail;}
  function rejection(event) {unhandled = Object.freeze({stage,...exception(event.reason)});}
  const invoke = (command) => window.__TAURI_INTERNALS__?.invoke(command, {label:'main'});
  const show = () => { try { Promise.resolve(invoke('plugin:window|show')).then(()=>{windowShown=true;paintClock();}).catch(error => fail({detail:{stage:'window-show',error}})); } catch(error) {fail({detail:{stage:'window-show',error}});} };
  const retryButton = document.getElementById('startup-retry');
  retryButton.addEventListener('click', () => {
    if (phase !== 'failed') return;
    phase = html.dataset.startup = 'retrying';
    retryButton.disabled = true;
    retryButton.textContent = 'Retrying…';
    try {
      // A new document isolates the module registry and pending callbacks.
      location.reload();
    } catch (error) {
      phase = html.dataset.startup = 'failed';
      failure = Object.freeze({stage:'retry-reload',...exception(error)});
      retryButton.disabled = false;
      retryButton.textContent = 'Retry';
      retryButton.focus();
    }
  });
  function cleanup() {
    clearTimeout(watchdog); clearTimeout(minimumTimer); document.removeEventListener('visibilitychange', visibility); cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame);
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
    window.removeEventListener('unhandledrejection', rejection);
    window.removeEventListener('clipclipgo:startup-stage', progress);
    if (focused) document.querySelector('main')?.focus({preventScroll:true});
  }
  function paintClock() {
    if (phase !== 'loading' || !windowShown || visibleAt !== null || document.hidden) return;
    cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame);
    firstFrame = requestAnimationFrame(() => { secondFrame = requestAnimationFrame(() => {
      if (phase !== 'loading' || document.hidden) return;
      visibleAt = performance.now();
      admitImport(true);
      tryDismiss();
    }); });
  }
  function tryDismiss() {
    if (phase !== 'loading' || !shellReady || visibleAt === null) return;
    clearTimeout(watchdog);
    const remaining = Math.max(0, 2000 - (performance.now() - visibleAt));
    clearTimeout(minimumTimer);
    if (remaining > 0) { minimumTimer = setTimeout(tryDismiss, remaining); return; }
    phase = html.dataset.startup = 'finishing';
    if (reduced.matches) { finish(); return; }
    const options = {duration:240,easing:'ease-out',fill:'both'};
    animations = [splash.animate([{opacity:1},{opacity:0}], options), root.animate([{opacity:0},{opacity:1}], options)];
    Promise.all(animations.map(animation => animation.finished)).then(finish).catch(() => {});
  }
  function ready() {
    if (phase !== 'loading' || shellReady) return;
    stage = 'shell-ready'; shellReady = true; tryDismiss();
  }
  function visibility() {
    if (phase !== 'loading') return;
    if (document.hidden) { visibleAt = null; clearTimeout(minimumTimer); cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame); }
    else paintClock();
  }
  function fail(event) {
    if (phase !== 'loading' && phase !== 'finishing') return;
    const failedStage = ['window-show','initial-document','application-import','application-render'].includes(event?.detail?.stage) ? event.detail.stage : event === 'readiness-deadline' ? 'readiness-deadline' : stage;
    failure = Object.freeze({stage:failedStage,...exception(event?.detail?.error)});
    phase = html.dataset.startup = 'failed'; cleanup();
    admitImport(false);
    window.dispatchEvent(new Event('clipclipgo:startup-retired'));
    window.removeEventListener('unhandledrejection', rejection);
    window.removeEventListener('clipclipgo:startup-stage', progress);
    document.getElementById('startup-error').hidden = false;
    retryButton.focus();
  }
  function error(event) { if (event instanceof ErrorEvent || event.target instanceof HTMLScriptElement) fail({detail:{stage:stage==='window-show'?'initial-document':stage,error:event.error??{name:'Error',message:event.message}}}); }
  function preference() { if (reduced.matches) finish(); }
  reduced.addEventListener('change', preference);
  window.addEventListener('clipclipgo:shell-ready', ready);
  window.addEventListener('clipclipgo:startup-failed', fail);
  window.addEventListener('error', error, true);
  window.addEventListener('unhandledrejection', rejection);
  window.addEventListener('clipclipgo:startup-stage', progress);
  // Failure deadline is independent of the two-second visible minimum.
  const watchdog = setTimeout(()=>fail('readiness-deadline'), 15000);
  // The document/styles already exist. Show before rAF: hidden WebViews can suspend frames.
  document.addEventListener('visibilitychange', visibility);
  show();
})();
