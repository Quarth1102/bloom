import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/bloom/
// (or any other path) without hard-coding the repo name.
// The build stamp shown in Settings, so you can tell which version is running.
const build = (process.env.GITHUB_SHA || 'dev').slice(0, 7);
const builtAt = new Date().toISOString().slice(0, 16).replace('T', ' ');

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(build), __BUILT_AT__: JSON.stringify(builtAt) },
  build: { chunkSizeWarningLimit: 800 },
});
