// @vitest-environment node
/**
 * The site's one build (vite.config.js, vite.layout.js): the planner's page, index.html, at the site's root with the public
 * folder, and the forwards from the two old addresses (/classic/ and /v7/). There is no second build: the question pages
 * (the "simple view", built to /v7/ until 7.32.0) were retired, and nothing builds or publishes them.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';
import config from '../../vite.config.js';

const NAMES = {
  entryFileNames: 'assets/[name]-[hash].js',
  chunkFileNames: 'assets/[name]-[hash].js',
  assetFileNames: 'assets/[name]-[hash].[ext]'
};
const ROOT = process.cwd();
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');

/** The configuration as Vite makes it, with SITE_OUT and VITE_EMULATORS set as given (undefined: unset) and put back after. */
function made({ command = 'build', mode = 'production', site, emulators } = {}) {
  const before = { SITE_OUT: process.env.SITE_OUT, VITE_EMULATORS: process.env.VITE_EMULATORS };
  const set = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  set('SITE_OUT', site); set('VITE_EMULATORS', emulators);
  try { return config({ command, mode }); } finally { set('SITE_OUT', before.SITE_OUT); set('VITE_EMULATORS', before.VITE_EMULATORS); }
}
const fromRoot = (p) => relative(ROOT, p).split(sep).join('/');
const pluginNames = (c) => c.plugins.flat().map((p) => p.name);

describe('the build', () => {
  const live = made();

  it('has exactly one page, index.html', () => {
    expect(live.build.rollupOptions.input).toEqual({ main: './index.html' });
  });
  it('writes the same names to docs/ (the site\'s root) with the public folder, and the two old addresses\' forwards', () => {
    expect(fromRoot(live.build.outDir)).toBe('docs');
    expect(live.build.emptyOutDir).toBe(false);
    expect(live.build.copyPublicDir).toBe(true);
    expect(live.build.rollupOptions.output).toEqual(NAMES);
    expect(live.root).toBe('.');
    expect(live.base).toBe('./');
    expect(live.publicDir).toBe('public');
    expect(pluginNames(live)).toEqual(['pt:empty-own-folder', 'pt:old-address-forwards']);   // no copy of data/ beside the page: the worker reads the site's one data folder
    expect(live.define).toEqual({ __PT_EMULATORS__: 'false' });
  });
  it('the dev server is the same configuration: the page at /', () => {
    expect(made({ command: 'serve' }).define).toEqual({ __PT_EMULATORS__: 'false' });
  });
  it('SITE_OUT moves the site for the browser tests', () => {
    expect(fromRoot(made({ site: 'dist/prod' }).build.outDir)).toBe('dist/prod');
  });
  it('never ships console output', () => {
    expect(live.esbuild.drop).toEqual(['console', 'debugger']);
  });
  it('the signed-in tests\' build (VITE_EMULATORS=1) is the only one with the emulators, and never into docs/ (vite.layout.js emulatorsWanted)', () => {
    expect(made({ emulators: '1', site: 'dist/emu' }).define.__PT_EMULATORS__).toBe('true');
    expect(made({ emulators: '0', site: 'dist/emu' }).define.__PT_EMULATORS__).toBe('false');
    expect(() => made({ emulators: '1' })).toThrow(/never docs\//);
  });
  it('index.html does not mention the question pages', () => {
    expect(read('index.html')).not.toMatch(/src\/v7\/(?!copy\/|components\/(facts|countPlain)\.js|state\/saverBlock\.js)|\/v7\/|pt_shell/);
  });
  it('the old addresses are served with X-Robots-Tag: noindex, and the rest of the headers are as they were', () => {
    const headers = read('public/_headers');
    expect(headers).toMatch(/^\/classic\/\*\n {2}X-Robots-Tag: noindex$/m);
    expect(headers).toMatch(/^\/v7\/\*\n {2}X-Robots-Tag: noindex$/m);
    expect(headers).toMatch(/^\/\*\n {2}Content-Security-Policy: default-src 'self'; script-src 'self' /m);
  });
  it('one build for the site and one for the browser tests, each naming the site by SITE_OUT; nothing builds the question pages', () => {
    const pkg = JSON.parse(read('package.json'));
    // no stamp step since the kill switch (public/sw.js): it is published as it is and never changes
    expect(pkg.scripts.build).toBe('vite build');
    expect(pkg.scripts['e2e:build']).toBe('SITE_OUT=dist/prod vite build');
    for (const [name, script] of Object.entries(pkg.scripts)) expect(script, name).not.toMatch(/vite\.v7\.config|--config/);
    expect(existsSync(resolve(ROOT, 'vite.v7.config.js'))).toBe(false);
    expect(existsSync(resolve(ROOT, 'v7'))).toBe(false);
    expect(existsSync(resolve(ROOT, 'src/v7/main.jsx'))).toBe(false);
  });
});
