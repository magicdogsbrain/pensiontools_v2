/**
 * Saving together on the Household tab (7.24.0), without an account, on the PUBLISHED build.
 *
 * Two made-up linked plans (tests/fixtures/saving-together.json): Alex and Sam, both saving, stopping in the same tax year;
 * Jo saving and Lee drawing. The section shows on the Household tab with the years that matter; each press works in the
 * engine worker (each alone and together, what would change it, what would be enough) and paints its figures; the Saving
 * tab's line goes to the section. Working every press saves nothing: both stored plans are byte for byte as they were, on
 * open plans and with one locked. No page is wider than the screen, at desktop width and at 390 pixels.
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const NOW = '2026-12-14T09:00:00.000Z';
const GUEST_KEY = 'pt_guest_scenarios';
const PEOPLE = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'saving-together.json'), 'utf8'));
// a press: one to three household runs of 1,000 futures each (measured 1.3 s to 8 s on a desktop); the worker's first job also loads the market
const PRESS_MS = 180_000 * CI_FACTOR;

const pair = (key, { lockFirst = false } = {}) => PEOPLE[key].map((p, i) => {
  const q = JSON.parse(JSON.stringify(p));
  q.isActive = i === 0;
  if (i === 0 && lockFirst) q.decisionTool = { ...(q.decisionTool || {}), settings: { ...((q.decisionTool && q.decisionTool.settings) || {}), locked: true, lockedAt: '2026-12-01T12:00:00.000Z' } };
  return q;
});
const stored = (page) => page.evaluate((k) => sessionStorage.getItem(k), GUEST_KEY);
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

async function openPlanner(page, plans) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: plans[0].id, place: 'test', back: '#/plans', at: NOW });
  await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify(plans), OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
  await page.evaluate(() => { try { window.setView && window.setView('full'); } catch { /* one view */ } });
}

async function openSection(page) {
  await page.evaluate(() => switchToTab('household'));
  const section = page.locator('#hhTogether [data-testid="hhTogether"]');
  await expect(section).toBeVisible({ timeout: 60_000 });
  return section;
}

async function pressAll(page, section, { changes = true } = {}) {
  await section.locator('[data-testid="hhTogetherWork"]').click();
  await expect(section.locator('[data-testid="hhTogetherFigure"], [data-testid="hhTogetherWhyNot"]').first()).toBeVisible({ timeout: PRESS_MS });
  await expect(section.locator('[data-testid="hhTogetherAlone"] [data-who]')).toHaveCount(2);
  if (!changes) return;
  await section.locator('[data-testid="hhTogetherChanges"]').click();
  await expect(section.locator('[data-testid="hhTogetherChangesTable"]')).toBeVisible({ timeout: PRESS_MS });
  await section.locator('[data-testid="hhTogetherEnough"]').click();
  await expect(section.locator('[data-testid="hhTogetherEnoughText"]')).toBeVisible({ timeout: PRESS_MS });
}

test.describe('Saving together, without an account', () => {
  test('two savers: the years, each alone and together, the changes and what is enough; nothing is saved', async ({ page }) => {
    test.setTimeout(900_000);
    await openPlanner(page, pair('sameYear'));
    const before = await stored(page);
    const section = await openSection(page);
    // nothing worked out before a press
    await expect(section.locator('[data-testid="hhTogetherFigure"]')).toHaveCount(0);
    const years = section.locator('[data-testid="hhTogetherYears"]');
    await expect(years).toContainText('2033/34');
    await expect(years).toContainText('Alex stops work, at 62; Sam stops work, at 61');
    await pressAll(page, section);
    const figure = section.locator('[data-testid="hhTogetherFigure"]');
    await expect(figure).toContainText('futures of 20');
    await expect(section.locator('[data-testid="hhTogetherSide"]')).toContainText('Side by side: Alex alone');
    await expect(section.locator('[data-testid="hhTogetherAssumes"]')).toContainText('Until you both stop, in 2033/34');
    await expect(section.locator('[data-change="spendLess"]')).toBeVisible();
    await expect(section.locator('[data-change="payMore.a"]')).toBeVisible();
    await fits(page);
    expect(await stored(page), 'every press writes nothing').toBe(before);
    // at 390 pixels
    await page.setViewportSize({ width: 390, height: 844 });
    await fits(page);
  });

  test('the Saving tab\'s line goes to the section', async ({ page }) => {
    test.setTimeout(300_000);
    await openPlanner(page, pair('sameYear'));
    await page.evaluate(() => switchToTab('accumulation'));
    const line = page.locator('#acOnTrack [data-testid="ac.together"]');
    await expect(line).toBeVisible({ timeout: PRESS_MS });
    await line.locator('[data-testid="ac.together.open"]').click();
    await expect(page.locator('nav.tabs .tab.active')).toHaveAttribute('data-tab', 'household');
    await expect(page.locator('#hhTogether [data-testid="hhTogether"]')).toBeVisible({ timeout: 60_000 });
  });

  test('one saving and one drawing, the saver\'s plan locked: the presses work and nothing is written', async ({ page }) => {
    test.setTimeout(900_000);
    await openPlanner(page, pair('oneDrawing', { lockFirst: true }));
    const before = await stored(page);
    const section = await openSection(page);
    await expect(section.locator('[data-testid="hhTogetherYears"]')).toContainText('Jo stops work, at 63');
    await pressAll(page, section);
    await expect(section.locator('[data-testid="hhTogetherAlone"] [data-who="b"]')).toContainText('drawing now');
    await expect(section.locator('[data-change="payMore.b"]')).toHaveCount(0);
    expect(await stored(page), 'every press writes nothing').toBe(before);
    await page.setViewportSize({ width: 390, height: 844 });
    await fits(page);
  });
});
