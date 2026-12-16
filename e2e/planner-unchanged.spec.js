/**
 * The planner still starts and answers, and keeps every page it has (test plan 7.4; 7.11.0: research/v7/replan-nov-2026.md
 * §8, "keeps every tab, sub-tab and dial"). The published build at the site's root, as a first-time visitor, in guest mode —
 * no account, nothing saved.
 *
 * Kept to what the current shell lets a script drive. Firebase is never reached: every request outside the
 * local server is stopped (`outside: 'block'`), so this cannot touch a real account or real data.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, DIST, PROD, REPO, CLASSIC_PATH, CLASSIC_TITLE } from './helpers/app.js';

test.use({ outside: 'block' });

/** Every strategy page the Strategies tab links to (index.html's nav), and the seven with dials of their own (STRATEGY_PAGES). */
const STRATEGY_LINKS = ['gilt-rotation', 'ladder-and-ratchet', 'floor-and-flex', 'floor-the-schedule', 'bridge-and-engine', 'buckets-in-order', 'pots-and-valves', 'floor-to-age', 'full-il-gilt', 'gilts', 'overview', 'assumptions', 'whatsnew'];
const STRATEGY_PAGES = ['gilt-rotation', 'ladder-and-ratchet', 'floor-and-flex', 'floor-the-schedule', 'bridge-and-engine', 'buckets-in-order', 'pots-and-valves'];

test.describe('the planner', () => {
  test('opens, starts guest mode, shows its tabs, and a demo plan produces a result', async ({ page, watch }) => {
    // (both workers price on the one data folder their page hands them, src/reading/market.js: a missing market file is a
    // fault in every layout, so nothing is let pass)

    await page.goto(PROD + CLASSIC_PATH);
    await expect(page).toHaveTitle(CLASSIC_TITLE);

    // A first-time visitor: the landing page, under the page's name, with the way in that needs no account.
    await expect(page.locator('.landing-hero h1')).toHaveText('PensionTools');
    await expect(page.locator('#landingTryGuest')).toBeVisible();
    await expect(page.locator('#landingLookAround')).toBeVisible();
    // one app: no line to another view anywhere on the landing page
    await expect(page.locator('#classicToFrontOutside')).toHaveCount(0);
    await expect(page.locator('#landingPreviewLink')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(/simple view|full view/i);
    await page.locator('#landingLookAround').click();   // the example plan (6.23.0): "Just try it" now opens the setup wizard for a plan of your own

    // Guest mode has started: the banner says so, and the example plan lives in this window only.
    await expect(page.locator('#guestBanner')).toBeVisible();
    await expect(page.locator('#guestBanner')).toContainText('Guest mode');
    const plans = await page.evaluate(() => JSON.parse(sessionStorage.getItem('pt_guest_scenarios') || '[]').length);
    expect(plans).toBe(1);

    // The header names the page, and there is no line to another view.
    const wide = page.viewportSize().width >= 900;
    await expect(page.locator('#classicToFront')).toHaveCount(0);
    if (wide) await expect(page.locator('header.header h1')).toHaveText('PensionTools');

    // The tab bar is there: the row of tabs on a wide screen, the bottom bar on a phone.
    if (wide) {
      for (const tab of ['budget', 'stress', 'strategies', 'decision', 'household', 'tools']) await expect(page.locator(`nav.tabs .tab[data-tab="${tab}"]`)).toBeVisible();
    } else {
      for (const tab of ['budget', 'stress', 'strategies', 'decision']) await expect(page.locator(`button[data-on-click="mobileGo('${tab}')"]`)).toBeVisible();
    }

    // The demo plan produces a result: the strategies are ranked on it, each row with its figures.
    const ranking = page.locator('#strategies-content');
    await expect(ranking.getByRole('heading', { name: /Which strategy\?.*ranked on your plan/ })).toBeVisible({ timeout: 45_000 });
    const rows = ranking.locator('table').first().locator('tbody tr');
    await expect.poll(() => rows.count(), { timeout: 45_000 }).toBeGreaterThanOrEqual(9);
    const first = (await rows.first().innerText()).replace(/\s+/g, ' ');
    expect(first).toMatch(/£[\d,]+/);
    expect(first).toMatch(/\d+%/);
    expect(first).not.toMatch(/undefined|NaN/);

    // 7.8.0: the plan's verdict block on the stress page says the chance the money lasts as long as you do at the level, with
    // the count to the plan's age in the same block (the one render rule)
    await (wide ? page.locator('nav.tabs .tab[data-tab="stress"]') : page.locator(`button[data-on-click="mobileGo('stress')"]`)).click();
    // ("Run the test": the one test on the demo plan, its card opening with the verdict block)
    await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
    const chanceBlock = page.locator('#stress-content [data-chance-block]').first();
    await expect(chanceBlock).toBeVisible({ timeout: 120_000 });
    const weightedLine = chanceBlock.locator('[data-weighted]');
    if (await weightedLine.count()) {
      await expect(weightedLine.first()).toContainText(/times? in 20|every future we tried|none of the futures we tried/);
      await expect(chanceBlock.locator('[data-fixed]').first()).toContainText(/If (you live to|one of you is still alive when) /);
    } else await expect(chanceBlock.locator('[data-fixed]').first()).toContainText(/If (you live to|one of you is still alive when) /);
    expect(await chanceBlock.innerText()).not.toMatch(/undefined|NaN/);
    // 7.13.0: the result as it was in October, on today's test: the title and two big figures, three tiles, the still-going
    // chart, and a closed "More detail"
    {
      const card = page.locator('#stress-content .card').filter({ has: page.locator('[data-result-heroes]') }).first();
      await expect(card.locator('[data-result-title]')).toContainText(/^Will (your money last|you get what you planned)\? — /);
      await expect(card.locator('[data-plain-chance] .hero')).toHaveText(/^\d+(\.\d+)?%$/);
      await expect(card.locator('[data-result-tiles] .keynum')).toHaveCount(3);
      await expect(card.locator('[data-still-going] svg')).toBeVisible();
      await expect(card.locator('[data-more-detail]')).not.toHaveAttribute('open', /.*/);
      expect(await card.innerText()).not.toMatch(/undefined|NaN/);
    }
    // 7.13.0: From here: the boxes start from the plan, the test runs, its count adds up, and the five amounts fill in
    if (wide) {
      await page.locator('.sub-tab[data-stresstab="fromhere"]').click();
      await expect(page.locator('#fhYears')).not.toHaveValue('', { timeout: 30_000 });
      await expect(page.locator('#fhIncomeMode')).toHaveValue('steps');   // (7.28.1) the plan's own income, as the Review tests it
      await expect(page.locator('#fhAmountWrap')).toBeHidden();
      await page.locator('#stress-fromhere button[data-on-click="runFromHereUI()"]').click();
      const fh = page.locator('#fromHereResults [data-from-here]');
      await expect(fh.locator('[data-fh-count]')).toContainText(/^Of [\d,]+ futures, /, { timeout: 120_000 });
      await expect(fh.locator('[data-fh-row]')).toHaveCount(5);
      await expect(fh.locator('[data-fh-working]')).toHaveCount(0, { timeout: 240_000 });
      expect(await fh.innerText()).not.toMatch(/undefined|NaN/);
    }

    // The `watch` fixture fails this test on any console error, uncaught error or failed request of the app's own.
  });

  // Every page by presence (7.11.0): every page the planner has is still there. Counted, not looked at: a plan's stage can
  // hide a tab, and a phone puts the tab row behind the bottom bar.
  test('every page is there: the nine tabs, the bottom bar and its More sheet, every sub-page and every strategy page', async ({ page, watch }) => {
    await page.goto(PROD + CLASSIC_PATH);
    await page.locator('#landingLookAround').click();
    await expect(page.locator('#guestBanner')).toBeVisible();
    // the Review came first in 7.14.0
    // Tools came last in 7.23.0
    for (const tab of ['review', 'budget', 'stress', 'strategies', 'decision', 'accumulation', 'transition', 'household', 'tools']) await expect(page.locator(`.tab[data-tab="${tab}"]`), tab).toHaveCount(1);
    await expect(page.locator('.tab[data-tab]')).toHaveCount(9);
    for (const m of ['review', 'budget', 'stress', 'strategies', 'decision', 'more']) await expect(page.locator(`[data-mtab="${m}"]`), m).toHaveCount(1);
    for (const sub of ['montecarlo', 'fromhere', 'historical', 'scenarios', 'drawdown', 'glidepath', 'stresssettings']) await expect(page.locator(`.sub-tab[data-stresstab="${sub}"]`), sub).toHaveCount(1);
    for (const sub of ['entry', 'history', 'plandoc', 'taxyears', 'decisionsettings']) await expect(page.locator(`.sub-tab[data-decisiontab="${sub}"]`), sub).toHaveCount(1);
    const wide = page.viewportSize().width >= 900;
    if (!wide) {
      // the phone's More sheet: the tabs the bottom bar has no room for (src/ui/mobileMenu.js moreSheetHtml)
      await page.evaluate(() => window.openMobileMore());
      const sheet = page.locator('#mobileSheetBody');
      await expect(sheet.locator(`[data-on-click="mobileGo('transition')"]`), 'transition').toHaveCount(1);
      await expect(sheet.locator(`[data-on-click="mobileGo('tools')"]`), 'tools').toHaveCount(1);   // every plan, every stage (7.23.0)
      // Accumulation and Household: in the sheet exactly when the stage shows their tab (the walk: a retiree was offered Accumulation)
      for (const t of ['accumulation', 'household']) {
        const shown = await page.evaluate((k) => { const b = document.querySelector('.tab[data-tab="' + k + '"]'); return !!b && b.style.display !== 'none'; }, t);
        await expect(sheet.locator(`[data-on-click="mobileGo('${t}')"]`), t).toHaveCount(shown ? 1 : 0);
      }
      await page.evaluate(() => window.closeMobileSheet());
    }
    await (wide ? page.locator('nav.tabs .tab[data-tab="strategies"]') : page.locator(`button[data-on-click="mobileGo('strategies')"]`)).click();
    for (const id of STRATEGY_LINKS) await expect.poll(() => page.locator(`[data-on-click*="showStrategyPage('${id}')"]`).count(), { message: id }).toBeGreaterThanOrEqual(1);
  });

  // Each strategy's own page still draws its dials (7.11.0): once, at 1440 (the dials are the same at every width).
  test.describe('each strategy page draws its dials', () => {
    test('the strategy pages are the ones the page defines', () => {
      const html = readFileSync(join(REPO, 'index.html'), 'utf8');
      const block = html.slice(html.indexOf('const STRATEGY_PAGES = {'), html.indexOf('const spec = STRATEGY_PAGES[id];'));
      expect([...block.matchAll(/^ {6}'([a-z-]+)': \{/gm)].map((m) => m[1]).sort()).toEqual([...STRATEGY_PAGES].sort());
    });
    for (const id of STRATEGY_PAGES) {
      test(id, async ({ page, watch }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'the dials are the same at every width: drawn once, at 1440');
        test.slow();
        await page.goto(PROD + CLASSIC_PATH);
        await page.locator('#landingLookAround').click();
        await expect(page.locator('#guestBanner')).toBeVisible();
        await page.locator('nav.tabs .tab[data-tab="strategies"]').click();
        // the tab opens on its overview: let it finish, so it does not land over the page asked for
        await expect(page.locator('#strategies-content').getByRole('heading', { name: /Which strategy\?.*ranked on your plan/ })).toBeVisible({ timeout: 45_000 });
        await page.evaluate((x) => window.showStrategyPage(x), id);
        expect(await page.evaluate(() => window._stratPage)).toBe(id);
        const box = page.locator('#stratPage');
        if (id === 'floor-the-schedule') await expect(box).toContainText('No dials', { timeout: 45_000 });
        else await expect.poll(() => box.locator('[data-on-change*="setSpecDial"]').count(), { timeout: 45_000 }).toBeGreaterThanOrEqual(1);
      });
    }
  });

  test('its page still loads its own script, and nothing of the retired question pages is built', async ({ page }) => {
    const response = await page.goto(PROD + CLASSIC_PATH);
    expect(response.status()).toBe(200);
    const html = readFileSync(join(DIST, 'prod', CLASSIC_PATH, 'index.html'), 'utf8');
    // The page never mentions the old question pages' address…
    expect(html).not.toMatch(/\/v7\/|v7\/index|preact/i);
    // …and every script and stylesheet it names is in the build, under the planner's own names.
    const assets = readdirSync(join(DIST, 'prod', CLASSIC_PATH, 'assets'));
    const named = [...html.matchAll(/(?:src|href)="\.\/assets\/([^"]+)"/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((n) => !assets.includes(n))).toEqual([]);
    expect(named.some((n) => /^main-[\w-]+\.js$/.test(n))).toBe(true);
    // No file of the retired question pages is built. Read each file's name without the build's hash: the hash is eight
    // random characters and can itself spell "v7" (engineWorker-v7puTgnq.js).
    const stem = (n) => n.replace(/-[A-Za-z0-9_-]{8}(\.\w+)$/, '$1');
    expect(assets.filter((n) => /preact|v7|answerWorker/i.test(stem(n)))).toEqual([]);
    // /v7/ holds only its forward page and script
    expect(readdirSync(join(DIST, 'prod', 'v7')).sort()).toEqual(['forward.js', 'index.html']);
  });
});
