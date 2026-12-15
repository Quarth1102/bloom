import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/bloom/
// (or any other path) without hard-coding the repo name.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 800 },
});
