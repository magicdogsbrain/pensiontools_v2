/**
 * J27: Saving together on the Household tab (7.24.0), signed in, against the local emulators with the real firestore.rules.
 * Two made-up linked plans (tests/fixtures/saving-together.json, "Alex" and "Sam"), both still saving. From the Saving tab
 * the line opens the section; the years show; each press (each alone and together, what would change it, what would be
 * enough) paints its figures from the engine worker. Nothing is written: both stored plans are as they were, byte for byte.
 */
import { readFileSync } from 'node:fs';
import { test, expect, plannerDrawn } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-12-14T09:00:00.000Z';
const PEOPLE = JSON.parse(readFileSync(new URL('../../tests/fixtures/saving-together.json', import.meta.url), 'utf8'));
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
const storedOf = async (uid) => canon((await plansOf(uid)).sort((x, y) => (x.id < y.id ? -1 : 1)));

test.beforeEach(async () => { await clearEmulators(); });

test('two savers linked: from the Saving tab to Saving together, every press works, nothing is written', async ({ page }) => {
  test.setTimeout(900_000);
  const { uid } = await makeAccount(ALEX);
  const [a, b] = PEOPLE.sameYear.map((p, i) => ({ ...JSON.parse(JSON.stringify(p)), isActive: i === 0 }));
  await putPlan(uid, a, { now: NOW }); await putPlan(uid, b, { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  const before = await storedOf(uid);

  await openFull(page);
  await closeNews(page);
  await plannerDrawn(page);
  await page.evaluate(() => window.switchToTab('accumulation'));
  const line = page.locator('#acOnTrack [data-testid="ac.together"]');
  await expect(line).toBeVisible({ timeout: 120_000 });
  await line.locator('[data-testid="ac.together.open"]').click();
  const section = page.locator('#hhTogether [data-testid="hhTogether"]');
  await expect(section).toBeVisible({ timeout: 60_000 });
  await expect(section.locator('[data-testid="hhTogetherYears"]')).toContainText('Alex stops work, at 62; Sam stops work, at 61');

  await section.locator('[data-testid="hhTogetherWork"]').click();
  await expect(section.locator('[data-testid="hhTogetherFigure"]')).toContainText('futures of 20', { timeout: 300_000 });
  await section.locator('[data-testid="hhTogetherChanges"]').click();
  await expect(section.locator('[data-testid="hhTogetherChangesTable"] [data-change="spendLess"]')).toBeVisible({ timeout: 300_000 });
  await section.locator('[data-testid="hhTogetherEnough"]').click();
  await expect(section.locator('[data-testid="hhTogetherEnoughText"]')).toBeVisible({ timeout: 300_000 });

  expect(await storedOf(uid), 'every press writes nothing').toBe(before);
});
