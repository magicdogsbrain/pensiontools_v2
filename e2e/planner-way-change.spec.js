/**
 * Changing a locked plan's mix and way of drawing (7.19.0), without an account. The PUBLISHED build: the planner on this window's
 * plan (sessionStorage pt_guest_scenarios). The clock: 4 November 2026.
 *
 * The plan is the corpus's fixture 13 (fictional): an index-linked gilt ladder, locked, with months recorded to September 2026.
 *  - Stress tester → Settings: the lock banner's "Change your mix…" opens the step on the page; a level chosen, both tests run
 *    side by side; "Change it" stores the new mix, one log entry, the plan document written again (the lock's date the same) and
 *    every record byte for byte as planted
 *  - "Change it back": one more entry, the mix as it was
 *  - a way's own page under Strategies: "Use this as my plan's strategy" opens the same step for the way of drawing; stored
 *  - the plan document lists the three changes, newest first, with their dates
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const PLAN_ID = 'WayChange13';
const NOW = '2026-11-04T08:00:00.000Z';
function lockedPlan() {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '13-stopped-drawing-since.json'), 'utf8'));
  p.id = PLAN_ID; p.planDetails.name = 'Pat’s linkers'; p.isActive = true;
  return p;
}
const stored = async (page) => (await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), GUEST_KEY)).find((p) => p.id === PLAN_ID);
const MIX = ['equityMin', 'bondMin', 'cashTarget', 'diversifierStart', 'subAsset', 'diversifiers', 'allocMode', 'equityGlideEnabled', 'glideEndgame'];
const mixOf = (s) => Object.fromEntries(MIX.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));

test.describe('A locked plan\'s mix and way of drawing, changed without unlocking', () => {
  test('the mix, changed and changed back, then the way of drawing: each one logged write, the records untouched', async ({ page }) => {
    test.setTimeout(420_000);
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto(PROD + V7_PATH + '#/');
    await expect(page.locator('#app [data-screen]')).toBeVisible();
    const request = makeRequest({ planId: PLAN_ID, place: 'allocation', back: '#/plans', at: NOW });
    await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify([lockedPlan()]), OPEN_PLACE_KEY, request]);
    await page.goto(PROD + CLASSIC_PATH);
    await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
    await plannerDrawn(page);
    const planted = await stored(page);

    // the lock banner: "Change your mix…" stays live while the form is frozen
    const banner = page.locator('#ssLockBanner');
    await expect(banner).toContainText('This plan is locked', { timeout: 45_000 * CI_FACTOR });
    await expect(banner).toContainText('You can change the way of drawing');
    const mixBtn = banner.getByRole('button', { name: 'Change your mix…' });
    await expect(mixBtn).toBeEnabled();
    await mixBtn.click();
    const step = page.locator('#wayChangeBox');
    await expect(step.locator('h3')).toHaveText('Change your mix');
    await expect(step).toContainText('That is the plan as it is');
    await step.locator('input[name="wcLevel"][value="cautious"]').check();
    await expect(step).toContainText('Your mix becomes Cautious: 30% shares, 45% bonds, 25% cash.');
    await expect(step).toContainText('Your recorded months: every figure stays as you recorded it');
    await expect(step.locator('[data-wc-was]')).not.toContainText('Running the test', { timeout: 120_000 * CI_FACTOR });
    await expect(step.locator('[data-wc-now]')).not.toContainText('Running the test', { timeout: 120_000 * CI_FACTOR });
    await step.getByRole('button', { name: 'Change it' }).click();
    await expect(step.locator('[data-wc-done]')).toHaveText('Saved. From 4 November 2026, your mix is Cautious: 30% shares, 45% bonds, 25% cash.', { timeout: 120_000 * CI_FACTOR });

    let s = await stored(page);
    expect(s.strategyLog).toHaveLength(1);
    expect(s.strategyLog[0].was.mix).toEqual(mixOf(planted.stressTool.settings));
    const pot = MIX.slice(0, 4).reduce((t, k) => t + (+planted.stressTool.settings[k] || 0), 0);
    expect(s.stressTool.settings.equityMin / pot).toBeCloseTo(0.30, 2);
    expect(s.stressTool.settings.strategyId).toBe(planted.stressTool.settings.strategyId);
    expect(JSON.stringify(s.decisionTool.history)).toBe(JSON.stringify(planted.decisionTool.history));
    expect(JSON.stringify(s.decisionTool.settings)).toBe(JSON.stringify(planted.decisionTool.settings));
    expect(s.planDocument.lockedAt).toBe(planted.planDocument.lockedAt);
    expect(s.planDocument.changedAt).toBeTruthy();
    expect(s.planDocumentArchive.length).toBe((planted.planDocumentArchive || []).length + 1);

    // "Change it back": one more entry, the mix as it was
    await step.getByRole('button', { name: 'Change it back' }).click();
    await expect(step.locator('h3')).toHaveText('Change it back');
    await expect(step).toContainText('This puts back the plan as it was before the change on 4 November 2026.');
    await step.locator('#wcGo').click();
    await expect(step.locator('[data-wc-done]')).toContainText('Saved.', { timeout: 120_000 * CI_FACTOR });
    s = await stored(page);
    expect(s.strategyLog).toHaveLength(2);
    expect(mixOf(s.stressTool.settings)).toEqual(mixOf(planted.stressTool.settings));
    expect(JSON.stringify(s.decisionTool.history)).toBe(JSON.stringify(planted.decisionTool.history));
    await step.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('#wayChangeStep')).toHaveCount(0);

    // a way's own page: the same step, for the way of drawing
    await page.evaluate(() => switchToTab('strategies'));
    await page.evaluate(() => showStrategyPage('pots-and-valves'));
    await page.getByRole('button', { name: 'Use this as my plan\'s strategy' }).click();
    await expect(step.locator('h3')).toHaveText('Change the way of drawing');
    await expect(step).toContainText('The way of drawing becomes Pots & Valves. It is Full index-linked gilt ladder now.');
    await expect(step.locator('[data-wc-now]')).not.toContainText('Running the test', { timeout: 120_000 * CI_FACTOR });
    await step.getByRole('button', { name: 'Change it' }).click();
    await expect(step.locator('[data-wc-done]')).toHaveText('Saved. From 4 November 2026, the plan draws by Pots & Valves.', { timeout: 120_000 * CI_FACTOR });
    s = await stored(page);
    expect(s.strategyLog).toHaveLength(3);
    expect(s.stressTool.settings.strategyId).toBe('pots-and-valves');
    expect(s.strategy.id).toBe('pots-and-valves');
    expect(JSON.stringify(s.decisionTool.history)).toBe(JSON.stringify(planted.decisionTool.history));
    expect(s.decisionTool.settings.lockedAt).toBe(planted.decisionTool.settings.lockedAt);
    await step.getByRole('button', { name: 'Close' }).click();

    // the plan document: the changes, newest first
    await page.evaluate(() => openPlanDocument());
    const list = page.locator('[data-way-change-list] li');
    await expect(list).toHaveCount(3, { timeout: 45_000 * CI_FACTOR });
    await expect(list.nth(0)).toHaveText('4 November 2026: the way of drawing changed from Full index-linked gilt ladder to Pots & Valves.');
    await expect(list.nth(1)).toContainText('4 November 2026: your mix went back from Cautious');
  });
});
