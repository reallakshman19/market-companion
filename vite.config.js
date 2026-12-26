import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** The open page compares this mark with the one on the server to see whether a newer version is out. */
const buildMark = () => ({
  name: 'build-mark', apply: 'build',
  transformIndexHtml: { order: 'post', handler: (_html, { chunk }) => (chunk ? [{ tag: 'meta', attrs: { name: 'mc-build', content: chunk.fileName } }] : []) },
});

/** Two pages from one set of files: `vite build` makes Market_Web, `vite build --mode desk` makes the page of Market_Desk. */
export default defineConfig(({ mode }) => {
  const part = mode === 'desk' ? 'desk' : 'web', page = path.join(import.meta.dirname, part === 'desk' ? 'desk/page' : 'web');
  return {
    root: page, base: './', plugins: [react(), buildMark()], worker: { format: 'es' },
    build: { outDir: path.join(import.meta.dirname, part, 'dist'), emptyOutDir: true },
  };
});
