/**
 * J31 (7.26.0): a plan that starts drawing starts from what you hold, signed in, at desktop-1440 and phone-390, against the
 * local emulators. Alex (made up) typed a small pension (£40,000) when young, kept a saving record every year after
 * (£412,000 in the pension and £25,000 in an ISA by November 2026) and has stopped work; the plan is not locked. The plan is
 * put into the store as the planner writes it (e2e/fixtures/starts-from-held/alex.json, brought up to date as the page
 * brings it), not made on the screen.
 *   - the Review: "Your figures are what you hold, from your record for November 2026: £437,000 in all.", its test runs on
 *     them, and it never says the plan's own starting figures;
 *   - the Stress tester's starting balances are the same pots (£288,400 · £82,400 · £41,200), with where they came from;
 *   - "Lock plan & create the plan document": the document says "Priced on £412,000, from your record for November 2026."
 *     and the plan stored in the account carries those pots, and where they came from, in its document.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, CLASSIC_PATH, PROD, REPO } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openAt, signIn } from './journeys.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-12-12T10:00:00.000Z';
const alex = () => ({ ...JSON.parse(readFileSync(join(REPO, 'e2e', 'fixtures', 'starts-from-held', 'alex.json'), 'utf8')), isActive: true });
const OLD = /these are the plan's own starting figures/;

test.beforeEach(async () => { await clearEmulators(); });

test('a plan that has stopped and is not locked: the Review, the Stress tester and the lock start from the November record', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { uid } = await makeAccount(ALEX);
  await putPlan(uid, alex(), { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(NOW));
  await openAt(page, '#/account');
  await signIn(page, ALEX);
  await expect(page.getByTestId('account.signIn')).toHaveCount(0, { timeout: 30_000 });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp:not(.hidden)')).toBeVisible({ timeout: 45_000 });
  const wide = page.viewportSize().width >= 900;

  // the Review: what Alex holds, where it came from, and its test on it
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
  const review = page.locator('#reviewBody');
  const where = review.locator('section[data-rv="where"]');
  await expect(where).toBeVisible({ timeout: 30_000 });
  await expect(where.locator('[data-rv-figures]')).toHaveText('Your figures are what you hold, from your record for November 2026: £437,000 in all.');
  await expect(where).toContainText('£412,000');
  await expect(where).toContainText('£25,000');
  await expect(review.locator('section[data-rv="lasts"]')).toContainText('from your record for November 2026', { timeout: 180_000 });
  expect(await review.innerText()).not.toMatch(OLD);

  // the Stress tester: the same pots, where they came from
  await page.evaluate(() => window.switchToTab('stress'));
  await page.locator('.sub-tab[data-stresstab="montecarlo"]').click();
  // (7.29.0) a plan drawing is tested from today: what is held, from the November record, in the shared words
  await expect(page.locator('#mcStartSummary')).toContainText('Tested from today’s figures: the pension from what you hold, from your record for November 2026', { timeout: 60_000 });
  await expect(page.locator('#mcStartSummary')).toContainText('Starting balances are from what you hold, from your record for November 2026, split as your Settings are: Equity £288,400 · Bond £82,400 · Cash £41,200.');

  // the lock: priced on the figure, written into the plan
  await page.locator('.sub-tab[data-stresstab="stresssettings"]').click();
  await expect(page.locator('#ssAllocAmounts [data-pots-from]')).toHaveText('This is what you hold, from your record for November 2026.', { timeout: 30_000 });
  await page.locator('#ssLockBtn').click();
  await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
  await expect(page.locator('.pd-where')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('[data-priced-from]')).toHaveText('Priced on £412,000, from your record for November 2026.');
  await expect.poll(async () => { const p = (await plansOf(uid)).find((x) => x.id === alex().id); return p && p.planDocument && p.planDocument.pots; }, { timeout: 30_000 })
    .toMatchObject({ sipp: 412000, isa: 25000, from: 'saving', asOf: '2026-11' });
  const stored = (await plansOf(uid)).find((x) => x.id === alex().id);
  expect(stored.decisionTool.settings.locked).toBe(true);
  const st = stored.stressTool.settings;
  expect([st.equityMin, st.bondMin, st.cashTarget, st.isaBalance]).toEqual([288400, 82400, 41200, 25000]);
  expect('potsFrom' in st).toBe(false);
  expect(errors).toEqual([]);
});
