
declare global {
  interface Window {
    clipclipgoBootstrap?: {firstPaint: Promise<boolean>; mayMount: () => boolean};
  }
}

const bootstrap = window.clipclipgoBootstrap;
if (bootstrap && await bootstrap.firstPaint && bootstrap.mayMount()) {
  let stage = 'application-import';
  window.dispatchEvent(new CustomEvent('clipclipgo:startup-stage',{detail:stage}));
  try {
    const {mountMain} = await import('./main');
    if (bootstrap.mayMount()) {
      stage = 'application-render';
      mountMain();
    }
  } catch (error) {
    if (bootstrap.mayMount()) {
      window.dispatchEvent(new CustomEvent('clipclipgo:startup-failed',{detail:{stage,error}}));
    }
  }
}
export {};
