import { resolve } from 'node:path';
import { defaultClientConditions, defineConfig } from 'vite';

// Load workspace packages straight from src, so edits show up without a build. Two pages: the
// custom element (index.html) and the React wrapper (react.html).
export default defineConfig({
  resolve: { conditions: ['@devella/source', ...defaultClientConditions] },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        react: resolve(import.meta.dirname, 'react.html'),
      },
    },
  },
});
