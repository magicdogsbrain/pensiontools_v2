/**
 * J22: a locked plan's way of drawing changed without unlocking (7.19.0), signed in, against the local emulators with the
 * real firestore.rules. Fictional plan (the corpus's fixture 13: an index-linked gilt ladder, locked, months recorded).
 *   - a second page opens the plan first and is left as it is
 *   - the first page changes the way of drawing from a way's own page under Strategies: the stored plan has the new way,
 *     one log entry, the plan document written again and every record byte for byte as stored before
 *   - read again (a reload), the page says the new way
 *   - the second page, still holding the plan as it was, tries a change built on its old copy: the store refuses it, the page
 *     says so in words, and nothing stored moves
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';
import { WAY_CHANGE_WORDS } from '../../src/ui/wayChangeView.js';

const NOW = '2026-11-04T08:00:00.000Z';
const PLAN_ID = 'WayChangeSignedIn13';
function lockedPlan() {
  const p = JSON.parse(readFileSync(new URL('../../tests/fixtures/plans/13-stopped-drawing-since.json', import.meta.url), 'utf8'));
  p.id = PLAN_ID; p.planDetails.name = 'Alex’s linkers'; p.isActive = true;
  return p;
}
const storedOf = async (uid) => (await plansOf(uid)).find((p) => p.id === PLAN_ID);

async function openWayPage(page, id) {
  await page.evaluate(() => window.switchToTab('strategies'));
  await page.evaluate((x) => window.showStrategyPage(x), id);
  await page.getByRole('button', { name: 'Use this as my plan\'s strategy' }).first().click();
}

test.beforeEach(async () => { await clearEmulators(); });

test('the way of drawing changed on a locked plan: one logged write, the records untouched; a page holding the old plan is refused in words', async ({ page }) => {
  test.setTimeout(300_000);
  const { uid } = await makeAccount(ALEX);
  await putPlan(uid, lockedPlan(), { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  await openFull(page);
  await closeNews(page);
  const before = await storedOf(uid);

  // the second page: the plan as it is now, left open
  const other = await page.context().newPage();
  await other.clock.setFixedTime(new Date(NOW));
  await openFull(other);
  await closeNews(other);
  await expect.poll(() => other.evaluate(() => typeof window.openWayChange), { timeout: 45_000 }).toBe('function');

  // the first page changes the way of drawing
  await page.bringToFront();
  await openWayPage(page, 'pots-and-valves');
  const step = page.locator('#wayChangeBox');
  await expect(step.locator('h3')).toHaveText('Change the way of drawing');
  await expect(step).toContainText('The way of drawing becomes Pots & Valves. It is Full index-linked gilt ladder now.');
  await expect(step.locator('[data-wc-now]')).not.toContainText('Running the test', { timeout: 120_000 });
  await step.getByRole('button', { name: 'Change it' }).click();
  await expect(step.locator('[data-wc-done]')).toHaveText('Saved. From 4 November 2026, the plan draws by Pots & Valves.', { timeout: 120_000 });

  let s = await storedOf(uid);
  expect(s.stressTool.settings.strategyId).toBe('pots-and-valves');
  expect(s.strategy.id).toBe('pots-and-valves');
  expect(s.strategyLog).toHaveLength(1);
  expect(s.strategyLog[0].was.strategyId).toBe('full-il-gilt');
  expect(JSON.stringify(s.decisionTool.history)).toBe(JSON.stringify(before.decisionTool.history));
  expect(JSON.stringify(s.decisionTool.settings)).toBe(JSON.stringify(before.decisionTool.settings));
  expect(s.planDocument.lockedAt).toBe(before.planDocument.lockedAt);
  expect(s.planDocument.strategy.id).toBe('pots-and-valves');
  const afterChange = JSON.stringify(s);

  // read again: the same
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof window.openWayChange), { timeout: 45_000 }).toBe('function');
  await page.evaluate(() => window.openPlanDocument());
  await expect(page.locator('[data-way-change-list] li')).toHaveText(['4 November 2026: the way of drawing changed from Full index-linked gilt ladder to Pots & Valves.'], { timeout: 45_000 });

  // the page that still holds the plan as it was: a change built on its old copy is refused by the store, in words
  await other.bringToFront();
  await openWayPage(other, 'buckets-in-order');
  const oldStep = other.locator('#wayChangeBox');
  await expect(oldStep).toContainText('It is Full index-linked gilt ladder now.');
  await expect(oldStep.locator('[data-wc-now]')).not.toContainText('Running the test', { timeout: 120_000 });
  await oldStep.getByRole('button', { name: 'Change it' }).click();
  await expect(oldStep.locator('[data-wc-refused]')).toHaveText(WAY_CHANGE_WORDS.stale, { timeout: 60_000 });
  s = await storedOf(uid);
  expect(JSON.stringify(s)).toBe(afterChange);
});
