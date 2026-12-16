/**
 * The planner opens a saver on their own page, and has a door for them, without an account, on the PUBLISHED build. Kept
 * from the question pages' "What you pay in" spec when those pages were retired: the planner's half. Firebase is never reached.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, CLASSIC_PATH, plant } from './helpers/app.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';

/**
 * The planner's own page for a saver (research/saving-enough-and-check-in.md 4.6, release step R2): it opens a saver on
 * their stage's first lead (still saving and locked while saving: the Saving tab) and every other plan on Month
 * by month (the Decision tool), as before; and its setup wizard has a door for someone still saving that lands on the
 * Saving tab. Fictional plans only, kept in this window.
 * 7.10.0: one clock — the move window (3 years until the person chooses 1 to 5) places a saver. Alex (10) stops
 * in January 2030; with a four-year window chosen the window is open from January 2026, whatever day this runs.
 * 7.11.0: a plan in its move window (its phase Moving, as the plan home reads it) opens on Transition, where moving what you
 * hold is done (was the Stress tester).
 */
test.describe('the planner opens a saver on their own page, and has a door for them', () => {
  const fixture = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
  const unlocked = (p) => { delete p.planDocument; delete p.journey; p.decisionTool.settings = { ...p.decisionTool.settings, locked: false }; return p; };
  /** Alex, 30, stopping at 67 (fictional): ages typed only on the Saving tab. */
  const agesOnly = (p) => { p.accumulationTool = { settings: { currentAge: 30, retirementAge: 67, salary: 31000, potNow: 9000, netMonthly: 100, schemeType: 'ras', employerMonthly: 93, escalationPct: 0, isaMonthly: 0 } }; return p; };
  const CASES = [
    ['locked while saving', () => fixture('05-saver-committed'), 'accumulation'],
    ['still saving, unlocked', () => unlocked(fixture('05-saver-committed')), 'accumulation'],
    ['ages only on the Saving tab', () => agesOnly(fixture('01-fresh-default')), 'accumulation'],
    // 7.12.0 (the first screen by stage): a plan in its move window and not locked opens on the Stress tester, where the
    // plan is set before it is locked; a retired draft on the Stress tester; a plan with no figures on its settings
    ['inside the move window (four years chosen), not locked', () => { const p = fixture('10-couple-b'); p.phases = { of: p.createdAt, moving: { window: { years: 4, at: '2026-09-01T12:00:00.000Z' } } }; return p; }, 'stress'],
    ['retired, locked and recording', () => fixture('04-buckets-running'), 'decision'],
    ['a retired draft', () => fixture('02-pnv-draft'), 'stress'],
    ['no age and no figures at all', () => fixture('01-fresh-default'), 'stress']
  ];
  test('each plan opens on the tab its stage leads with; a plan in its move window opens on Transition', async ({ page, watch }) => {
    test.setTimeout(300_000);
    for (const [name, make, tab] of CASES) {
      await test.step(`${name}: ${tab}`, async () => {
        const plan = make();
        plan.isActive = true;
        delete plan.household;
        await page.clock.setFixedTime(new Date(FIXED_NOW));
        await plant(page, { session: { [GUEST_KEY]: JSON.stringify([plan]) } });
        await page.goto(PROD + CLASSIC_PATH);
        await page.locator('#landingTryGuest').click();
        await expect(page.locator('#mainApp')).toBeVisible({ timeout: 30_000 });
        await expect(page.locator(`#${tab}-content`)).toHaveClass(/\bactive\b/, { timeout: 30_000 });
        await expect(page.locator('nav.tabs .tab.active')).toHaveAttribute('data-tab', tab);
        // the tab was pressed, so its own loader filled it (the Accumulation ages are in its boxes)
        if (name === 'ages only on the Saving tab') await expect(page.locator('#acAge')).toHaveValue('30');
      });
    }
  });
  test('the setup wizard\'s door for someone still saving lands on the Saving tab', async ({ page, watch }) => {
    test.setTimeout(120_000);
    await page.clock.setFixedTime(new Date(FIXED_NOW));
    await page.goto(PROD + CLASSIC_PATH);
    await page.locator('#landingTryGuest').click();
    await page.locator('#wizCurrentAge').fill('30');
    await page.locator('#wizRetireAge').fill('67');
    await page.locator('[data-action="to-router"]').click();
    const door = page.locator('[data-action="start-accumulation"]');
    await expect(door).toContainText('I\'m still saving: am I paying in enough?');
    await door.click();
    await expect(page.locator('#mainApp')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#accumulation-content')).toHaveClass(/\bactive\b/, { timeout: 30_000 });
    await expect(page.locator('nav.tabs .tab.active')).toHaveAttribute('data-tab', 'accumulation');
  });
});
