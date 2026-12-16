// Builds a single self-contained HTML file (preview/index.html) from dist/ for hosting as a web preview.
// Usage: npx vite build && node scripts/build-preview.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
let html = readFileSync(resolve(dist, 'index.html'), 'utf8');
const assets = readdirSync(resolve(dist, 'assets'));
const js = assets.find((f) => f.endsWith('.js'));
const css = assets.find((f) => f.endsWith('.css'));
const jsCode = readFileSync(resolve(dist, 'assets', js), 'utf8').replace(/<\/script/gi, '<\\/script');
const cssCode = readFileSync(resolve(dist, 'assets', css), 'utf8');
const logo = 'data:image/svg+xml,' + encodeURIComponent(readFileSync(resolve(root, 'public/assets/null-logo.svg'), 'utf8'));
html = html
  .replace(/<script type="module" crossorigin src="[^"]+"><\/script>/, '')
  .replace(/<link rel="stylesheet" crossorigin href="[^"]+">/, () => `<style>${cssCode}</style>`)
  .replace(/<link rel="icon" href="[^"]+"\s*\/?>/, `<link rel="icon" href="${logo}" />`)
  .replace('</body>', () => `<script type="module">${jsCode}</script>\n</body>`);
mkdirSync(resolve(root, 'preview'), { recursive: true });
writeFileSync(resolve(root, 'preview', 'index.html'), html);
console.log(`preview/index.html ${(html.length / 1024).toFixed(0)} KB`);
