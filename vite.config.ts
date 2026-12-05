import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {prepareMainDocument} from './scripts/vite-main-startup.ts';

export default defineConfig({
  plugins: [react(), prepareMainDocument()],
  clearScreen: false,
  build: { rolldownOptions: { input: { main: 'index.html', signPdf: 'sign-pdf.html' } } },
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/.cargo-cache/**'] },
  },
});
