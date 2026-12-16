/**
 * J32 (7.26.1): a saver on a gilt ladder whose middle pot at the stop cannot buy it, signed in, at desktop-1440 and phone-390,
 * against the local emulators. Sam (made up, 45, still saving) kept a plan from a quick answer and moved it to the full
 * index-linked gilt ladder (e2e/fixtures/bought-way-saver/sam.json). The plan is put into the store as the planner writes it.
 *   - the Stress tester's result: once, the line that in the middle case the pots when work stops do not buy this way and in
 *     how many futures they do, a count above none and below all.
 * (Until 7.32.0 the retired question pages' "Does it last?" said the same count first; the planner's own result is kept.)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, CLASSIC_PATH, PROD, REPO } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, SAM } from './emulator.js';
import { signIn } from './journeys.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-09-30T10:00:00.000Z';
const sam = () => ({ ...JSON.parse(readFileSync(join(REPO, 'e2e', 'fixtures', 'bought-way-saver', 'sam.json'), 'utf8')), isActive: true });
const MIDDLE = /^In the middle case your pots when work stops are not enough to buy this way of drawing; in ([\d,]+) of ([\d,]+) futures they are\.$/;
const countOf = async (loc) => { const m = MIDDLE.exec((await loc.innerText()).trim()); expect(m, 'the line says how many futures buy it').not.toBeNull(); return { buys: +m[1].replace(/,/g, ''), n: +m[2].replace(/,/g, '') }; };

test.beforeEach(async () => { await clearEmulators(); });

test('a saver on a gilt ladder whose middle pot cannot buy it: the Stress tester gives the count, said once', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { uid } = await makeAccount(SAM);
  await putPlan(uid, sam(), { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, SAM);

  // the Stress tester
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp:not(.hidden)')).toBeVisible({ timeout: 45_000 });
  await page.evaluate(() => window.switchToTab('stress'));
  await page.locator('.sub-tab[data-stresstab="montecarlo"]').click();
  await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
  const card = page.locator('#stress-content .card').filter({ has: page.locator('[data-result-heroes]') }).first();
  await expect(card).toBeVisible({ timeout: 180_000 });
  await expect(card.locator('[data-line="middleNoBuy"]')).toHaveCount(1);
  const count = await countOf(card.locator('[data-line="middleNoBuy"]'));
  expect(count.buys).toBeGreaterThan(0);
  expect(count.buys).toBeLessThan(count.n);
  expect(errors).toEqual([]);
});
