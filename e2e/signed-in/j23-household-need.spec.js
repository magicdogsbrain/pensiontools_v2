/**
 * J23: what the two of you need (7.20.0), signed in, against the local emulators with the real firestore.rules. Two linked
 * plans made up from the corpus's couple fixtures (09 and 10, "Alex" and "Sam").
 *   - the simple view's Your household: the need starts from what the two plans as written pay; a figure typed writes nothing;
 *     "Keep … as what you need" writes household.need on this plan and nothing else; neither plan's figures move
 *   - the check runs at the need: both columns pay it, and the year table's total is the headline's
 *   - read again (a reload) the page shows the figure kept and the same check; the full view's Household tab reads the same
 *     figure; "Clear the figure kept" clears it, and still nothing else moves
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openFull, closeNews, signIn, planPage } from '../scenarios/routes.js';
import { VERSION } from '../../src/constants.js';

const NOW = '2026-11-04T08:00:00.000Z';
const T = 'plan.household';
const A_ID = 'HhNeedAlex01', B_ID = 'HhNeedSam02';
function couple() {
  const read = (f) => JSON.parse(readFileSync(new URL(`../../tests/fixtures/plans/${f}.json`, import.meta.url), 'utf8'));
  const a = read('09-couple-a'), b = read('10-couple-b');
  a.id = A_ID; a.planDetails.name = 'Alex'; a.isActive = true; a.household = { partnerScenarioId: B_ID };
  b.id = B_ID; b.planDetails.name = 'Sam'; b.isActive = false; b.household = { partnerScenarioId: A_ID };
  const s = a.stressTool.settings; s.equityMin *= 4; s.bondMin *= 4; s.cashTarget *= 4; s.baseSalary = 70000;   // unequal pots, so who draws what applies
  return { a, b };
}
/** Text with every object's keys in order: the store hands a map back in its own order after a write. */
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
/** A stored plan without the household's need and the save stamps: what must not move. */
const rest = (p) => { const x = JSON.parse(JSON.stringify(p)); if (x.household) delete x.household.need; delete x.lastModified; delete x.updatedAt; return canon(x); };
/** The paths at which two stored plans differ (beyond the need and the stamps), for a readable failure. */
function movedPaths(x, y, at = '') {
  if (canon(x) === canon(y)) return [];
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return [at || '(root)'];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => movedPaths(x[k], y[k], at ? at + '.' + k : k));
}
const strip = (p) => JSON.parse(rest(p));
const byId = async (uid) => Object.fromEntries((await plansOf(uid)).map((p) => [p.id, p]));

test.beforeEach(async () => { await clearEmulators(); });

test('the need kept once for the two of you: one write of household.need, the check at it, the same after a reload and in the full view; neither plan moves', async ({ page }) => {
  test.setTimeout(900_000);
  const { uid } = await makeAccount(ALEX);
  const { a, b } = couple();
  await putPlan(uid, a, { now: NOW }); await putPlan(uid, b, { now: NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'simple' });
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);
  const before = await byId(uid);

  await planPage(page, A_ID, 'household');
  await expect(page.getByTestId(`${T}.need.start`)).toContainText('To start with it is what the two plans as written pay between them', { timeout: 60_000 });
  const box = page.getByTestId(`${T}.need.amount`);
  await box.fill('64,000');
  await expect(page.getByTestId(`${T}.need.typed`)).toContainText('£64,000');
  const typed = await byId(uid);
  expect(rest(typed[A_ID]) + JSON.stringify(typed[A_ID].household.need ?? null), 'typing writes nothing').toBe(rest(before[A_ID]) + 'null');
  await page.getByTestId(`${T}.need.keep`).click();
  await expect(page.getByTestId(`${T}.need.kept`)).toHaveText('Kept for the two of you: £64,000 a year after tax.', { timeout: 60_000 });
  await expect.poll(async () => JSON.stringify(((await byId(uid))[A_ID].household || {}).need ?? null), { timeout: 30_000 }).toBe(JSON.stringify({ amount: 64000, partnerScenarioId: B_ID }));
  const kept = await byId(uid);
  expect(movedPaths(strip(kept[A_ID]), strip(before[A_ID])), 'this plan: only the need').toEqual([]);
  expect(movedPaths(strip(kept[B_ID]), strip(before[B_ID])), 'the partner\'s plan untouched').toEqual([]);

  // the check at the need
  await page.getByTestId(`${T}.check`).click();
  await expect(page.getByTestId(`${T}.result`)).toBeVisible({ timeout: 400_000 });
  await expect(page.getByTestId(`${T}.counts`)).toContainText('It is for £64,000 a year after tax between you');
  const headline = await page.getByTestId(`${T}.split.headline`).textContent();
  const total = await page.locator(`[data-testid="${T}.split.years"] tr[data-year="total"] td[data-col="saving"]`).textContent();
  expect(headline).toContain('Drawing together saves ' + total + ' in tax');
  await expect(page.getByTestId(`${T}.split.baseline`)).toContainText('£64,000 a year, both ways');

  // read again: the figure kept, the same check
  await page.reload();
  await expect(page.getByTestId(`${T}.need.kept`)).toHaveText('Kept for the two of you: £64,000 a year after tax.', { timeout: 60_000 });
  await expect(page.getByTestId(`${T}.need.amount`)).toHaveValue('64000');
  await page.getByTestId(`${T}.check`).click();
  await expect(page.getByTestId(`${T}.result`)).toBeVisible({ timeout: 400_000 });
  await expect(page.getByTestId(`${T}.split.headline`)).toHaveText(headline);

  // the partner's page reads the same figure, kept on Alex's plan
  await planPage(page, B_ID, 'household');
  await expect(page.getByTestId(`${T}.need.kept`)).toHaveText('Kept for the two of you: £64,000 a year after tax.', { timeout: 60_000 });

  // the full view's Household tab reads it too
  await openFull(page);
  await closeNews(page);
  await page.evaluate(() => window.switchToTab('household'));
  await expect(page.locator('#hhNeedKept')).toHaveText('Kept for the two of you: £64,000 a year after tax.', { timeout: 60_000 });
  await expect(page.locator('#hhNeedAmount')).toHaveValue('64000');

  // cleared from the full view: nothing of the plan's own moves. (A plan saved before the schema it is read with is brought up
  // to date by its first save from the full view — FirestoreService.saveScenario writes it whole then, for any save — so this
  // fixture gains its schema version and the two defaults it is read with anyway; no figure of either plan changes.)
  const UPGRADE = ['schemaVersion', 'stressTool.settings.chargesPct', 'stressTool.settings.isaGrowth'];
  await page.locator('#hhNeedClear').click();
  await expect(page.locator('#hhNeedKept')).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(async () => JSON.stringify(((await byId(uid))[A_ID].household || {}).need ?? null), { timeout: 30_000 }).toBe('null');
  const cleared = await byId(uid);
  for (const path of movedPaths(strip(cleared[A_ID]), strip(before[A_ID]))) expect(UPGRADE, 'this plan: ' + path).toContain(path);
  expect(movedPaths(strip(cleared[B_ID]), strip(before[B_ID])), 'the partner\'s plan untouched').toEqual([]);
});
