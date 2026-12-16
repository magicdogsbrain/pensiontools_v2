/**
 * J33: "Download everything (JSON)" in the planner. Signed in, against the local emulators, with two fictional plans (the
 * parity fixtures' couple, Sam and Kim) and a settings document: the plan menu (the phone's menu on a phone) offers it, and
 * its press saves ONE file holding both plans and the settings, with no account identity in it. Nothing is written.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { PARITY_TODAY, fixtureNamed } from '../parity/fixtures/plans.js';
import { waitQuiet } from './journeys.js';
import { openFull, closeNews, signIn } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

test.beforeEach(async () => { await clearEmulators(); });

test('the plan menu offers "Download everything (JSON)": one file with both plans and the settings', async ({ page }) => {
  test.setTimeout(240_000);
  const { uid } = await makeAccount(ALEX);
  const put = fixtureNamed('couple').plans();
  for (const p of put) await putPlan(uid, { ...p, isActive: p.id === 'ParCoupleSam' }, { now: PARITY_TODAY });
  await putSettings(uid, { lastSeenVersion: VERSION });
  await page.clock.setFixedTime(new Date(PARITY_TODAY));
  await signIn(page, ALEX);
  await openFull(page);
  await waitQuiet(page);
  await closeNews(page);
  const before = JSON.stringify(await plansOf(uid));

  const phone = await page.locator('#mobileMenuBtn').isVisible();
  let control;
  if (phone) {
    await page.locator('#mobileMenuBtn').click();
    control = page.getByRole('button', { name: /Download everything \(JSON\)/ });
  } else {
    await page.locator('#scenarioActiveBtn').click();
    control = page.locator('#everythingExportBtn');
  }
  await expect(control).toBeVisible();
  await expect(control).toContainText('Download everything (JSON)');

  const download = page.waitForEvent('download');
  await control.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^pensiontools-everything-\d{4}-\d{2}-\d{2}\.json$/);
  const got = JSON.parse(readFileSync(await file.path(), 'utf8'));
  expect(got.app).toBe('PensionTools');
  expect(got.version).toBe(VERSION);
  expect(got.plans).toHaveLength(2);
  expect(got.plans.map((p) => p.id).sort()).toEqual(put.map((p) => p.id).sort());
  expect(got.profile && got.profile.lastSeenVersion).toBe(VERSION);
  expect(JSON.stringify(got)).not.toContain(uid);
  expect(JSON.stringify(await plansOf(uid)), 'downloading writes nothing').toBe(before);
});
