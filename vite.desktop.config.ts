import { defineConfig } from 'vite';

/**
 * Bundles the Node-side market data services (src/node/market-data) into one
 * CommonJS file for the Electron main process. Never part of the renderer bundle.
 */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'src/node/market-data/index.ts',
    outDir: 'desktop/generated',
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'market-data.cjs' } },
  },
});
