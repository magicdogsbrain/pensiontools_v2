/**
 * The Moving tab (7.17.0), without an account, on the PUBLISHED build: the "Start moving … before you stop" box saves, the
 * facts before you stop keep their ticks, and the ways to cover the years before the pension opens each answer.
 *
 * Corpus plan 05 (a saver, fictional), unlocked, saving at the adventurous level, so the mix while saving differs from the mix the plan
 * draws on. Never chosen, the move starts ten years before the stop; "Test the three" gives the chance for "half as many
 * years before" (five). Choosing 5 in the box then: the saved words, `phases.moving.window.years` 5 on the stored plan, the
 * path's table drawn again, and the Saving tab's "What are my chances?" the same chance as that row. Until the 7.17.0 fix
 * round the box's handler could not be read (`+this.value`), so nothing was saved.
 *
 * The same plan stopping at 52 has years before its pension opens: with a part-time pay typed, "Try the ways" gives five rows.
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, V7_PATH, CLASSIC_PATH, plannerDrawn } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const PLAN_ID = 'MovePlan01';

function plan({ stopAt = null } = {}) {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '05-saver-committed.json'), 'utf8'));
  p.id = PLAN_ID;
  p.planDetails.name = 'Sam’s plan';
  p.isActive = true;
  delete p.household;
  // unlocked: the plan as it is planned, not yet committed (a locked plan keeps "Start moving" as it is)
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.settings.lockedPosition;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey;
  p.phases = { saving: { strategy: { level: 'adventurous', endTarget: 'drawdown', at: '2026-09-01T12:00:00.000Z' } } };
  if (stopAt) { p.stressTool.settings.retireAge = stopAt; if (p.accumulationTool && p.accumulationTool.settings) p.accumulationTool.settings.retirementAge = stopAt; }
  return p;
}
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, PLAN_ID]);

async function openMoving(page, planted) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: PLAN_ID, place: 'move', back: '#/plans', at: FIXED_NOW });
  await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify([planted]), OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
  await page.evaluate(() => { try { window.setView && window.setView('full'); } catch { /* one view */ } });
  await page.evaluate(() => switchToTab('transition'));
  await expect(page.locator('#transitionPage [data-testid="mvWindow"]')).toBeVisible({ timeout: 60_000 });
}
const done = (page, sel) => expect(page.locator(sel + ' .loading')).toHaveCount(0, { timeout: 240_000 });
/** "(39.3%)" at the end of a line: the percentage said. */
const pctOf = (text) => { const m = /(\d+(?:\.\d+)?)%/.exec(text || ''); return m ? m[1] : null; };

test.describe('The Moving tab, without an account', () => {
  test('"Start moving" saves; the four numbers then read it; the facts keep their ticks', async ({ page }) => {
    test.setTimeout(600_000);
    await openMoving(page, plan());
    await expect(page.locator('#mvWindow')).toHaveValue('10');

    // the three paths, never chosen: the half-as-many-years row is five years
    await page.locator('[data-testid="mvCompareRun"]').click();
    await done(page, '#mvCompareResult');
    const half = page.locator('#mvCompareResult li', { hasText: 'Starting half as many years before: 5 years' });
    await expect(half).toHaveCount(1, { timeout: 240_000 });
    const halfPct = pctOf(await half.innerText());
    expect(halfPct).not.toBeNull();
    const pathBefore = await page.locator('#mvPath').innerText();

    // choose 5: saved, said, stored, the path drawn again
    await page.locator('#mvWindow').selectOption('5');
    await expect(page.locator('body')).toContainText('Saved: start moving 5 years before you stop.', { timeout: 30_000 });
    await expect.poll(async () => { const p = await storedPlan(page); return p.phases && p.phases.moving && p.phases.moving.window && p.phases.moving.window.years; }, { timeout: 30_000 }).toBe(5);
    await expect(page.locator('#mvWindow')).toHaveValue('5', { timeout: 30_000 });
    await expect.poll(async () => page.locator('#mvPath').innerText(), { timeout: 30_000 }).not.toBe(pathBefore);

    // the Saving tab's "What are my chances?": the same chance as the five-year row
    await page.evaluate(() => switchToTab('accumulation'));
    await page.locator('[data-testid="fnAsk-chance"]').check({ timeout: 60_000 });
    await page.locator('[data-testid="fnWork"]').click();
    await expect(page.locator('#fnResult')).toContainText('The chance at these figures:', { timeout: 300_000 });
    const chance = /The chance at these figures: (\d+(?:\.\d+)?)%/.exec(await page.locator('#fnResult').innerText());
    expect(chance && chance[1]).toBe(halfPct);

    // the facts before you stop: tick one, put one away; both kept, and so after the page is drawn again
    await page.evaluate(() => switchToTab('transition'));
    await expect(page.locator('[data-testid^="bsTick-"]').first()).toBeVisible({ timeout: 60_000 });
    const ids = await page.locator('[data-testid^="bsTick-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice('bsTick-'.length)));
    expect(ids.length).toBeGreaterThan(1);
    const [ticked, gone] = ids;
    await page.locator('[data-testid="bsTick-' + ticked + '"]').check();
    await expect.poll(async () => { const p = await storedPlan(page); return !!(p.transition && p.transition.beforeStop && p.transition.beforeStop[ticked] && p.transition.beforeStop[ticked].ticked); }, { timeout: 30_000 }).toBe(true);
    await page.locator('[data-testid="bsGone-' + gone + '"]').click();
    await expect.poll(async () => { const p = await storedPlan(page); return !!(p.transition && p.transition.beforeStop && p.transition.beforeStop[gone] && p.transition.beforeStop[gone].gone); }, { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => switchToTab('accumulation'));
    await page.evaluate(() => switchToTab('transition'));
    await expect(page.locator('[data-testid="bsTick-' + ticked + '"]')).toBeChecked({ timeout: 60_000 });
    await expect(page.locator('[data-testid="bsTick-' + gone + '"]')).toHaveCount(0);
    const kept = await storedPlan(page);
    expect(kept.transition.beforeStop[ticked].ticked).toBeTruthy();
    expect(kept.transition.beforeStop[gone].gone).toBeTruthy();
    expect(kept.phases.moving.window.years).toBe(5);
  });

  test('a plan with years before its pension opens: with a part-time pay typed, "Try the ways" gives five rows', async ({ page }) => {
    test.setTimeout(600_000);
    await openMoving(page, plan({ stopAt: 52 }));
    await expect(page.locator('[data-testid="bwTry"]')).toBeVisible({ timeout: 60_000 });
    await page.locator('#bwPartTime').fill('15000');
    await page.locator('[data-testid="bwTry"]').click();
    await done(page, '#bwResult');
    await expect(page.locator('#bwResult [data-testid="bwRows"] li')).toHaveCount(5, { timeout: 300_000 });
    for (const li of await page.locator('#bwResult [data-testid="bwRows"] li').allInnerTexts()) expect(li).toMatch(/\(\d+(\.\d+)?%\)\.$|has no State Pension to move/);
    // trying never saves
    const p = await storedPlan(page);
    expect(p.stressTool.settings.retireAge).toBe(52);
    expect(p.phases.moving).toBeUndefined();
  });
});
