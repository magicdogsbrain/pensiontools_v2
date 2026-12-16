// The planner's build (index.html), the one page of the site: written to <site>/ with the public folder, and the forwards
// from the two old addresses, /classic/ and /v7/ (vite.layout.js). SITE_OUT moves <site> from docs/ (dist/prod for the
// browser tests, dist/emu for the signed-in tests).
import { defineConfig } from 'vite';
import { siteFolder, emptyOwnFolder, oldAddressForwards, emulatorsWanted } from './vite.layout.js';

export default defineConfig(() => {
  const outDir = siteFolder();
  return {
    root: '.',
    base: './',
    publicDir: 'public',
    // __PT_EMULATORS__: true only in the signed-in browser tests' build (VITE_EMULATORS=1): the local Firebase emulators of a
    // demo- project in place of the live project (src/firebase/projectConfig.js); false in every published build.
    define: { __PT_EMULATORS__: JSON.stringify(emulatorsWanted()) },
    plugins: [emptyOwnFolder(outDir), oldAddressForwards(outDir)],
    // Never ship console output: several logs carried the user's financial data (security audit H1).
    esbuild: { drop: ['console', 'debugger'] },
    build: {
      outDir,
      emptyOutDir: false,                  // emptyOwnFolder empties it, refusing a folder that is not a built site's
      copyPublicDir: true,
      rollupOptions: {
        input: {
          main: './index.html'
        },
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]'
        }
      }
    },
    server: {
      port: 3000,
      open: true
    },
    preview: {
      port: 4173
    },
    test: {
      globals: true,
      environment: 'jsdom',
      include: ['tests/**/*.test.js'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html'],
        include: ['src/**/*.js'],
        exclude: ['src/**/*.test.js']
      }
    }
  };
});
