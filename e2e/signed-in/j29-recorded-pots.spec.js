/**
 * J29 (7.25.1): a locked plan with months recorded and no plan document is read from its latest record, signed in, at
 * desktop-1440 and phone-390, against the local emulators. Kim (66, made up) locked her plan with her first monthly record,
 * which writes no plan document, and has recorded September, October and November 2026. The plan is put into the store as
 * the planner writes it (brought up to date as the page brings it), not made on the screen.
 *   - the Review names the record's month: "Your figures are from your record for November 2026: £396,300 in all."
 *     (by hand: £268,000 + £80,100 + £17,400 = £365,500 in the pension, and the ISA as recorded, £30,800), its test runs
 *     "on your record for November 2026", and it never says "No pot has been recorded since the plan was locked";
 *   - This period on Monthly Entry says its test ran from those figures, in the same words.
 */
import { test, expect, CLASSIC_PATH, PROD } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, ALEX } from './emulator.js';
import { openAt, signIn } from './journeys.js';
import { getDefaultStressSettings } from '../../src/storage/stressDefaults.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-12-12T10:00:00.000Z';
const ID = 'KimRecorded29';
const rec = (date, equity, bond, cash, isaBalance) => ({ date, taxYear: '26/27', yearNum: 0, equity, bond, cash, total: equity + bond + cash, isaBalance, sipp: 1800, isa: 0, monthlyNet: 1650, monthlyTax: 150 });
const kim = () => ({
  id: ID, name: 'Kim’s plan', planDetails: { name: 'Kim’s plan' }, isActive: true,
  enabledTools: { stress: true, decision: true, budget: true }, createdAt: '2026-08-01T10:00:00.000Z', lastModified: '2026-11-30T10:00:00.000Z',
  stressTool: { settings: {
    ...getDefaultStressSettings(), configured: true, strategyId: 'pots-and-valves', currentAge: 66, currentAgeAsOf: '2026-12-01', shapeAgeNow: 66, retired: true, firstTaxYear: 2026,
    equityMin: 260000, bondMin: 80000, cashTarget: 20000, isaBalance: 30000, baseSalary: 26000, duration: 30, statePension: 11973, statePensionYear: 0
  } },
  decisionTool: { settings: { locked: true, lockedAt: '2026-09-15T10:00:00.000Z' }, history: [rec('2026-09', 262000, 79500, 19000, 30400), rec('2026-10', 255000, 79800, 18200, 30500), rec('2026-11', 268000, 80100, 17400, 30800)] },
  budgetTool: null
});
const OLD = /No pot has been recorded since the plan was locked/;

test.beforeEach(async () => { await clearEmulators(); });

test('a locked plan with no plan document and three months recorded: the Review and This period read November\'s record', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { uid } = await makeAccount(ALEX);
  const stored = await putPlan(uid, kim(), { now: NOW });
  expect(stored.planDocument).toBeUndefined();
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(NOW));
  await openAt(page, '#/account');
  await signIn(page, ALEX);
  await expect(page.getByTestId('account.signIn')).toHaveCount(0, { timeout: 30_000 });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp:not(.hidden)')).toBeVisible({ timeout: 45_000 });

  // the Review: where its figures are from, and its test from them
  const wide = page.viewportSize().width >= 900;
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
  const review = page.locator('#reviewBody');
  const where = review.locator('section[data-rv="where"]');
  await expect(where).toBeVisible({ timeout: 30_000 });
  await expect(where.locator('[data-rv-figures]')).toHaveText('Your figures are from your record for November 2026: £396,300 in all.');
  await expect(where).toContainText('£365,500');
  await expect(where).toContainText('£30,800');
  await expect(where.locator('[data-rv-band]')).toHaveCount(0);   // no plan document: no range to set them against
  await expect(review.locator('section[data-rv="lasts"]')).toContainText('on your record for November 2026', { timeout: 180_000 });
  expect(await review.innerText()).not.toMatch(OLD);

  // This period on Monthly Entry: the test ran from those figures
  await page.evaluate(() => window.switchToTab('decision'));
  const tp = page.locator('#thisPeriod');
  await expect(tp).toBeVisible({ timeout: 45_000 });
  await expect(tp.locator('[data-tp-figures]')).toHaveText('Your figures are from your record for November 2026: £396,300 in all.');
  await expect(tp.locator('[data-tp-lasts]')).toBeVisible({ timeout: 180_000 });
  await expect(tp.locator('[data-tp="stand"]')).toContainText('on your record for November 2026');
  expect(await tp.innerText()).not.toMatch(OLD);
  expect(errors).toEqual([]);
});
