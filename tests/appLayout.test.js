/**
 * Where the planner lives (src/appLayout.js): one module holds the addresses its page uses, relative to the page.
 *
 *   - one layout: the planner at /, the privacy policy and the market data at the site's root; the old question pages'
 *     address (/v7/) kept only as data (it forwards to / now, vite.layout.js);
 *   - every address resolves from the planner's page to the policy and the data;
 *   - every link that names one of them reads the module (no copy of a path is left);
 *   - the browser tests' address is the layout's.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as layoutModule from '../src/appLayout.js';
import { COMMON } from '../src/v7/copy/common.js';
import { questionHref } from '../src/services/PlanSeed.js';
import { loadMarket, forgetMarket, marketFolderOf } from '../src/reading/market.js';
import { CLASSIC_PATH } from '../e2e/helpers/paths.js';

const { LAYOUT } = layoutModule;
const ROOT = process.cwd();
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const SITE = 'https://example.test';
/** An address as the browser resolves it from a page: its path from the site's root. */
const from = (page, rel) => { const u = new URL(rel, SITE + page); return u.pathname + u.search; };

describe('the one layout', () => {
  it('the planner at /; the old question pages\' addresses kept as they were, as data', () => {
    expect(Object.keys(layoutModule)).toEqual(['LAYOUT']);
    expect(LAYOUT).toEqual({
      v7: { at: '/v7/', classic: '../', privacy: '../privacy.html', data: '../data/' },
      classic: { at: '/', v7: 'v7/', privacy: 'privacy.html', data: './data/' }
    });
    for (const L of [LAYOUT, LAYOUT.v7, LAYOUT.classic]) expect(Object.isFrozen(L)).toBe(true);
  });
  it('every address resolves from the planner\'s page to the policy, the data and the old address', () => {
    expect(from(LAYOUT.classic.at, LAYOUT.classic.privacy)).toBe('/privacy.html');
    expect(from(LAYOUT.classic.at, LAYOUT.classic.data)).toBe('/data/');
    expect(from(LAYOUT.classic.at, LAYOUT.classic.v7)).toBe('/v7/');
    expect(from(LAYOUT.v7.at, LAYOUT.v7.classic)).toBe('/');
    expect(from(LAYOUT.v7.at, LAYOUT.v7.privacy)).toBe('/privacy.html');
  });
  it('is data: it imports nothing and is chosen by no build flag', () => {
    const src = read('src/appLayout.js');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/__PT_LAYOUT__|process\.env/);
    expect(read('vite.config.js')).not.toMatch(/__PT_LAYOUT__|LAYOUT/);
  });
});

describe('every link reads the module', () => {
  it('the words kept from the question pages read their old addresses from it', () => {
    expect(COMMON.links).toEqual({ classic: LAYOUT.v7.classic, privacy: LAYOUT.v7.privacy });
  });
  it('the planner: no way to the old question pages, the privacy links, the market data', () => {
    expect(questionHref('a')).toBe(LAYOUT.classic.v7 + '#/a/answer');   // still a pure reader; the planner links it nowhere
    expect(read('src/ui/components/NewPlanFromSeed.js')).not.toContain('questionHref');
    expect(read('src/ui/components/OpenPlace.js')).not.toMatch(/LAYOUT|PREVIEW_PATH/);
    expect(read('src/ui/components/LandingPage.js')).not.toContain('landingPreviewLink');
    for (const f of ['src/ui/components/LandingPage.js', 'src/ui/components/AuthScreen.js']) expect(read(f), f).toContain('<a href="${LAYOUT.classic.privacy}" target="_blank" rel="noopener">Privacy Policy</a>');
    expect(read('index.html')).toContain('loadMarket({ folder: marketFolderOf(document.baseURI, LAYOUT.classic.data) })');
  });
  it('the market data: the one data folder, from the planner\'s page; nothing is fetched by the loader itself', async () => {
    expect(marketFolderOf(SITE + LAYOUT.classic.at, LAYOUT.classic.data)).toBe(SITE + '/data/');
    const asked = [];
    const fetchStub = async (url) => { asked.push(url); return { ok: false }; };
    forgetMarket();
    await loadMarket({ folder: SITE + '/data/', fetchImpl: fetchStub });
    expect(asked).toEqual([]);   // 7.15.0: nothing is fetched (no gilt prices, no share index)
    forgetMarket();
  });
  it('no copy of a path is left in the files that name one', () => {
    const files = ['src/v7/copy/common.js', 'src/ui/components/OpenPlace.js', 'src/ui/components/LandingPage.js', 'src/ui/components/AuthScreen.js', 'src/services/PlanSeed.js', 'src/services/LinkerUniverse.js', 'src/services/EquityIndex.js', 'src/workers/engineClient.js'];
    // the code without comments and imports (one line or several): a string that is one of the addresses, written out again, would be a copy
    const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1').replace(/^[ \t]*import\b[^;]*?\sfrom\s*['"][^'"\n]+['"];?|^[ \t]*import\s*['"][^'"\n]+['"];?/gm, '');
    const addresses = [...new Set([...Object.values(LAYOUT.v7), ...Object.values(LAYOUT.classic)])].filter((a) => a.length > 1);
    for (const f of files) for (const a of addresses) expect(code(read(f)), `${f} writes ${a}`).not.toMatch(new RegExp(`['"\`]${a.replace(/[.?*+^$()[\]{}|\\/]/g, '\\$&')}`));
  });
  it('the engine worker reads the folder its page hands it, never one resolved from its own script', () => {
    expect(read('src/workers/engineClient.js')).toContain('marketFolderOf(document.baseURI, LAYOUT.classic.data)');
    expect(read('src/workers/engineWorker.js')).toContain('loadMarket({ folder: payload && payload.market })');
  });
  it('no build copies the market files beside the page: the one data folder is the site\'s /data/ (vite.layout.js)', () => {
    expect(read('vite.layout.js')).not.toMatch(/classicDataCopy|pt:classic-data/);
    expect(read('vite.config.js')).not.toMatch(/classicDataCopy/);
  });
});

describe('the browser tests\' address', () => {
  it('is the layout\'s: the planner at /', () => {
    expect(CLASSIC_PATH).toBe(LAYOUT.classic.at);
    expect(CLASSIC_PATH).toBe('/');
  });
});
