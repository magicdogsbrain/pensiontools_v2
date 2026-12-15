/**
 * J30 (7.25.1): Save Settings with small pots, signed in, at desktop-1440 and phone-390, against the local emulators. Until
 * 7.25.1 the press stopped with a page error whenever shares, bonds and cash were each under £10,000 and not all zero (most
 * people starting to save): the question "These fund values look low" was called without its dialog. Jo (30, made up, saving
 * until 60) makes a plan in the full view's set-up, types £4,000 as the pension today and presses Save Settings: the page
 * asks whether the low figures are right, Jo says yes, and the settings are saved.
 */
import { test, expect, CLASSIC_PATH, PROD } from '../helpers/app.js';
import { clearEmulators, makeAccount, putSettings, plansOf, ALEX } from './emulator.js';
import { openAt, signIn } from './journeys.js';
import { VERSION } from '../../src/constants.js';

test.beforeEach(async () => { await clearEmulators(); });

test('a saver with £4,000 in all presses Save Settings, is asked whether the low figures are right, says yes, and the settings are saved', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { uid } = await makeAccount(ALEX);
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await openAt(page, '#/account');
  await signIn(page, ALEX);
  await expect(page.getByTestId('account.signIn')).toHaveCount(0, { timeout: 30_000 });

  await page.goto(PROD + CLASSIC_PATH);
  const wiz = page.locator('#setupWizard');
  await wiz.locator('#wizCurrentAge').fill('30');
  await wiz.locator('#wizRetireAge').fill('60');
  await wiz.getByRole('button', { name: 'Next' }).click();
  await wiz.locator('[data-action="start-stress"]').click();
  await expect(page.locator('#mainApp:not(.hidden)')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.switchToTab('stress'));
  await page.locator('.sub-tab[data-stresstab="stresssettings"]').click();
  await expect(page.locator('#stress-stresssettings')).toBeVisible();

  await page.locator('#ssPot').fill('4000');
  await page.locator('#ssSaveBtn').click();
  const ask = page.getByText(/These fund values look low/);
  await expect(ask).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByText(/Settings saved/).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => { const s = (await plansOf(uid))[0].stressTool.settings; return (+s.equityMin || 0) + (+s.bondMin || 0) + (+s.cashTarget || 0); }, { timeout: 15_000 }).toBe(4000);
  expect(errors).toEqual([]);
});
