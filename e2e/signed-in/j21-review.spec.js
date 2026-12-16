/**
 * J21 (7.14.0): the Review, signed in, at desktop-1440 and phone-390, against the local emulators. A locked plan with six
 * months recorded (the corpus's "Buckets — three pots", fictional, held by the made-up Alex) opens the Review tab:
 *   - it starts from the last record: September 2026, £388,200 + £151,900 + £47,600 = £587,700 in the pension (by hand), and
 *     the ISA from What you hold, £25,040;
 *   - the move since August is split into what was taken and what the investments did, and the two add up to it:
 *     £587,700 − £594,100 = −£6,400 (August: £391,700 + £152,300 + £50,100 = £594,100);
 *   - its chance from today's figures is the one From here shows when opened from the Review's link;
 *   - Print or save as PDF and Copy as text are there; nothing is written to the account by reading it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, REPO, FIXED_NOW, CLASSIC_PATH, PROD } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX } from './emulator.js';
import { openAt, signIn } from './journeys.js';
import { VERSION } from '../../src/constants.js';

const ID = 'AlexReview21';
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = sortKeys(v[k]); return o; }, {}) : v);
const money = (t) => Number(String(t).replace(/[£,]/g, ''));
const pctOf = (t) => { const m = /That is ([\d.]+)% of the futures/.exec(String(t)); return m ? Number(m[1]) : null; };

function plan() {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '04-buckets-running.json'), 'utf8'));
  delete p.household;
  return { ...p, id: ID, planDetails: { ...p.planDetails, name: 'Alex’s plan' }, isActive: true };
}

test.beforeEach(async () => { await clearEmulators(); });

test('the Review of a locked plan with months recorded: its figures, the split of the move, the chance From here shows, nothing written', async ({ page }) => {
  test.setTimeout(300_000);
  const { uid } = await makeAccount(ALEX);
  await putPlan(uid, plan(), { now: FIXED_NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'full' });
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await openAt(page, '#/account');
  await signIn(page, ALEX);
  await expect(page.getByTestId('account.signIn')).toHaveCount(0, { timeout: 30_000 });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp:not(.hidden)')).toBeVisible({ timeout: 45_000 });
  const before = sortKeys((await plansOf(uid)).find((x) => x.id === ID));

  // the Review tab: the first tab on a wide screen, the first button of the bottom bar on a phone
  const wide = page.viewportSize().width >= 900;
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
  const review = page.locator('#reviewBody');
  await expect(review.locator('section[data-rv="where"]')).toBeVisible({ timeout: 30_000 });
  await expect(review.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Copy as text' })).toBeVisible();

  const where = await review.locator('section[data-rv="where"]').innerText();
  expect(where).toMatch(/your record for September 2026: £612,740 in all/);
  expect(where).toContain('£587,700');
  expect(where).toContain('£25,040');
  // (fix round) the line under the title names the strategy; what was taken this tax year is set against the months set out
  await expect(review.locator('.rv-head .hint')).toContainText('Buckets in order');
  // (7.32.0) the figure under its one label, "Income this tax year before tax", with what it is made of
  if (/recorded \d+ months?\./.test(where)) expect(where).toMatch(/Income this tax year before tax: £[\d,]+(?: \([^)]*\)|, all from your pots|, all of it other income)?, (the same as the months set out|£[\d,]+ (more|less) than the £[\d,]+ the months set out)\./);

  const changed = await review.locator('section[data-rv="changed"]').innerText();
  const fell = /your pension fell by £([\d,]+) \(£([\d,]+) to £([\d,]+)\)/.exec(changed);
  expect(fell && [money(fell[1]), money(fell[2]), money(fell[3])]).toEqual([6400, 594100, 587700]);
  const taken = /£([\d,]+) was taken out before tax/.exec(changed);
  const inv = /the investments (added|took away) £([\d,]+)/.exec(changed);
  expect(taken && inv).toBeTruthy();
  expect(-money(taken[1]) + (inv[1] === 'added' ? 1 : -1) * money(inv[2])).toBe(-6400);

  // the test from today: its sentence, then the same chance on From here, opened from the Review's own link
  await expect.poll(async () => pctOf(await review.locator('section[data-rv="lasts"]').innerText()), { timeout: 180_000 }).not.toBeNull();
  const rvChance = pctOf(await review.locator('section[data-rv="lasts"]').innerText());
  await review.getByRole('link', { name: /This test on its own page/ }).click();
  await expect.poll(async () => pctOf(await page.locator('#fromHereResults').innerText()), { timeout: 180_000 }).toBe(rvChance);
  await expect(page.locator('#fhIncomeMode')).toHaveValue('steps');

  // reading the Review and following its link wrote nothing to the plan
  const after = sortKeys((await plansOf(uid)).find((x) => x.id === ID));
  for (const k of ['stressTool', 'decisionTool', 'planDocument', 'holdings', 'strategy']) expect(JSON.stringify(after[k]), k).toBe(JSON.stringify(before[k]));
});
