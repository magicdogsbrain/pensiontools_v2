/**
 * J26: the Tools tab (7.23.0), signed in, against the local emulators with the real firestore.rules. Someone drawing (corpus
 * plan 02, "Pat", fictional, Pots & Valves) opens Tools, tests a made-up annuity quote in the plan, prices a made-up gilt
 * ladder and tests it, and opens Kinds of investment. Working the tools writes nothing: the stored plan is as it was, byte
 * for byte.
 */
import { readFileSync } from 'node:fs';
import { test, expect, plannerDrawn } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-11-04T08:00:00.000Z';
const ID = 'ToolsPat01';
function drawing() {
  const p = JSON.parse(readFileSync(new URL('../../tests/fixtures/plans/02-pnv-draft.json', import.meta.url), 'utf8'));
  p.id = ID; p.planDetails = { ...(p.planDetails || {}), name: 'Pat' }; p.isActive = true;
  delete p.household;
  return p;
}
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
const storedOf = async (uid) => canon((await plansOf(uid)).find((p) => p.id === ID));

test.beforeEach(async () => { await clearEmulators(); });

test('someone drawing tests a quote, prices a ladder and reads the kinds of investment; nothing is written', async ({ page }) => {
  test.setTimeout(900_000);
  const { uid } = await makeAccount(ALEX);
  await putPlan(uid, drawing(), { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  const before = await storedOf(uid);

  await openFull(page);
  await closeNews(page);
  await plannerDrawn(page);
  await page.evaluate(() => window.switchToTab('tools'));
  const root = page.locator('#toolsPage [data-tools-root]');
  await expect(root.locator('[data-testid="toolsList"]')).toBeVisible({ timeout: 60_000 });

  await root.locator('details[data-tool="quote"] > summary').click();
  await root.locator('[data-quote-form] [name="cost"]').fill('120000');
  await root.locator('[data-quote-form] [name="annual"]').fill('7000');
  await root.locator('[data-testid="tools-quote-work"]').click();
  await expect(root.locator('[data-testid="tools-quote-facts"]')).toContainText('it pays £7,000 a year before tax');
  await expect(root.locator('[data-tools-plan="quote"] [data-testid="tools-sides"]')).toBeVisible({ timeout: 300_000 });

  await root.locator('details[data-tool="ladder"] > summary').click();
  await root.locator('[data-ladder-form] [name="amount"]').fill('9000');
  await root.locator('[data-testid="tools-ladder-work"]').click();
  await expect(root.locator('[data-testid="tools-ladder-priced"]')).toBeVisible();
  await expect(root.locator('[data-tools-plan="ladder"] [data-testid="tools-sides"]')).toBeVisible({ timeout: 300_000 });

  await root.locator('details[data-tool="kinds"] > summary').click();
  await expect(root.locator('[data-kind-class="bonds"]')).toBeVisible();

  expect(await storedOf(uid), 'working the tools writes nothing').toBe(before);
});
