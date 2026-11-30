import { defineConfig } from 'vitest/config';
import { superdoughPool } from './tools/superdough-pool.ts';

export default defineConfig({
  base: './',
  // Strudel renders each song on its own audio context; see tools/superdough-pool.ts.
  plugins: [superdoughPool],
  optimizeDeps: { rolldownOptions: { plugins: [superdoughPool] } },
  build: {
    // three.js core alone minifies to about 557 kB; it is one library that the first frame needs
    // whole, so it cannot be split further. The app chunk sits well below 500 kB.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // three.js and its examples (post passes, loaders) change far less often than the app,
        // so they get their own long-cached vendor chunk.
        codeSplitting: {
          groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // @kabelsalat/web (pulled in by @strudel/core) only has ESM under "module"; let Vite load it.
    server: { deps: { inline: [/@strudel\//, /@kabelsalat\//] } },
  },
});
