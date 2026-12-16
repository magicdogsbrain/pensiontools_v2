/**
 * The published build, exactly as deployed, served with the real security headers (test plan 7.4; brief section 6).
 *
 *  - the planner's page at the site's root carries the policy of public/_headers and is indexed;
 *  - the files a person or a browser asks for by name (the privacy policy, the market data, the kill-switch sw.js, the
 *    manifest) are served as files, never the single-page fallback;
 *  - the two old addresses land on the planner at the root: /classic/ (the planner's from 7.0 to 7.12) and /v7/ (the
 *    question pages, retired after 7.32.0), every address under them included, the query and the #… part kept. The local
 *    server walks both hosts' ways: the forward page itself at /classic/ and /v7/ (what the GitHub Pages mirror serves),
 *    and the site's _redirects file for an address under them that is not a file (what Cloudflare Pages does);
 *  - an old link to the root with the planner's own options (?demo=1m, ?signup=1, ?signin=1) still opens the example plan
 *    or its account screens.
 * The planner would call Firebase: every request outside the local server is stopped quietly (`outside: 'block'`), so no
 * account is reached. The `watch` fixture fails a test on any console error, failed request, file asked for that is not
 * there, or policy violation.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, DIST, PROD, REPO, CLASSIC_PATH, OLD_V7_PATH, OLD_CLASSIC_PATH, OLD_SWITCH_CLASSIC_PATH } from './helpers/app.js';
import { parseHeaders, headersFor } from './helpers/serve.mjs';

test.use({ outside: 'block' });

/** The planner has opened at the site's root for a first-time visitor: its landing page, under its name. */
async function plannerAtRoot(page, { search = '', hash = '' } = {}) {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe(CLASSIC_PATH);
  expect(new URL(page.url()).search).toBe(search);
  expect(new URL(page.url()).hash).toBe(hash);
  await expect(page.locator('.landing-hero h1')).toHaveText('PensionTools', { timeout: 30_000 });
}

test.describe('the published build of the site\'s root', () => {
  test('is served with the security headers of public/_headers, and indexed', async ({ page }) => {
    const wanted = headersFor(parseHeaders(readFileSync(join(REPO, 'public', '_headers'), 'utf8')), CLASSIC_PATH);
    expect(wanted['Content-Security-Policy']).toBeTruthy();
    const response = await page.goto(PROD + CLASSIC_PATH);
    const got = response.headers();
    for (const [name, value] of Object.entries(wanted)) expect(got[name.toLowerCase()], name).toBe(value);
    expect(got['x-robots-tag']).toBeUndefined();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });

  test('the files asked for by name are served as files, never the front page in their place', async ({ page }) => {
    for (const f of ['/privacy.html', '/data/gilts.json', '/data/equity.json', '/sw.js', '/manifest.json']) {
      const r = await page.request.get(PROD + f);
      expect(r.status(), f).toBe(200);
      expect(r.headers()['x-e2e-fallback'], f).toBeUndefined();
      if (f.endsWith('.json')) expect(typeof JSON.parse(await r.text()), f).toBe('object');
    }
    // the policy, as a person opens it from a footer
    await page.goto(PROD + '/privacy.html');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  });

  test('the built site holds the planner and the two forwards, and nothing of the retired question pages', () => {
    const site = join(DIST, 'prod');
    for (const folder of ['v7', 'classic']) expect(readdirSync(join(site, folder)).sort(), folder).toEqual(['forward.js', 'index.html']);
    expect(readFileSync(join(site, '_redirects'), 'utf8').trim().split('\n')).toEqual(['/classic  /  302', '/classic/*  /  302', '/v7  /  302', '/v7/*  /  302']);
    for (const page of ['v7', 'classic']) {
      const html = readFileSync(join(site, page, 'index.html'), 'utf8');
      expect(html, page).toContain('<meta name="robots" content="noindex">');
      expect(html.match(/<script\b[^>]*>[\s\S]*?<\/script>/g), page).toEqual(['<script src="./forward.js"></script>']);
    }
  });
});

test.describe('the old /v7/ address (the retired question pages) lands on the planner', () => {
  test('/v7/ itself, through its forward page, the address never left half-loaded', async ({ page, watch }) => {
    const response = await page.goto(PROD + OLD_V7_PATH);
    expect(response.headers()['x-robots-tag']).toBe('noindex');
    await plannerAtRoot(page);
  });

  test('/v7/#/plan/x/plan: a saved plan\'s old address opens the planner, the #… part kept and harmless', async ({ page }) => {
    await page.goto(PROD + OLD_V7_PATH + '#/plan/x/plan');
    await plannerAtRoot(page, { hash: '#/plan/x/plan' });
  });

  test('/v7/index.html and /v7 without its slash', async ({ page }) => {
    await page.goto(PROD + OLD_V7_PATH + 'index.html#/c/numbers');
    await plannerAtRoot(page, { hash: '#/c/numbers' });
    await page.goto(PROD + OLD_V7_PATH.slice(0, -1));
    await plannerAtRoot(page);
  });

  test('/v7/anything, an address under it that is no file: the redirect, never a page at the wrong folder', async ({ page }) => {
    const r = await page.request.get(PROD + OLD_V7_PATH + 'anything', { maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers()['location']).toBe('/');
    // an asset of an old tab of the question pages, asked for by name
    const asset = await page.request.get(PROD + OLD_V7_PATH + 'assets/answerWorker-AbCdEfGh.js', { maxRedirects: 0 });
    expect(asset.status()).toBe(302);
    await page.goto(PROD + OLD_V7_PATH + 'anything');
    await plannerAtRoot(page);
  });

  for (const tab of ['signup', 'signin']) {
    test(`/v7/?${tab}=1 opens the planner's ${tab === 'signup' ? 'sign-up' : 'sign-in'} screen`, async ({ page }) => {
      await page.goto(PROD + OLD_V7_PATH + `?${tab}=1`);
      await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe(CLASSIC_PATH);
      expect(new URL(page.url()).search).toBe(`?${tab}=1`);
      await expect(page.locator(`#${tab}Form`)).toBeVisible();
    });
  }
});

// Links shared while the planner was at the site's root before 7.0, or at /classic/ (7.0 to 7.12), carry its options in the query.
test.describe('an old link with the planner\'s own options', () => {
  test('?demo=1m opens the example plan, without an account', async ({ page, watch }) => {
    await page.goto(PROD + OLD_CLASSIC_PATH + '?demo=1m');
    await expect.poll(() => new URL(page.url()).search, { timeout: 15_000 }).toBe('?demo=1m');
    await expect(page.locator('#guestBanner')).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('pt_guest_scenarios') || '[]').length)).toBe(1);
  });
  // the planner's address from 7.0 to 7.12 (/classic/) forwards to the root, its options and hash kept
  test('an old /classic/ link opens the planner at the root, its options kept', async ({ page }) => {
    await page.goto(PROD + OLD_SWITCH_CLASSIC_PATH + '?demo=1m');
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe(CLASSIC_PATH);
    expect(new URL(page.url()).search).toBe('?demo=1m');
    await expect(page.locator('#guestBanner')).toBeVisible({ timeout: 20_000 });
  });
  test('an old /classic/ address under it that is no file: the redirect', async ({ page }) => {
    const r = await page.request.get(PROD + OLD_SWITCH_CLASSIC_PATH + 'assets/main-AbCdEfGh.js', { maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers()['location']).toBe('/');
  });
  for (const tab of ['signup', 'signin']) {
    test(`?${tab}=1 opens the planner's ${tab === 'signup' ? 'sign-up' : 'sign-in'} screen`, async ({ page }) => {
      await page.goto(PROD + OLD_CLASSIC_PATH + `?${tab}=1`);
      await expect.poll(() => new URL(page.url()).search, { timeout: 15_000 }).toBe(`?${tab}=1`);
      await expect(page.locator(`#${tab}Form`)).toBeVisible();
      await expect(page.locator(`.auth-screen-tab.active[data-tab="${tab}"]`)).toBeVisible();
      await expect(page.locator('#classicToFrontOutside')).toHaveCount(0);
    });
  }
});
