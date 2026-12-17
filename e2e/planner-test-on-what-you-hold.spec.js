/**
 * 7.28.0, without an account, on the PUBLISHED build, at the corpus's clock (30 September 2026). A made-up plan kept in this
 * window: Jo stopped work, draws, and is on the gilt ladder with rotation; the plan is locked from the Stress settings.
 *
 *   - Jo records a month with shares and other holdings: the Review's block "What you hold and what your plan holds" shows the
 *     two rows (as your plan holds it, as you hold it today), the sentence reading the two counts, the list of how what is
 *     held was counted, and the choice for other holdings; the plan's row is the page's own "From today's figures"
 *   - each choice runs the held row again in the engine worker and saves nothing (the stored plan is byte for byte the same)
 *   - Moving shows what is held year by year, on the gilts the test itself counts (7.36.0)
 *   - with shares and other left empty: none of it shows
 * No sideways scroll. Firebase is never reached (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, CLASSIC_PATH, plannerDrawn, CI_FACTOR, plant } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const ID = 'JoHeldTest728';
const read = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));

/** Jo: stopped, drawing, on the gilt ladder with rotation; not locked yet, nothing recorded, 2026/27 set up. */
function jo() {
  const p = read('13-stopped-drawing-since');
  p.id = ID;
  p.name = 'Jo';
  p.planDetails.name = 'Jo’s plan';
  p.isActive = true;
  p.stressTool.settings.strategyId = 'gilt-rotation';
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey; delete p.strategy;
  p.decisionTool.history = [];
  delete p.holdings; delete p.heldNow;
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  return p;
}
const storedText = (page) => page.evaluate(([k, id]) => JSON.stringify(JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id)), [GUEST_KEY, ID]);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };

async function openPlanner(page, place) {
  const request = makeRequest({ planId: ID, place, back: '#/plans', at: FIXED_NOW });
  expect(request).not.toBeNull();
  await plant(page, { session: { [OPEN_PLACE_KEY]: request } });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
async function plantAndLock(page) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify([jo()]) } });
  await openPlanner(page, 'about');
  await expect(page.locator('#ssLockBtn')).toBeVisible({ timeout: 45_000 });
  await page.locator('#ssLockBtn').click();
  await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
  await expect(page.locator('.pd-where')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
}
async function recordMonth(page, { total, cash, shares = '', other = '' }) {
  await page.evaluate(() => document.querySelector('.sub-tab[data-decisiontab="entry"]').click());
  await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#entryMonth')).toHaveValue('2026-09');
  await page.locator('#entryPlatTotal').fill(String(total));
  await page.locator('#entryPlatCash').fill(String(cash));
  await page.locator('#entryPlatShares').fill(String(shares));
  await page.locator('#entryPlatOther').fill(String(other));
  await page.locator('#entryIsa').fill('15000');
  await page.locator('#decisionForm button[type="submit"]').click();
  await expect(page.locator('#saveBtn')).toBeEnabled({ timeout: 60_000 * CI_FACTOR });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#saveStateNote')).toContainText('September 2026 saved', { timeout: 60_000 * CI_FACTOR });
}
const toReview = async (page) => {
  const wide = page.viewportSize().width >= 900;
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
};
const REST = 'The rest of this page is worked out on what you hold.';   // (7.32.0) the page's own answer is the test on what is held
const PLAN_SENTENCE = 'The chance and the figures on this page are worked out on what your plan holds, not on what you hold.';
const COUNT = /If you held what your plan holds, (the same number of futures would pay in full\.|[\d,]+ (more|fewer) futures? in 1,000 would fall short than as you hold it\.)/;

test.describe('7.28.0: the Review tests what Jo holds beside what her plan holds, without an account', () => {
  test('Jo records shares and other holdings: two rows, the sentence, how it was counted; each choice runs again and saves nothing', async ({ page }) => {
    test.setTimeout(480_000);
    await plantAndLock(page);
    await recordMonth(page, { total: 430000, cash: 20000, shares: 120000, other: 30000 });

    await test.step('the Review: the two rows, the sentence, the list of what was counted', async () => {
      await toReview(page);
      const block = page.locator('#reviewBody [data-rv="held"]');
      await expect(block.locator('[data-rv-held-test="1"]')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
      await expect(block.locator('[data-rv-held-test-row="plan"]')).toContainText('If you held what your plan holds');
      await expect(block.locator('[data-rv-held-test-row="held"]')).toContainText('As you hold it');
      await expect(block.locator('[data-rv-held-test-row="held"]')).toContainText('of 1,000');
      await expect(block.locator('[data-rv-held-count="1"]')).toHaveText(COUNT);
      await expect(block.locator('[data-rv-held-counted="1"]')).toContainText('Your gilts');
      await expect(block.locator('[data-rv-held-counted="1"]')).toContainText('Other holdings are counted like gold.');
      await expect(block.locator('[data-rv-held-counted="1"]')).toContainText('Your ISA is counted as your plan has it.');
      await expect(block).toContainText(REST);
      await expect(block).not.toContainText(PLAN_SENTENCE);
      await expect(block.locator('[data-rv-otheras="gold"]')).toHaveAttribute('aria-pressed', 'true');
      // (7.32.0) the held row is the page's own figure from today: its count is the one "Will it last?" says
      const own = await page.locator('#reviewBody [data-rv-lasts="1"]').innerText();
      const heldRow = await block.locator('[data-rv-held-test-row="held"]').innerText();
      const n = /([\d,]+) of ([\d,]+) \(/.exec(heldRow);
      expect(n, heldRow).not.toBeNull();
      expect(own).toContain('On what you hold today');
      expect(own).toContain('of ' + n[2] + ' futures, ' + n[1] + ' pay in full');
      const text = await page.locator('#reviewBody').innerText();
      expect(text).not.toMatch(/you should|run-up|bridge|undefined|NaN/i);
      await noSideways(page);
    });

    await test.step('each choice for other holdings runs the held row again and saves nothing', async () => {
      const before = await storedText(page);
      const block = page.locator('#reviewBody [data-rv="held"]');
      for (const [k, words] of [['veryVolatile', 'as very volatile'], ['singleCompany', 'like one company’s shares'], ['gold', 'like gold']]) {
        await block.locator('[data-rv-otheras="' + k + '"]').click();
        await expect(block.locator('[data-rv-otheras="' + k + '"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 * CI_FACTOR });
        await expect(block.locator('[data-rv-counted="otherAs"]')).toHaveText('Other holdings are counted ' + words + '.');
        await expect(block.locator('.rv-working')).toHaveCount(0, { timeout: 60_000 * CI_FACTOR });
      }
      expect(await storedText(page)).toBe(before);
      await noSideways(page);
    });

    await test.step('Moving: what Jo holds, year by year, on the gilts the test itself counts', async () => {
      await openPlanner(page, 'move');
      const tp = page.locator('#transitionPage');
      // (7.36.0) the table is the test's own count of the gilts held (here within the margin of the plan's ladder, so each rung
      // year is paid in full, as the Review counts it); the page's old line worked a share out again from another cost
      await expect(tp.locator('[data-held-years-assumed="1"]')).toHaveText('Your gilts are counted from a total, as if they were your plan’s ladder: which years they pay is assumed, not known. A list of what you hold, line by line, on Moving, is counted gilt by gilt in its place.', { timeout: 120_000 * CI_FACTOR });
      await expect(tp.locator('[data-mv-held-gilts="1"]')).toHaveCount(0);
      await expect(tp).toContainText('Your gilts, counted as your plan’s ladder: £26,500');
      await expect(tp).not.toContainText('91% paid');
      await noSideways(page);
    });
  });

  test('shares and other left empty: none of it shows', async ({ page }) => {
    test.setTimeout(360_000);
    await plantAndLock(page);
    await recordMonth(page, { total: 430000, cash: 60000 });
    await toReview(page);
    const body = page.locator('#reviewBody');
    await expect(body.locator('[data-rv-lasts="1"]')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
    await expect(body.locator('[data-rv="held"]')).toHaveCount(0);
    await expect(body.locator('[data-rv-held-test-row="held"]')).toHaveCount(0);
    await expect(body).not.toContainText(REST);
    await noSideways(page);
  });
});
