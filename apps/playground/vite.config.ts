import { defaultClientConditions, defineConfig } from 'vite';

// Load workspace packages straight from src, so edits show up without a build.
export default defineConfig({
  resolve: { conditions: ['@devella/source', ...defaultClientConditions] },
});
