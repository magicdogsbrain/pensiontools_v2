/**
 * J4 (7.3.0; research/v7/one-product-design.md "The route", 7.3.0; 7.10.0, spec-7100 §9): coming back to a plan being lived
 * on, signed in. A person with a locked drawing plan in the account (the corpus's Buckets plan, fictional: Alex), in
 * mid-October with September recorded and the tax year set up, opens the site and lands on the plan's HOME — not on a form,
 * whatever step they were last on. "Living on it.": October is the one thing due (what they hold is never a to-do since
 * 7.10.0). "Not now" on it is ONE write of the plan's `tasks` (the stamp untouched) and it stays put off in a second browser
 * context. October recorded on Month by month, the tool and the home both say nothing is due until 1 November. Reloaded, the
 * home reads the same, from the account; the plan's settings, its document and what it holds are byte-identical — only the
 * month and the put-off to-do were written. At desktop-1440 and phone-390, against the local emulators.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, REPO } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, ALEX, seededAs } from './emulator.js';
import { openAt, signIn, planAddress } from './journeys.js';
import { VERSION } from '../../src/constants.js';

const ID = 'AlexDrawing04';
const H = 'plan.home';
const M = 'plan.month';
/** Mid-October 2026: September is the latest month recorded, so October is due (a month is due from its own 1st). */
const MID_OCTOBER = '2026-10-15T09:00:00.000Z';
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = sortKeys(v[k]); return o; }, {}) : v);
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

/** The corpus's locked Buckets plan, living on it: records April to September 2026, 2026/27 set up, holdings from March. */
function drawingPlan() {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '04-buckets-running.json'), 'utf8'));
  delete p.household;
  return { ...p, id: ID, planDetails: { ...p.planDetails, name: 'Alex’s plan' }, isActive: true };
}

test.beforeEach(async () => { await clearEmulators(); });

test('a locked drawing plan: the root lands on its home; "Not now" on October is one write of the tasks, kept in a second context; Record October in the tool; nothing due until 1 November; reload reads the same; settings byte-identical', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const planned = seededAs(drawingPlan(), MID_OCTOBER);   // as stored: brought up to date on the day (emulator.js putPlan)
  const { uid } = await makeAccount(ALEX);
  await putPlan(uid, planned, { now: MID_OCTOBER });
  // the person was last on Month by month: a locked plan lands on its home all the same
  // view 'simple' (7.11.1): someone signed in who never chose opens in the full view; this journey is the simple view's
  await putSettings(uid, { lastSeenVersion: VERSION, view: 'simple', lastLocation: { planId: ID, step: 'month' } });
  await page.clock.setFixedTime(new Date(MID_OCTOBER));

  await test.step('signed in on a new device: taken to the last plan\'s home, not left on "Your account"', async () => {
    await openAt(page, '#/account');
    await signIn(page, ALEX);
    await expect(page.getByTestId(H)).toBeVisible({ timeout: 30_000 });
    expect(planAddress(page)).toEqual({ planId: ID, step: null });
  });

  await test.step('the site\'s root lands on the home: "Living on it.", October the one thing due; no form, no rail', async () => {
    await openAt(page, '');
    await expect(page.getByTestId(H)).toBeVisible({ timeout: 30_000 });
    expect(planAddress(page)).toEqual({ planId: ID, step: null });
    await expect(page.getByTestId(`${H}.headline`)).toHaveText('Living on it.');
    await expect(page.locator('#app form')).toHaveCount(0);
    await expect(page.locator('[data-region="rail"]')).toHaveCount(0);
    const items = page.getByTestId(`${H}.todo`).locator('.home-item');
    await expect(items).toHaveCount(1);
    await expect(items.nth(0)).toHaveAttribute('data-todo', 'month.record');
    await expect(page.getByTestId(`${H}.todo.month.record`)).toHaveText('Record October');
    await expect(page.locator('[data-todo="hold.stale"]')).toHaveCount(0);
  });

  await test.step('"Not now" on October: ONE write of the plan\'s tasks, the stamp untouched; put off until November', async () => {
    await page.getByTestId(`${H}.notNow.month.record`).click();
    await expect(page.getByTestId(`${H}.todo`).locator('.home-item')).toHaveCount(0);
    await expect(page.getByTestId(`${H}.notNowDone`)).toHaveText('Put off until November 2026.');
    await expect.poll(async () => { const [p] = await plansOf(uid); return p.tasks ? Object.keys(p.tasks.dismissed) : []; }, { timeout: 15_000 }).toEqual(['month.record@2026-10']);
    const [p] = await plansOf(uid);
    const { tasks, ...rest } = p;
    expect(tasks).toEqual({ of: planned.createdAt, dismissed: { 'month.record@2026-10': { at: expect.any(String), until: '2026-11' } } });
    expect(same(rest, planned), 'nothing but the tasks written; the stamp untouched').toBe(true);
  });

  await test.step('a second browser context, signed in: October stays put off', async () => {
    const other = await browser.newContext({ locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' });
    const second = await other.newPage();
    await second.clock.setFixedTime(new Date(MID_OCTOBER));
    await openAt(second, '#/account');
    await signIn(second, ALEX);
    await expect(second.getByTestId(H)).toBeVisible({ timeout: 30_000 });
    await expect(second.getByTestId(`${H}.headline`)).toHaveText('Living on it.');
    await expect(second.getByTestId(`${H}.todo`).locator('.home-item')).toHaveCount(0);
    await expect(second.getByTestId(`${H}.quiet`)).toBeVisible();
    await other.close();
  });

  await test.step('Month by month: October recorded with the figures carried from September', async () => {
    await openAt(page, `#/plan/${ID}/month`);
    await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', 'plan.month');
    await expect(page.getByTestId(`${M}.submit`)).toHaveText('Record October 2026', { timeout: 30_000 });
    await expect(page.getByTestId(`${M}.prefilled`)).toContainText('September 2026');
    await page.getByTestId(`${M}.submit`).click();
    await expect(page.getByTestId(`${M}.toast`)).toContainText('October 2026 recorded.', { timeout: 30_000 });
    await expect.poll(async () => { const [p] = await plansOf(uid); return p.decisionTool.history.map((h) => h.date).pop(); }, { timeout: 15_000 }).toBe('2026-10');
    // the tool, nothing due: the idle line and the way to record early, no form
    await expect(page.getByTestId(`${M}.idle`)).toContainText('October is recorded. November opens on 1 November (record it early if the payment has gone).');
    await expect(page.getByTestId(`${M}.submit`)).toHaveCount(0);
  });

  const quiet = 'October is recorded. Nothing is due until 1 November.';
  await test.step('the home: nothing due, with the date', async () => {
    await openAt(page, `#/plan/${ID}`);
    await expect(page.getByTestId(`${H}.quiet`)).toHaveText(quiet, { timeout: 30_000 });
    await expect(page.getByTestId(`${H}.todo`).locator('.home-item')).toHaveCount(0);
  });

  await test.step('reloaded: the same, read back from the account; only the month was written', async () => {
    await page.reload();
    await expect(page.getByTestId(`${H}.quiet`)).toHaveText(quiet, { timeout: 30_000 });
    const [p] = await plansOf(uid);
    expect(p.decisionTool.history.map((h) => h.date)).toEqual(['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
    expect(same(p.decisionTool.settings, planned.decisionTool.settings), 'the Decision settings').toBe(true);
    expect(same(p.stressTool, planned.stressTool), 'the plan\'s settings').toBe(true);
    expect(same(p.planDocument, planned.planDocument), 'the plan document').toBe(true);
    expect(same(p.holdings, planned.holdings), 'what you hold').toBe(true);
    expect(same(p.transition || null, planned.transition || null), 'the move').toBe(true);
    const changed = Object.keys({ ...p, ...planned }).filter((k) => !same(p[k], planned[k])).sort();
    expect(changed).toEqual(['decisionTool', 'lastModified', 'tasks']);
  });

  // 7.8.0 (the build spec's section 10, signed in, j4): "Does it last?" on the locked plan shows today's test — the chance
  // the money lasts as long as you do with the count to the plan's age beside it — above the document's own figure, which
  // reads as it was locked (counted to its age); opening it writes nothing
  await test.step('"Does it last?": today\'s test with both lines; the document as locked; nothing written', async () => {
    const before = await plansOf(uid);
    await openAt(page, `#/plan/${ID}/lasts`);
    await expect(page.locator('[data-region="plan-lasts-answer"]')).toHaveAttribute('data-status', 'done', { timeout: 90_000 });
    const today = page.getByTestId('plan.lasts.result');
    const head = today.getByTestId('plan.lasts.result.headline');
    const sub = today.getByTestId('plan.lasts.result.sub');
    // a weighted figure leads with the count beside it; with none (a way of drawing whose purchases follow the plan's
    // length, or a couple's plan) the count to the age leads, labelled
    if (await head.getAttribute('data-weighted')) {
      await expect(head).toContainText('Counting how long people your age live');
      await expect(sub).toHaveAttribute('data-fixed', 'age');
      await expect(sub).toContainText(/^If you live to \d+, /);
    } else await expect(head.or(sub).first()).toContainText(/\d+/);
    await expect(page.getByTestId('plan.lasts.document')).toBeVisible();
    await expect(page.locator('[data-testid="plan.lasts.document"] [data-weighted]')).toHaveCount(0);
    expect(await page.locator('#app').innerText()).not.toMatch(/undefined|NaN/);
    expect(same(await plansOf(uid), before), 'opening "Does it last?" writes nothing').toBe(true);
  });
});
