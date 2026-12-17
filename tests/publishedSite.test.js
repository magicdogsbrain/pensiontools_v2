// @vitest-environment node
/**
 * The published site (vite.layout.js): one page, the planner at the site's root.
 *
 *   - where the build writes, and the folder it empties first (never the repository, never another project's);
 *   - the planner's head as written: PensionTools, the site's one manifest;
 *   - the two old addresses, /classic/ (the planner's from 7.0 to 7.12) and /v7/ (the question pages, retired after
 *     7.32.0): pages with no script of their own that forward to the planner at /, and Cloudflare's redirect lines;
 *   - docs/, the folder that is deployed, is one whole build: the planner at the root, the two forwards, and the files a
 *     person or a browser asks for by name — the privacy policy, the market data, the kill-switch sw.js, the manifest —
 *     are files there, served as files by the test server that answers as Cloudflare Pages does, never the single-page
 *     fallback. (docs/ is rebuilt with each release: until then it is the release before's build, and this block says so.)
 */
import { describe, it, expect, afterAll } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { siteFolder, emptyOwnFolder, refuseToEmpty, CLASSIC_FORWARD_PAGE, CLASSIC_FORWARD_SCRIPT, V7_FORWARD_PAGE, V7_FORWARD_SCRIPT, OLD_REDIRECTS } from '../vite.layout.js';
import { CLASSIC_NAME, CLASSIC_NAME_MID } from '../src/ui/classicName.js';
import { LAYOUT } from '../src/appLayout.js';
import { parseHeaders, headersFor, startServer } from '../e2e/helpers/serve.mjs';

const ROOT = process.cwd();
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const DOCS = join(ROOT, 'docs');
const scratch = [];
afterAll(() => { for (const d of scratch) rmSync(d, { recursive: true, force: true }); });
const tempDir = () => { const d = mkdtempSync(join(tmpdir(), 'pt-site-')); scratch.push(d); return d; };

/** A forward script run against an address: where it sends the page. */
const forwardOf = (script) => (href) => {
  const u = new URL(href);
  let went = null;
  new Function('location', script)({ search: u.search, hash: u.hash, replace: (to) => { went = new URL(to, href).href; } });
  return went;
};

describe('where the build writes', () => {
  it('the site\'s folder is SITE_OUT, or docs/', () => {
    expect(siteFolder({})).toBe(join(ROOT, 'docs'));
    expect(siteFolder({ SITE_OUT: 'dist/prod' })).toBe(join(ROOT, 'dist', 'prod'));
  });
  it('the planner is at the site\'s root (src/appLayout.js)', () => {
    expect(LAYOUT.classic.at).toBe('/');
  });
  it('emptying the site\'s folder empties it whole, and a first build has nothing to empty', () => {
    const site = tempDir();
    for (const p of ['assets/a.js', 'index.html', 'v7/index.html', 'v7/assets/index-x.js', 'classic/index.html', 'data/gilts.json']) {
      mkdirSync(join(site, p, '..'), { recursive: true });
      writeFileSync(join(site, p), p);
    }
    emptyOwnFolder(site).buildStart();
    expect(readdirSync(site)).toEqual([]);
    emptyOwnFolder(join(site, 'not-there')).buildStart();
  });
  it('a mistyped SITE_OUT never empties the repository, a folder that holds it, or another project: the build stops and nothing is deleted', () => {
    // asked of the names only: nothing here ever empties the real repository, even if the check were broken
    for (const SITE_OUT of ['.', '..', ROOT, dirname(ROOT)]) expect(refuseToEmpty(siteFolder({ SITE_OUT })), SITE_OUT).toMatch(/is the repository or holds it/);
    for (const SITE_OUT of ['docs', 'dist/prod', 'dist/emu']) expect(refuseToEmpty(siteFolder({ SITE_OUT })), SITE_OUT).toBe(null);
    // a scratch folder outside the repository may be emptied
    expect(refuseToEmpty(tempDir())).toBe(null);
    // another project's folder, wherever it is: refused, and every file of it is left
    const project = tempDir();
    for (const p of ['.git/HEAD', 'src/a.js', 'package.json', 'classic/index.html']) {
      mkdirSync(join(project, p, '..'), { recursive: true });
      writeFileSync(join(project, p), p);
    }
    expect(() => emptyOwnFolder(project).buildStart()).toThrow(/will not empty the output folder: .* holds \.git/);
    expect(readdirSync(project).sort()).toEqual(['.git', 'classic', 'package.json', 'src']);
    const noGit = tempDir();
    for (const p of ['src/a.js', 'package.json']) { mkdirSync(join(noGit, p, '..'), { recursive: true }); writeFileSync(join(noGit, p), p); }
    expect(() => emptyOwnFolder(noGit).buildStart()).toThrow(/holds package\.json/);
    expect(readdirSync(noGit).sort()).toEqual(['package.json', 'src']);
  });
});

describe('the planner\'s page', () => {
  const page = read('index.html');
  it('is the page as written: PensionTools, the site\'s one manifest (public/manifest.json, never a hashed copy)', () => {
    expect(page).toContain('<link rel="manifest" href="/manifest.json">');
    expect(page).toContain('<title>PensionTools</title>');
    expect(page).toContain('<h1>PensionTools</h1>');
    expect(page).not.toMatch(/name="robots"/);
  });
  it('has one name: its tab title, its header and the headings its modules draw (landing page, sign-in, the first-plan welcome)', () => {
    expect(CLASSIC_NAME).toBe('PensionTools');
    expect(CLASSIC_NAME_MID).toBe('PensionTools');
    expect(read('src/ui/components/LandingPage.js')).toContain('<h1>${CLASSIC_NAME}</h1>');
    expect(read('src/ui/components/AuthScreen.js').match(/<h1>\$\{CLASSIC_NAME\}<\/h1>/g)).toHaveLength(3);
    expect(read('src/ui/components/SetupWizard.js')).toContain("'Welcome to ' + CLASSIC_NAME_MID");
    for (const f of ['src/ui/components/LandingPage.js', 'src/ui/components/AuthScreen.js', 'src/ui/components/SetupWizard.js']) expect(read(f), f).not.toMatch(/Pension Planner|full view|simple view/);
  });
  it('the manifest: "PensionTools" (7.1.0), starting and scoped at the site\'s root page (an installed app keeps its identity, /index.html)', () => {
    const m = JSON.parse(read('public/manifest.json'));
    expect(m.name).toBe('PensionTools');
    expect(m.id).toBeUndefined();
    expect(new URL(m.start_url, 'https://site.test/manifest.json').pathname).toBe('/index.html');
    expect(new URL(m.scope, 'https://site.test/manifest.json').pathname).toBe('/');
    for (const icon of m.icons) expect(existsSync(join(ROOT, 'public', icon.src)), icon.src).toBe(true);
  });
});

describe('the two old addresses', () => {
  for (const [name, PAGE] of [['/classic/', CLASSIC_FORWARD_PAGE], ['/v7/', V7_FORWARD_PAGE]]) {
    it(`${name} is a page with no script written in it (the security policy runs none), marked "do not index", with a plain link to the planner`, () => {
      expect(PAGE.match(/<script\b[^>]*>[\s\S]*?<\/script>/g)).toEqual(['<script src="./forward.js"></script>']);
      expect(PAGE).toContain('<meta name="robots" content="noindex">');
      expect(PAGE).toContain('<a href="../">');
      expect(PAGE).not.toMatch(/\sstyle=|\son[a-z]+=/);
    });
  }
  it('/classic/ forwards to the planner at the root, any query and #… part kept, on a site at the root or under a path', () => {
    const run = forwardOf(CLASSIC_FORWARD_SCRIPT);
    expect(run('https://site.test/classic/')).toBe('https://site.test/');
    expect(run('https://site.test/classic/index.html?signin=1')).toBe('https://site.test/?signin=1');
    expect(run('https://mirror.test/pensiontools/classic/?demo=1m')).toBe('https://mirror.test/pensiontools/?demo=1m');
  });
  it('/v7/ forwards to the planner at the root, from the folder or its index.html, any query and #… part kept as /classic/ keeps them', () => {
    const run = forwardOf(V7_FORWARD_SCRIPT);
    expect(run('https://site.test/v7/')).toBe('https://site.test/');
    expect(run('https://site.test/v7/#/plan/abc/plan')).toBe('https://site.test/#/plan/abc/plan');
    expect(run('https://site.test/v7/index.html?signin=1')).toBe('https://site.test/?signin=1');
    expect(run('https://mirror.test/pensiontools/v7/?x=1#/c/answer')).toBe('https://mirror.test/pensiontools/?x=1#/c/answer');
  });
  it('Cloudflare\'s redirect file sends /classic, /v7 and everything under them to /, as a 302 (a later change of mind is never held back by a remembered redirect)', () => {
    expect(OLD_REDIRECTS.trim().split('\n')).toEqual(['/classic  /  302', '/classic/*  /  302', '/v7  /  302', '/v7/*  /  302']);
  });
  it('both are marked "do not index" in the headers; the planner and its files are not', () => {
    const rules = parseHeaders(read('public/_headers'));
    for (const p of ['/classic/', '/classic/index.html', '/classic/forward.js', '/v7/', '/v7/index.html', '/v7/forward.js', '/v7/assets/index-x.js']) expect(headersFor(rules, p)['X-Robots-Tag'], p).toBe('noindex');
    for (const p of ['/', '/index.html', '/privacy.html', '/data/gilts.json', '/sw.js', '/manifest.json', '/assets/main-x.js']) expect(headersFor(rules, p)['X-Robots-Tag'], p).toBeUndefined();
  });
});

describe('docs/, the folder that is deployed', () => {
  const at = (path) => join(DOCS, ...path.split('/').filter(Boolean));
  const page = (path) => readFileSync(at(path.endsWith('/') ? path + 'index.html' : path), 'utf8');

  it('is one whole build of this layout (an older build, with the question pages\' own folder docs/v7/assets, is rebuilt with the release: npm run build)', () => {
    expect(existsSync(at('/v7/assets')), 'docs/ is an older build: run npm run build').toBe(false);
    expect(page('/')).toMatch(/<div id="mainApp"/);
    expect(page('/')).toMatch(/<title>PensionTools<\/title>/);
  });
  it('every script, stylesheet, icon and manifest the page names is in it', () => {
    const html = page('/');
    const named = [...html.matchAll(/<(?:script|link)\b[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^https?:/.test(u));
    expect(named.length).toBeGreaterThan(1);
    for (const u of named) expect(existsSync(at(new URL(u, 'https://site.test/').pathname)), `/ names ${u}`).toBe(true);
  });
  it('the files asked for by name are files: the policy, the market data (one folder at the root, for the page and its worker), the kill switch, the manifest, the headers, the two forwards and the redirect file', () => {
    expect(page('/privacy.html')).toMatch(/<h1>Privacy Policy<\/h1>/);
    expect(page('/privacy.html')).toBe(read('public/privacy.html'));
    for (const f of ['gilts.json', 'equity.json']) expect(() => JSON.parse(page('/data/' + f)), '/data/' + f).not.toThrow();
    expect(page('/sw.js')).toBe(read('public/sw.js'));
    expect(page('/manifest.json')).toBe(read('public/manifest.json'));
    expect(page('/_headers')).toBe(read('public/_headers'));
    expect(page('/classic/')).toBe(CLASSIC_FORWARD_PAGE);
    expect(page('/classic/forward.js')).toBe(CLASSIC_FORWARD_SCRIPT);
    expect(page('/v7/')).toBe(V7_FORWARD_PAGE);
    expect(page('/v7/forward.js')).toBe(V7_FORWARD_SCRIPT);
    expect(readdirSync(at('/v7')).sort()).toEqual(['forward.js', 'index.html']);
    expect(readdirSync(at('/classic')).sort()).toEqual(['forward.js', 'index.html']);
    expect(page('/_redirects')).toBe(OLD_REDIRECTS);
    // one manifest, the site's: the planner's page links it, and no hashed copy is made
    expect(page('/')).toContain('<link rel="manifest" href="./manifest.json">');
    expect(readdirSync(at('/assets')).filter((f) => /manifest/.test(f))).toEqual([]);
    // the planner's one worker: the engine worker
    expect(readdirSync(at('/assets')).filter((f) => /Worker-/.test(f)).map((f) => f.replace(/^([A-Za-z]+)-.*\.js$/, '$1'))).toEqual(['engineWorker']);   // the build's hash can hold a dash, or end in one
  });
  it('served by the test server that answers as Cloudflare Pages does: each of those files is itself, never the single-page fallback', async () => {
    const server = startServer(DOCS, 0, { headersFile: at('/_headers') });
    await new Promise((done) => server.once('listening', done));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      for (const p of ['/privacy.html', '/data/gilts.json', '/data/equity.json', '/sw.js', '/manifest.json', '/', '/classic/', '/classic/forward.js', '/v7/', '/v7/forward.js']) {
        const r = await fetch(base + p);
        expect(r.status, p).toBe(200);
        expect(r.headers.get('x-e2e-fallback'), p).toBe(null);
        const type = r.headers.get('content-type');
        if (p.endsWith('.json')) expect(type, p).toMatch(/^application\/json/);
        if (p.endsWith('.js')) expect(type, p).toMatch(/^text\/javascript/);
        if (p.endsWith('/') || p.endsWith('.html')) expect(type, p).toMatch(/^text\/html/);
        await r.arrayBuffer();
      }
      // and an address that is not a file is the fallback: the planner's page, as the host answers
      const missing = await fetch(base + '/no-such-file.json');
      expect(missing.headers.get('x-e2e-fallback')).toBe('1');
      expect(await missing.text()).toBe(page('/'));
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  });
});
