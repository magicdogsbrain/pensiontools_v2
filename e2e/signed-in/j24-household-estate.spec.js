/**
 * J24: "After you both" (7.21.0), signed in, against the local emulators with the real firestore.rules. Two linked plans made
 * up from the corpus's couple fixtures (09 and 10, "Alex" and "Sam"), on the planner's Household tab.
 *   - after the household check: what is typically left, and a rough inheritance tax figure at the second death
 *   - the boxes typed write nothing; "Keep these figures" writes household.estate on this plan and nothing else; neither
 *     plan's figures move
 *   - read again (a reload and the check) the tab shows the figures kept and the same tax table; "Clear the figures kept"
 *     removes the key, and still nothing else moves
 * (Until 7.32.0 the figures were kept on the retired question pages' Your household and read from the partner's page there.)
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-11-04T08:00:00.000Z';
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

/** The Household tab, its check run; done when "After you both" shows. */
async function checked(page) {
  await openFull(page);
  await closeNews(page);
  await page.evaluate(() => window.switchToTab('household'));
  await page.getByRole('button', { name: 'Run the household check' }).click();
  await expect(page.locator('#hhEstate')).toBeVisible({ timeout: 400_000 });
}

// a plan saved before the schema it is read with is brought up to date by its first save from the planner
// (FirestoreService.saveScenario writes it whole then, for any save): it gains its schema version and the two defaults it
// is read with anyway; no figure of either plan changes
const UPGRADE = ['schemaVersion', 'stressTool.settings.chargesPct', 'stressTool.settings.isaGrowth'];

test('"After you both": one write of household.estate on the Household tab, read again after a reload, cleared; neither plan moves', async ({ page }) => {
  test.setTimeout(900_000);
  const { uid } = await makeAccount(ALEX);
  const { a, b } = couple();
  await putPlan(uid, a, { now: NOW }); await putPlan(uid, b, { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  const before = await byId(uid);

  await checked(page);
  await page.locator('#hhEstMarried').selectOption('yes');
  await page.locator('#hhEstHome').fill('300,000');
  await page.locator('#hhEstHomeToChildren').selectOption('yes');
  await page.locator('#hhEstOther').fill('40,000');
  await page.locator('#hhEstSum').fill('100,000');
  await page.locator('#hhEstAtAge').fill('85');
  await expect(page.locator('#hhEstTyped')).toBeVisible();
  expect(await estateOf(uid, A_ID), 'typing writes nothing').toBe('null');
  await page.locator('#hhEstKeep').click();
  await expect(page.locator('#hhEstKept')).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => estateOf(uid, A_ID), { timeout: 30_000 }).toBe(JSON.stringify(KEPT));
  const kept = await byId(uid);
  for (const path of movedPaths(strip(kept[A_ID]), strip(before[A_ID]))) expect(UPGRADE, 'this plan: only the estate, ' + path).toContain(path);
  expect(movedPaths(strip(kept[B_ID]), strip(before[B_ID])), 'the partner\'s plan untouched').toEqual([]);

  // the figures after the check
  await expect(page.locator('#hhEstLeft')).toBeVisible();
  await expect(page.locator('#hhEstSumLine')).toContainText('leave at least £100,000 when both plans end');
  const taxRows = await page.locator('#hhEstTax tbody tr').allTextContents();
  expect(taxRows.length).toBeGreaterThan(0);
  expect(taxRows[0]).toContain('when Alex is 85');
  await expect(page.locator('[data-line="estate.married"]')).toBeVisible();

  // read again: the figures kept, the same tax table
  await page.reload();
  await checked(page);
  await expect(page.locator('#hhEstKept')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#hhEstHome')).toHaveValue('300000');
  expect(await page.locator('#hhEstTax tbody tr').allTextContents(), 'the same tax table after a reload').toEqual(taxRows);

  // cleared: nothing of the plan's own moves
  await page.locator('#hhEstClear').click();
  await expect(page.locator('#hhEstKept')).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => estateOf(uid, A_ID), { timeout: 30_000 }).toBe('null');
  const cleared = await byId(uid);
  for (const path of movedPaths(strip(cleared[A_ID]), strip(before[A_ID]))) expect(UPGRADE, 'this plan: ' + path).toContain(path);
  expect(movedPaths(strip(cleared[B_ID]), strip(before[B_ID])), 'the partner\'s plan untouched').toEqual([]);
});
