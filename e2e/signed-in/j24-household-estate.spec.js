/**
 * J24: "After you both" (7.21.0), signed in, against the local emulators with the real firestore.rules. Two linked plans made
 * up from the corpus's couple fixtures (09 and 10, "Alex" and "Sam").
 *   - the simple view's Your household: the boxes typed write nothing; "Keep these figures" writes household.estate on this
 *     plan and nothing else; neither plan's figures move
 *   - after the check: what is typically left, and a rough inheritance tax figure at the second death
 *   - the partner's page reads the figures kept on Alex's plan; the full view's Household tab reads them too and shows the
 *     same tax table; "Clear the figures kept" from the full view removes the key, and still nothing else moves
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn, planPage } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-11-04T08:00:00.000Z';
const T = 'plan.household';
const A_ID = 'HhEstateAlex01', B_ID = 'HhEstateSam02';
function couple() {
  const read = (f) => JSON.parse(readFileSync(new URL(`../../tests/fixtures/plans/${f}.json`, import.meta.url), 'utf8'));
  const a = read('09-couple-a'), b = read('10-couple-b');
  a.id = A_ID; a.planDetails.name = 'Alex'; a.isActive = true; a.household = { partnerScenarioId: B_ID };
  b.id = B_ID; b.planDetails.name = 'Sam'; b.isActive = false; b.household = { partnerScenarioId: A_ID };
  return { a, b };
}
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
/** A stored plan without the household's estate and the save stamps: what must not move. */
const rest = (p) => { const x = JSON.parse(JSON.stringify(p)); if (x.household) delete x.household.estate; delete x.lastModified; delete x.updatedAt; return canon(x); };
function movedPaths(x, y, at = '') {
  if (canon(x) === canon(y)) return [];
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return [at || '(root)'];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => movedPaths(x[k], y[k], at ? at + '.' + k : k));
}
const strip = (p) => JSON.parse(rest(p));
const byId = async (uid) => Object.fromEntries((await plansOf(uid)).map((p) => [p.id, p]));
const estateOf = async (uid, id) => JSON.stringify(((await byId(uid))[id].household || {}).estate ?? null);
const KEPT = { married: 'yes', home: 300000, homeToChildren: 'yes', other: 40000, sumToLeave: 100000, atAge: 85, partnerScenarioId: B_ID };

test.beforeEach(async () => { await clearEmulators(); });

test('"After you both": one write of household.estate, read from either plan and in the full view, cleared from the full view; neither plan moves', async ({ page }) => {
  test.setTimeout(900_000);
  const { uid } = await makeAccount(ALEX);
  const { a, b } = couple();
  await putPlan(uid, a, { now: NOW }); await putPlan(uid, b, { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'simple' });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  const before = await byId(uid);

  await planPage(page, A_ID, 'household');
  await expect(page.getByTestId(`${T}.estate`)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId(`${T}.estate.notRun`)).toBeVisible();
  await page.getByTestId(`${T}.estate.married.yes`).check();
  await page.getByTestId(`${T}.estate.home`).fill('300,000');
  await page.getByTestId(`${T}.estate.homeToChildren.yes`).check();
  await page.getByTestId(`${T}.estate.other`).fill('40,000');
  await page.getByTestId(`${T}.estate.sumToLeave`).fill('100,000');
  await page.getByTestId(`${T}.estate.atAge`).fill('85');
  await expect(page.getByTestId(`${T}.estate.typed`)).toBeVisible();
  expect(await estateOf(uid, A_ID), 'typing writes nothing').toBe('null');
  await page.getByTestId(`${T}.estate.keep`).click();
  await expect(page.getByTestId(`${T}.estate.kept`)).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => estateOf(uid, A_ID), { timeout: 30_000 }).toBe(JSON.stringify(KEPT));
  const kept = await byId(uid);
  expect(movedPaths(strip(kept[A_ID]), strip(before[A_ID])), 'this plan: only the estate').toEqual([]);
  expect(movedPaths(strip(kept[B_ID]), strip(before[B_ID])), 'the partner\'s plan untouched').toEqual([]);

  // the check: the figures
  await page.getByTestId(`${T}.check`).click();
  await expect(page.getByTestId(`${T}.result`)).toBeVisible({ timeout: 400_000 });
  await expect(page.getByTestId(`${T}.estate.left`)).toBeVisible();
  await expect(page.getByTestId(`${T}.estate.sum`)).toContainText('leave at least £100,000 when both plans end');
  const taxRows = await page.locator(`[data-testid="${T}.estate.tax"] tbody tr`).allTextContents();
  expect(taxRows.length).toBeGreaterThan(0);
  expect(taxRows[0]).toContain('when Alex is 85');
  await expect(page.locator('[data-line="estate.married"]')).toBeVisible();

  // the partner's page reads the figures kept on Alex's plan
  await planPage(page, B_ID, 'household');
  await expect(page.getByTestId(`${T}.estate.kept`)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId(`${T}.estate.home`)).toHaveValue('300000');

  // the full view's Household tab: the same figures, after its check
  await planPage(page, A_ID, 'household');
  await openFull(page);
  await closeNews(page);
  await page.evaluate(() => window.switchToTab('household'));
  await page.evaluate(() => window.runHouseholdCheck());
  await expect(page.locator('#hhEstKept')).toBeVisible({ timeout: 400_000 });
  await expect(page.locator('#hhEstHome')).toHaveValue('300000');
  const fullRows = await page.locator('#hhEstTax tbody tr').allTextContents();
  expect(fullRows, 'the full view\'s tax table is the simple view\'s').toEqual(taxRows);

  // cleared from the full view: nothing of the plan's own moves (the first save from the full view brings an old fixture up
  // to its schema, as J23 says; no figure of either plan changes)
  const UPGRADE = ['schemaVersion', 'stressTool.settings.chargesPct', 'stressTool.settings.isaGrowth'];
  await page.locator('#hhEstClear').click();
  await expect(page.locator('#hhEstKept')).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => estateOf(uid, A_ID), { timeout: 30_000 }).toBe('null');
  const cleared = await byId(uid);
  for (const path of movedPaths(strip(cleared[A_ID]), strip(before[A_ID]))) expect(UPGRADE, 'this plan: ' + path).toContain(path);
  expect(movedPaths(strip(cleared[B_ID]), strip(before[B_ID])), 'the partner\'s plan untouched').toEqual([]);
});
