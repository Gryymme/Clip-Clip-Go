
// A late module evaluation may follow a failed splash. Native services belong
// to the document whose shell committed, and each reload gets its own document.
export function afterMainCommit(start: () => void) {
  const phase = () => globalThis.document?.documentElement?.dataset?.startup;
  if (phase() === 'failed' || phase() === 'retrying') return;
  if (phase() !== 'loading') {
    start();
    return;
  }
  window.addEventListener('clipclipgo:shell-ready', () => {
    if (phase() !== 'failed' && phase() !== 'retrying') start();
  }, {once:true});
}
