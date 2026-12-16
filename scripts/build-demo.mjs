// Builds the shareable demo page into .demo/: the normal build, without the
// service worker, with sample history seeded on first open (scripts/demo-head.html).
// Run with `npm run demo`, then upload .demo/ as the demo page.
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

rmSync('.demo', { recursive: true, force: true });
cpSync('dist', '.demo', { recursive: true });
rmSync('.demo/sw.js', { force: true });
const page = readFileSync('.demo/index.html', 'utf8');
if (!page.includes('<title>Bloom</title>')) throw new Error('No <title>Bloom</title> in the build to replace');
const head = readFileSync('scripts/demo-head.html', 'utf8').trimEnd();
writeFileSync('.demo/index.html', page.replace('<title>Bloom</title>', head));
console.log('Demo built in .demo/');
