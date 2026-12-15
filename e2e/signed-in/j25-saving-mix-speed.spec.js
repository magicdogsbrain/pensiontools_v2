/**
 * J25: the Saving tab's "Your mix: speed and risk" and "How much risk for how long" (7.22.0), signed in, against the local
 * emulators with the real firestore.rules. A saver made up from the corpus (05, "Sam"), unlocked, saving at the adventurous
 * level. The full view's Saving tab: the table worked, the path changed to five years and the table worked again, the grid
 * worked; the Stress tester says where the grid is. Looking writes nothing: the stored plan is as it was, byte for byte.
 * Then "Save in this mix" on another level and "Go back": the stored level moves and the plan's choices come back as they were.
 */
import { readFileSync } from 'node:fs';
import { test, expect, plannerDrawn } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-11-04T08:00:00.000Z';
const ID = 'MixSpeedSam01';
function saver() {
  const p = JSON.parse(readFileSync(new URL('../../tests/fixtures/plans/05-saver-committed.json', import.meta.url), 'utf8'));
  p.id = ID; p.planDetails.name = 'Sam'; p.isActive = true;
  delete p.household;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.settings.lockedPosition;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey;
  p.phases = { saving: { strategy: { level: 'adventurous', endTarget: 'drawdown', at: '2026-09-01T12:00:00.000Z' } } };
  return p;
}
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
const storedOf = async (uid) => canon((await plansOf(uid)).find((p) => p.id === ID));
const busy = (text) => /Not worked out yet|Working…/.test(text);

test.beforeEach(async () => { await clearEmulators(); });

test('the mix table, another path and the grid on the Saving tab write nothing', async ({ page }) => {
  test.setTimeout(1_200_000);
  const { uid } = await makeAccount(ALEX);
  await putPlan(uid, saver(), { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  const before = await storedOf(uid);

  await openFull(page);
  await closeNews(page);
  await plannerDrawn(page);
  await page.evaluate(() => window.switchToTab('accumulation'));
  await expect(page.locator('[data-testid="msRun"]')).toBeVisible({ timeout: 60_000 });
  const table = page.locator('[data-testid="mixSpeedTable"]');
  await expect(table.locator('tbody tr')).toHaveCount(4);

  await page.locator('[data-testid="msRun"]').click();
  await expect.poll(async () => busy(await table.innerText()), { timeout: 600_000, intervals: [2000] }).toBe(false);
  await expect(table.locator('tr[data-own="1"]')).toHaveAttribute('data-row', 'adventurous');
  const first = await table.innerText();

  await page.locator('[data-testid="msPath"]').selectOption('5');
  await expect(table).toContainText(/Working…|Not worked out yet/, { timeout: 30_000 });
  await expect.poll(async () => busy(await table.innerText()), { timeout: 600_000, intervals: [2000] }).toBe(false);
  expect(await table.innerText()).not.toBe(first);

  await page.locator('[data-testid="riskRun-saving"]').click();
  const grid = page.locator('#riskGrid-saving [data-testid="riskGrid"]');
  await expect(grid).toBeVisible({ timeout: 120_000 });
  await expect.poll(async () => busy(await grid.innerText()), { timeout: 300_000, intervals: [1000] }).toBe(false);
  await expect(grid.locator('td[data-own="1"]')).toHaveCount(1);

  await page.evaluate(() => window.switchToTab('stress'));
  await expect(page.locator('#riskLengthStress [data-testid="riskElsewhere"]')).toBeVisible({ timeout: 60_000 });

  expect(await storedOf(uid), 'looking writes nothing').toBe(before);

  // "Save in this mix" and "Go back", signed in: the level moves in the stored plan and comes back as it was
  await page.evaluate(() => window.switchToTab('accumulation'));
  await page.locator('[data-testid="msSave-cautious"]').click();
  await expect(page.locator('[data-testid="mixSpeedTable"] tr[data-own="1"]')).toHaveAttribute('data-row', 'cautious', { timeout: 60_000 });
  expect((await plansOf(uid)).find((p) => p.id === ID).phases.saving.strategy.level).toBe('cautious');
  await page.locator('[data-testid="msBack"]').click();
  await expect(page.locator('[data-testid="mixSpeedTable"] tr[data-own="1"]')).toHaveAttribute('data-row', 'adventurous', { timeout: 60_000 });
  expect(canon((await plansOf(uid)).find((p) => p.id === ID).phases), 'Go back puts the choices back').toBe(canon(saver().phases));
});
