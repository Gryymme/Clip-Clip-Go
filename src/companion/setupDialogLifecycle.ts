// One owner for the dialog and its top-layer backdrop. Native close() restores
// the opener's focus; React unmounts only after both exit animations finish.
export function setupDialogLifecycle(node: HTMLDialogElement, onClosed: () => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const style = getComputedStyle(node);
  // Production CSS can normalize 140ms to .14s. WAAPI always expects ms;
  // parseFloat alone turns the entire exit into a fraction of one frame.
  const cssTime = style.getPropertyValue('--motion-dialog').trim();
  const duration = (parseFloat(cssTime) * (cssTime.endsWith('ms') ? 1 : 1000)) || 140;
  const easing = style.getPropertyValue('--motion-ease').trim() || 'ease-out';
  let phase: 'open' | 'closing' | 'closed' = 'open';
  let disposed = false;
  let animations: Animation[] = [];

  function cancelAnimations() { animations.forEach(animation => animation.cancel()); animations = []; }
  function animate(surface: Keyframe[], backdrop: Keyframe[], exiting = false) {
    const options: KeyframeAnimationOptions = {duration, easing, fill: exiting ? 'forwards' : 'none'};
    animations = [node.animate(surface, options), node.animate(backdrop, {...options, pseudoElement: '::backdrop'})];
    // Opening may be interrupted; cancellation is expected and never closes it.
    animations.forEach(animation => { void animation.finished.catch(()=>{}); });
  }
  function finishClose() {
    if (disposed || phase !== 'closing') return;
    phase = 'closed';
    if (node.open) node.close();
    cancelAnimations();
    onClosed();
  }
  function close() {
    if (disposed || phase !== 'open') return;
    phase = 'closing';
    node.dataset.closing = 'true';
    if (reduced.matches) { finishClose(); return; }
    // Snapshot the current entrance frame before cancelling it. Early/repeated
    // Close/Escape cannot jump back to a fully open frame or restart the exit.
    const surface = getComputedStyle(node), backdrop = getComputedStyle(node, '::backdrop');
    const from = {opacity: surface.opacity, transform: surface.transform};
    const backdropOpacity = backdrop.opacity;
    cancelAnimations();
    animate([from, {opacity: 0, transform: 'scale(.985)'}], [{opacity: backdropOpacity}, {opacity: 0}], true);
    void Promise.all(animations.map(animation => animation.finished)).then(finishClose).catch(()=>{});
  }
  function motionChanged() {
    if (!reduced.matches) return;
    if (phase === 'closing') finishClose();
    else cancelAnimations();
  }

  node.showModal();
  if (!reduced.matches) animate([{opacity: 0, transform: 'scale(.985)'}, {opacity: 1, transform: 'none'}], [{opacity: 0}, {opacity: 1}]);
  reduced.addEventListener('change', motionChanged);
  return {
    close,
    dispose() {
      disposed = true;
      reduced.removeEventListener('change', motionChanged);
      cancelAnimations();
      if (node.open) node.close();
    },
  };
}
