/**
 * j31 · Lee, 64 · the Decision tool's figures agree with each other and say what they are (7.32.0)
 * (A signed-in journey on the scenario tests' helpers for making a plan on the screen: e2e/scenarios/made.js.)
 *
 * Lee is already drawing: a full index-linked gilt ladder bought from £420,000, three years paid from cash, the tax-free
 * part already taken, no ISA. On 10 September 2026 Lee makes the plan in the full view with £24,000 a year, changes it to
 * £26,000 a year before locking (an income change on a plan not locked yet), and locks it. September is recorded on
 * 28 September with £1,200 of other income in the tax-year set-up, October on 29 October; on 20 November Lee reads Monthly
 * Entry (November worked out, not saved), History, the plan document and the Review. Worked by hand:
 *   the income                 £26,000 a year before tax, the change made before the lock: the plan document's steps
 *                              and its years both say £26,000 (never £24,000 in one and £26,000 in the other)
 *   the ISA                    £0: the set-up proposes nothing from an ISA
 *   the pre-fill               on 29 October the form is filled in from September, the last month recorded
 *   one label, one figure      "From your pots this tax year" on History and "Income this tax year before tax" on the plan
 *                              document and the Review, each with one figure
 *
 * With PAGES_OUT set, the text of each page is written there (one file a page and a screen size) to be read by a person.
 */
import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountFor, made, plansOf } from '../scenarios/account.js';
import { at, signIn, fullPage, comeBack } from '../scenarios/routes.js';
import { fullViewDrawing, stressLadder, lockFromStressSettings, monthlyEntry, saveMonth } from '../scenarios/made.js';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const LEE = Object.freeze({ name: 'Lee', age: 64, pot: 420000, cashYears: 3, first: 24000, yearly: 26000, other: 1200 });

function keep(name, text) {
  const dir = process.env.PAGES_OUT;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${test.info().project.name.replace(/^(scenarios|signed-in)-/, '')}-${name}.txt`), String(text));
}

async function openAll(page) { await page.locator('details').evaluateAll((ds) => ds.forEach((d) => { d.open = true; })).catch(() => {}); }

test('j31 · Lee, 64, on a gilt ladder: each figure of what was taken has one label, and the set-up says what it counts', async ({ page, browser }) => {
  test.setTimeout(480_000);
  const me = await made(accountFor(LEE), { lastSeenVersion: VERSION });

  // 10 September: the plan made, its income changed before the lock, then locked
  await at(page, '2026-09-10T10:00:00.000Z');
  await signIn(page, me);
  await fullViewDrawing(page, { name: 'Lee', age: LEE.age });
  await stressLadder(page, { pension: LEE.pot, cashYears: LEE.cashYears, steps: [{ amount: LEE.first }], access: 'drawdown' });
  await stressLadder(page, { pension: LEE.pot, cashYears: LEE.cashYears, steps: [{ amount: LEE.yearly }], access: 'drawdown' });
  keep('stress-settings-before-lock', await page.locator('body').innerText());
  await lockFromStressSettings(page);
  await fullPage(page, 'plan document');
  await openAll(page);
  const doc = await page.locator('body').innerText();
  keep('plan-document-at-lock', doc);
  // item 9: the change made before the lock is the one the document holds, in its steps and its years alike
  expect(doc).toContain('£26,000');
  expect(doc).not.toMatch(/£24,000 a year/);
  await page.context().close().catch(() => {});

  // 28 September: September recorded; the tax-year set-up opens (other income £1,200)
  let p = await comeBack(browser, page, '2026-09-28T15:00:00.000Z');
  await signIn(p, me);
  const setUpSeen = await monthlyEntry(p, {
    month: '2026-09', pension: LEE.pot - 2000, isa: 0,
    setUp: async (q) => { const o = q.locator('#wizOther'); if (await o.isVisible().catch(() => false)) await o.fill(String(LEE.other)); }
  });
  keep('set-up-and-september', setUpSeen);
  // item 6: with ISA £0 nothing is proposed from an ISA
  expect(setUpSeen).not.toMatch(/ISA Top-up £[1-9]/);
  await saveMonth(p);
  await p.context().close();

  // 29 October: October recorded; the form says which month it was filled in from
  p = await comeBack(browser, page, '2026-10-29T15:00:00.000Z');
  await signIn(p, me);
  await fullPage(p, 'monthly entry');
  await p.locator('#entryMonth').fill('2026-10');
  await expect(p.getByText(/Filled in from September 2026, the last month recorded/).first()).toBeVisible({ timeout: 30_000 });
  const october = await monthlyEntry(p, { month: '2026-10', pension: LEE.pot - 4400, isa: 0 });
  keep('october', october);
  await saveMonth(p);
  await p.context().close();

  // 20 November: what Lee reads
  p = await comeBack(browser, page, '2026-11-20T10:00:00.000Z');
  await signIn(p, me);
  const nov = await monthlyEntry(p, { month: '2026-11', pension: LEE.pot - 6600, isa: 0 });
  keep('monthly-entry', nov);
  expect(nov).toContain('From your pension this tax year, before this month');
  expect(nov).not.toMatch(/Last month's figures/);
  await fullPage(p, 'history');
  await openAll(p);
  const history = await p.locator('body').innerText();
  keep('history', history);
  expect(history).not.toMatch(/\bTaken\b/);
  await fullPage(p, 'plan document');
  await openAll(p);
  // the document is drawn after the page opens (its where-am-I strip reads the months): read it once its income line is there
  await expect.poll(() => p.locator('body').innerText(), { timeout: 60_000 }).toMatch(/Income this tax year before tax: £/);
  const plan = await p.locator('body').innerText();
  keep('plan-document', plan);
  await fullPage(p, 'review');
  await expect(p.getByText(/Where you are now/).first()).toBeVisible({ timeout: 60_000 });
  await openAll(p);
  const review = await p.locator('body').innerText();
  keep('review', review);
  // one figure under each label, the same on the plan document and the Review
  const income = (t) => [...new Set([...t.matchAll(/Income this tax year before tax: (£[\d,]+)/g)].map((m) => m[1]))];
  expect(income(plan).length).toBe(1);
  expect(income(review)).toEqual(income(plan));
  expect(review).not.toMatch(/(^|\s)0%/);
  await p.context().close();
});

/**
 * Item 9's other route: Pat, 66, already drawing on a full gilt ladder, changes the income in the first step's own box (a month
 * after tax, as the step table takes it) on a plan not locked, presses Save, and locks. The plan document's steps and its
 * years both carry the changed figure: both tables are read against the figure the page says the step takes a year.
 */
test('j31 · Pat, 66: an income changed in the step box before the lock is the one the plan document holds, in its steps and its years', async ({ page }) => {
  test.setTimeout(300_000);
  const PAT = { name: 'Pat', age: 66 };
  const me = await made(accountFor(PAT), { lastSeenVersion: VERSION });
  await at(page, '2026-09-10T10:00:00.000Z');
  await signIn(page, me);
  await fullViewDrawing(page, { name: 'Pat', age: PAT.age });
  await stressLadder(page, { pension: 380000, cashYears: 2, steps: [{ amount: 22000 }], access: 'drawdown' });
  // the change: the first step's "£ a month after tax" box typed over, as a person types it, then Save Settings
  const box = page.locator('#incomeStepsEditor input[type=number]').nth(1);
  await box.fill('1850');
  await box.dispatchEvent('change');
  await page.locator('#ssSaveBtn').click();
  await expect(page.getByText(/Settings saved/).first()).toBeVisible({ timeout: 30_000 });
  // what the plan holds now: the step and the year by year worked from it, as stored
  const stored = async () => { const p = (await plansOf(me.uid)).find((x) => x.stressTool && x.stressTool.settings); const st = p ? p.stressTool.settings : {}; return { step: st.incomeSteps && st.incomeSteps[0] ? Math.round(+st.incomeSteps[0].amount) : null, year: Array.isArray(st.targetSchedule) ? Math.round(+st.targetSchedule[1]) : null }; };
  await expect.poll(async () => (await stored()).step, { timeout: 30_000 }).not.toBe(22000);
  const held = await stored();
  keep('pat-stored', JSON.stringify(held));
  expect(held.year, 'the step and the years worked from it are stored together').toBe(held.step);
  // the line under the shape is painted from the plan as saved: a person reads it once it says the new step
  await expect(page.getByText(/^First step: taken £[\d,]+ a year before tax/).first()).not.toContainText('£22,000', { timeout: 30_000 });
  const settings = await page.locator('body').innerText();
  keep('pat-stress-settings', settings);
  const said = /First step: taken £([\d,]+) a year before tax/.exec(settings);
  expect(said, 'the page says what the step takes a year').not.toBeNull();
  expect(Number(said[1].replace(/,/g, ''))).toBe(held.step);
  await lockFromStressSettings(page);
  await fullPage(page, 'plan document');
  await openAll(page);
  const doc = await page.locator('body').innerText();
  keep('pat-plan-document-at-lock', doc);
  const figure = '£' + said[1];
  // the steps table: from age 66, this figure a year before tax
  expect(doc).toMatch(new RegExp('66\\t2026/27\\t' + figure.replace(/[£,]/g, (c) => '\\' + c)));
  // the years: a whole year after the part first year says the same figure
  expect(doc).toMatch(new RegExp('1( cash year)?\\t2027/28\\t67\\t' + figure.replace(/[£,]/g, (c) => '\\' + c)));
  expect(doc).not.toContain('£22,000');
});
