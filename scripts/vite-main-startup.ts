
import type {Plugin} from 'vite';

export function prepareMainDocument(): Plugin {
  let prepare: (() => Promise<void>) | undefined;
  return {
    name: 'clipclipgo-main-startup',
    apply: 'serve',
    configureServer(server) {
      let preparation: Promise<void> | undefined;
      prepare = () => preparation ??= (async () => {
        const logger = server.config.logger;
        logger.info('Preparing ClipClipGO main-window modules…', {timestamp:true});
        // startup.ts loads main dynamically, outside Vite's static HTML entry crawl.
        await Promise.all([
          server.transformRequest('/src/startup.ts'),
          server.transformRequest('/src/main.tsx'),
          server.transformRequest('/src/styles.css'),
        ]);
        await server.waitForRequestsIdle();
        logger.info('ClipClipGO main-window modules ready.', {timestamp:true});
      })().catch(() => {
        preparation = undefined;
        // Serve the document so the splash can report the real module-load error.
        server.config.logger.warn('ClipClipGO module preparation failed. Check the Vite error output.', {timestamp:true});
      });
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(_html, context) {
        if (context.path === '/' || context.path === '/index.html') await prepare?.();
      },
    },
  };
}
