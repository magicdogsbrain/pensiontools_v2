/**
 * A plan that starts drawing starts from what you hold (7.26.0), without an account, on the PUBLISHED build, at a fixed clock
 * (12 December 2026). A made-up plan kept in this window: Alex typed a small pension (£40,000) when young, kept a saving
 * record every year after (£412,000 and an ISA of £25,000 by November 2026), then stopped work; the plan is not locked.
 *
 *   - the full view's Stress tester says its starting balances are what Alex holds, from the November record, with those pots
 *   - Settings: the pension box holds that figure, with the same words beside it
 *   - the Review says the same figures and where they came from, never "the plan's own starting figures"
 *   - the simple view's lock writes the pots it was priced on into the plan and its document says where they came from
 *   - the full view's plan document says "Priced on £412,000, from your record for November 2026", and the Review of the
 *     locked plan says its figures are the ones it was priced on, from that record
 * No sideways scroll. Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-12T10:00:00.000Z';
const plan = () => ({ ...JSON.parse(readFileSync(join(REPO, 'e2e', 'fixtures', 'starts-from-held', 'alex.json'), 'utf8')), isActive: true });
const ID = plan().id;
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, ID]);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win); };

async function openPlanner(page, place) {
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: ID, place, back: '#/plans', at: NOW });
  expect(request).not.toBeNull();
  await page.evaluate(([rk, req]) => { sessionStorage.setItem(rk, req); }, [OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}

test.describe('A plan that starts drawing starts from what you hold, without an account', () => {
  test('the Stress tester and the Review start from the November record and say so; the lock writes it down; the document says it', async ({ page }) => {
    test.setTimeout(300_000);
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto(PROD + V7_PATH + '#/');
    await expect(page.locator('#app [data-screen]')).toBeVisible();
    await page.evaluate(([k, text]) => { sessionStorage.setItem(k, text); }, [GUEST_KEY, JSON.stringify([plan()])]);
    const planted = JSON.stringify(await storedPlan(page));

    await test.step('the Stress tester: the starting balances are what Alex holds, from the November record', async () => {
      await openPlanner(page, 'test');
      const summary = page.locator('#mcStartSummary');
      // (7.29.0) a plan drawing is tested from today: what Alex holds, from the November record, in the shared words
      await expect(summary).toContainText('Tested from today’s figures: the pension from what you hold, from your record for November 2026', { timeout: 45_000 * CI_FACTOR });
      await expect(summary).toContainText('Starting balances are from what you hold, from your record for November 2026, split as your Settings are: Equity £288,400 · Bond £82,400 · Cash £41,200.');
      await expect(summary).not.toContainText('Fund Minimums');
      await noSideways(page);
    });

    await test.step('Settings: the pension box holds £412,000 and says where it came from', async () => {
      await openPlanner(page, 'pots');
      await expect(page.locator('#ssPot')).toHaveValue('412000', { timeout: 45_000 * CI_FACTOR });
      await expect(page.locator('#ssAllocAmounts [data-pots-from]')).toHaveText('This is what you hold, from your record for November 2026.');
      await noSideways(page);
    });

    await test.step('the Review: the same figures, where they came from; never the plan\'s own starting figures', async () => {
      const wide = page.viewportSize().width >= 900;
      await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
      const body = page.locator('#reviewBody');
      await expect(body).toContainText('Your figures are what you hold, from your record for November 2026: £437,000 in all.', { timeout: 45_000 * CI_FACTOR });
      await expect(body).not.toContainText('Your plan is not locked, so these are the plan\'s own starting figures');
      await noSideways(page);
      expect(JSON.stringify(await storedPlan(page)), 'reading writes nothing').toBe(planted);
    });

    await test.step('the lock: priced on £412,000 from the November record, the pots written into the plan', async () => {
      await page.goto(PROD + V7_PATH + '#/plan/' + ID + '/lock');
      await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', 'plan.lock', { timeout: 45_000 });
      await page.getByTestId('plan.lock.lock').click();
      await page.getByTestId('plan.lock.confirm').click();
      await page.waitForURL((u) => new URL(u).hash === '#/plan/' + ID + '/plan', { timeout: 120_000 * CI_FACTOR });
      await expect(page.getByTestId('plan.plan.toast')).toBeVisible({ timeout: 60_000 });
      const s = await storedPlan(page);
      expect(s.decisionTool.settings.locked).toBe(true);
      expect(s.planDocument.pots).toMatchObject({ sipp: 412000, isa: 25000, from: 'saving', asOf: '2026-11' });
      const st = s.stressTool.settings;
      expect([st.equityMin, st.bondMin, st.cashTarget, st.isaBalance]).toEqual([288400, 82400, 41200, 25000]);
      expect('potsFrom' in st).toBe(false);   // the in-memory mark never reaches a save
      await noSideways(page);
    });

    await test.step('the plan document: "Priced on £412,000, from your record for November 2026"', async () => {
      await openPlanner(page, 'document');
      const doc = page.locator('#decision-plandoc');
      await expect(doc).toContainText('from your record for November 2026', { timeout: 45_000 * CI_FACTOR });
      await expect(doc).toContainText('Priced on £412,000, from your record for November 2026.');
      await noSideways(page);
    });

    await test.step('the Review of the locked plan: the figures it was priced on, where they came from', async () => {
      const wide = page.viewportSize().width >= 900;
      await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
      await expect(page.locator('#reviewBody [data-rv-figures]')).toHaveText('There are no records yet, so these are the figures the plan was priced on, from your record for November 2026: £437,000 in all.', { timeout: 45_000 * CI_FACTOR });
      await noSideways(page);
    });
  });
});
