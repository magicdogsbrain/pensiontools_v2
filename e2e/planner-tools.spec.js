/**
 * The Tools tab (7.23.0), without an account, on the PUBLISHED build.
 *
 * Corpus plan 02 (drawing by Pots & Valves, fictional), unlocked. Tools is the last tab; "I've been quoted an annuity" with a
 * made-up quote gives the quote's sums at once and, after the press, the two sides worked in the engine worker, the plan as
 * it is giving the same count as Will it last?; "Price a gilt ladder" prices a made-up amount and tests it in the plan;
 * "Kinds of investment" lists the classes. Working every tool saves nothing: the stored plan is byte for byte as it was.
 * The same plan locked: the tools still work and nothing is written. The front page: Tools opens in a dialog with no plan,
 * the quote's sums work there, and it closes.
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, V7_PATH, CLASSIC_PATH, plannerDrawn } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const PLAN_ID = 'ToolsPlan01';

function plan({ locked = false } = {}) {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '02-pnv-draft.json'), 'utf8'));
  p.id = PLAN_ID;
  p.planDetails = { ...(p.planDetails || {}), name: 'Pat’s plan' };
  p.isActive = true;
  delete p.household;
  if (locked) p.decisionTool = { ...(p.decisionTool || {}), settings: { ...((p.decisionTool && p.decisionTool.settings) || {}), locked: true, lockedAt: '2026-09-01T12:00:00.000Z' } };
  return p;
}
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, PLAN_ID]);

async function openTools(page, planted) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: PLAN_ID, place: 'test', back: '#/plans', at: FIXED_NOW });
  await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify([planted]), OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
  await page.evaluate(() => { try { window.setView && window.setView('full'); } catch { /* one view */ } });
  await page.evaluate(() => switchToTab('tools'));
  await expect(page.locator('#toolsPage [data-testid="toolsList"]')).toBeVisible({ timeout: 60_000 });
}

/** No page wider than the screen. */
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

async function workEveryTool(page) {
  const root = page.locator('#toolsPage [data-tools-root]');
  await expect(page.locator('nav.tabs .tab').last()).toHaveAttribute('data-tab', 'tools');

  // I've been quoted an annuity
  await root.locator('details[data-tool="quote"] > summary').click();
  const qf = root.locator('[data-quote-form]');
  await qf.locator('[name="cost"]').fill('100000');
  await qf.locator('[name="annual"]').fill('6000');
  await qf.locator('[name="rises"]').selectOption('cpi');
  await root.locator('[data-testid="tools-quote-work"]').click();
  await expect(root.locator('[data-testid="tools-quote-facts"]')).toContainText('£6,000 a year for each £100,000 it costs');
  const sides = root.locator('[data-tools-plan="quote"] [data-testid="tools-sides"]');
  await expect(sides).toBeVisible({ timeout: 300_000 });
  await expect(root.locator('[data-tools-plan="quote"] [data-testid="tools-sides-words"]')).toContainText('With this bought');
  await fits(page);

  // Price a gilt ladder
  await root.locator('details[data-tool="ladder"] > summary').click();
  const lf = root.locator('[data-ladder-form]');
  await lf.locator('[name="amount"]').fill('8000');
  await root.locator('[data-testid="tools-ladder-work"]').click();
  await expect(root.locator('[data-testid="tools-ladder-cost"]')).toContainText('£8,000 a year in today’s money');
  await expect(root.locator('[data-tools-plan="ladder"] [data-testid="tools-sides"]')).toBeVisible({ timeout: 300_000 });
  await fits(page);

  // Kinds of investment
  await root.locator('details[data-tool="kinds"] > summary').click();
  await expect(root.locator('[data-kind-class="shares"]')).toBeVisible();
  await expect(root.locator('[data-testid="tools-kinds-ways"]')).toContainText('Pots & Valves and Buckets in order');
  await fits(page);
}

test.describe('the Tools tab, without an account', () => {
  test('an open plan drawing: a quote, a ladder and the kinds of investment; nothing is saved', async ({ page }) => {
    test.setTimeout(900_000);
    await openTools(page, plan());
    const before = JSON.stringify(await storedPlan(page));
    await workEveryTool(page);
    expect(JSON.stringify(await storedPlan(page)), 'working the tools writes nothing').toBe(before);
  });

  test('the same plan locked: the tools work and nothing is written', async ({ page }) => {
    test.setTimeout(900_000);
    await openTools(page, plan({ locked: true }));
    const before = JSON.stringify(await storedPlan(page));
    await workEveryTool(page);
    expect(JSON.stringify(await storedPlan(page)), 'working the tools writes nothing').toBe(before);
  });

  test('the front page: Tools in a dialog with no plan; the quote’s sums; it closes', async ({ page }) => {
    await page.clock.setFixedTime(new Date(FIXED_NOW));
    await page.goto(PROD + CLASSIC_PATH);
    await page.locator('[data-testid="landingTools"]').click();
    const dialog = page.locator('#toolsDialogOverlay');
    await expect(dialog).toBeVisible();
    await dialog.locator('details[data-tool="quote"] > summary').click();
    const qf = dialog.locator('[data-quote-form]');
    await qf.locator('[name="cost"]').fill('80000');
    await qf.locator('[name="annual"]').fill('5000');
    await qf.locator('[name="age"]').fill('66');
    await dialog.locator('[data-testid="tools-quote-work"]').click();
    await expect(dialog.locator('[data-testid="tools-quote-facts"]')).toContainText('Of 20 men aged 66 today');
    await expect(dialog.locator('[data-tools-plan="quote"]')).toContainText('With a plan open in the planner');
    await fits(page);
    await dialog.locator('[data-testid="tools-dialog-close"]').click();
    await expect(dialog).toHaveCount(0);
  });
});
