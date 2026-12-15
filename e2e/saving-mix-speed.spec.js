/**
 * "Your mix: speed and risk" on the Saving tab (7.22.0), without an account, on the PUBLISHED build.
 *
 * Corpus plan 05 (a saver, fictional), unlocked, saving at the adventurous level, so its mix while saving is a level's and
 * differs from the mix it draws on. "Work out the table" fills every row — the three levels and all in shares, the plan's own
 * (Adventurous) marked in words — with the pension when you stop, how sure and the earliest age; the plan's own row says
 * the same chance as the four numbers' "What are my chances?". Choosing another path ("5 years before you stop") works the
 * table again. Looking saves nothing: the stored plan is byte for byte as it was.
 *
 * "How much risk for how long" on the same saver: on the Saving tab (the Stress tester says where it is and links to it), one
 * press fills the grid — a share in shares a row, a length a column, the plan's own cell marked in words — with the sentence
 * under it read from the plan's own row; nothing saved.
 *
 * "Save in this mix" on the Cautious row: one key moves on the stored plan (phases, with the planner's stamp), the row marked as
 * the plan's is Cautious, and the simple view's "While you save" on "Your review" says the same level; "Go back to Adventurous"
 * puts the plan back byte for byte but for the stamp.
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const PLAN_ID = 'MixSpeedPlan01';

function plan() {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '05-saver-committed.json'), 'utf8'));
  p.id = PLAN_ID;
  p.planDetails.name = 'Sam’s plan';
  p.isActive = true;
  delete p.household;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.settings.lockedPosition;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey;
  p.phases = { saving: { strategy: { level: 'adventurous', endTarget: 'drawdown', at: '2026-09-01T12:00:00.000Z' } } };
  return p;
}
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, PLAN_ID]);
const pctOf = (text) => { const m = /(\d+(?:\.\d+)?)%/.exec(text || ''); return m ? m[1] : null; };

async function openSaving(page, planted) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: PLAN_ID, place: 'saving', back: '#/plans', at: FIXED_NOW });
  await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify([planted]), OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
  await page.evaluate(() => { try { window.setView && window.setView('full'); } catch { /* one view */ } });
  await page.evaluate(() => switchToTab('accumulation'));
  await expect(page.locator('[data-testid="msRun"]')).toBeVisible({ timeout: 60_000 });
}
/** Every row of the table worked: no "Working…" and no "Not worked out yet" left. */
// (the whole table is five rows of the earliest-age sweep: one to two and a half minutes here, and over eight on GitHub's
// two-core runner beside another test, 7.22.0's push: the wait takes CI_FACTOR, and the whole table is waited for once)
const tableDone = (page) => expect.poll(async () => { const t = await page.locator('[data-testid="mixSpeedTable"]').innerText(); return /Not worked out yet|Working…/.test(t); }, { timeout: 480_000 * CI_FACTOR, intervals: [2000] }).toBe(false);
/** The first pass: every row's pension when you stop and how sure (the earliest ages may still be working). */
const potsOf = (page) => page.locator('[data-testid="mixSpeedTable"] tbody tr').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].slice(1, 3).map((td) => td.innerText).join(' | ')));
const potsDone = (page) => expect.poll(async () => (await potsOf(page)).every((t) => /Poor £[\d,]+/.test(t) && /of 20/.test(t)), { timeout: 240_000 * CI_FACTOR, intervals: [2000] }).toBe(true);

test.describe('Your mix: speed and risk, without an account', () => {
  test('the table fills, the plan\'s own row agrees with the four numbers, another path works it again, nothing is saved', async ({ page }) => {
    test.setTimeout(900_000 * CI_FACTOR);
    await openSaving(page, plan());
    const before = JSON.stringify(await storedPlan(page));
    await expect(page.locator('[data-testid="mixSpeedTable"] tbody tr')).toHaveCount(4);
    await expect(page.locator('[data-testid="mixSpeedTable"]')).toContainText('Not worked out yet');
    await expect(page.locator('[data-testid="msMixFrom"]')).toContainText('Your plan saves in the Adventurous mix');
    await expect(page.locator('[data-testid="msMixFrom"]')).not.toContainText('simple view');

    await page.locator('[data-testid="msRun"]').click();
    await tableDone(page);
    const own = page.locator('[data-testid="mixSpeedTable"] tr[data-own="1"]');
    await expect(own).toHaveAttribute('data-row', 'adventurous');
    await expect(own).toContainText('(your plan)');
    for (const t of await page.locator('[data-testid="mixSpeedTable"] tbody tr').allInnerTexts()) expect(t).toMatch(/Poor £[\d,]+\s+Middle £[\d,]+\s+Good £[\d,]+/);
    const ownPct = pctOf(await own.locator('td').nth(2).innerText());
    expect(ownPct).not.toBeNull();

    // the four numbers' "What are my chances?" on the same plan: the same chance
    await page.locator('[data-testid="fnAsk-chance"]').check({ timeout: 60_000 });
    await page.locator('[data-testid="fnWork"]').click();
    await expect(page.locator('#fnResult')).toContainText('The chance at these figures:', { timeout: 300_000 });
    const chance = /The chance at these figures: (\d+(?:\.\d+)?)%/.exec(await page.locator('#fnResult').innerText());
    expect(chance && chance[1]).toBe(ownPct);

    // another path: worked again
    // (its pots and how sure are waited for and compared: the earliest ages are the same sweep the first table waited out)
    const first = await potsOf(page);
    await page.locator('[data-testid="msPath"]').selectOption('5');
    await expect(page.locator('[data-testid="msPath"]')).toHaveValue('5', { timeout: 30_000 });
    await expect(page.locator('[data-testid="mixSpeedTable"]')).toContainText(/Working…|Not worked out yet/, { timeout: 30_000 });
    await potsDone(page);
    expect(await potsOf(page)).not.toEqual(first);

    // looking saved nothing
    expect(JSON.stringify(await storedPlan(page))).toBe(before);
  });

  test('how much risk for how long: the grid fills on the Saving tab, the Stress tester links to it, nothing is saved', async ({ page }) => {
    test.setTimeout(600_000);
    await openSaving(page, plan());
    const before = JSON.stringify(await storedPlan(page));
    await expect(page.locator('[data-testid="riskRun-saving"]')).toBeVisible({ timeout: 60_000 });
    await page.locator('[data-testid="riskRun-saving"]').click();
    await expect(page.locator('[data-testid="riskGrid"]')).toBeVisible({ timeout: 120_000 });
    await expect.poll(async () => { const t = await page.locator('[data-testid="riskGrid"]').innerText(); return /Not worked out yet|Working…/.test(t); }, { timeout: 300_000, intervals: [1000] }).toBe(false);
    const rows = await page.locator('[data-testid="riskGrid"] tbody tr').count();
    expect(rows).toBeGreaterThanOrEqual(5);
    await expect(page.locator('[data-testid="riskGrid"] td[data-own="1"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="riskGrid"] td[data-own="1"]')).toContainText(/Lasts in .* of 20|cannot be bought/);
    await expect(page.locator('[data-testid="riskOwn-saving"]')).toContainText('Your plan holds');

    // the Stress tester says where it is, and its link comes back here
    await page.evaluate(() => switchToTab('stress'));
    await expect(page.locator('#riskLengthStress [data-testid="riskElsewhere"]')).toBeVisible({ timeout: 60_000 });
    await page.locator('#riskLengthStress [data-testid="riskElsewhere"] button').click();
    await expect(page.locator('#riskLengthSavingCard')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-testid="riskGrid"] td[data-own="1"]')).toHaveCount(1, { timeout: 60_000 });   // kept while the page is open

    expect(JSON.stringify(await storedPlan(page))).toBe(before);
  });

  test('"Save in this mix": one key written, both views show it, "Go back" puts it back', async ({ page }) => {
    test.setTimeout(300_000);
    await openSaving(page, plan());
    const before = await storedPlan(page);
    const table = page.locator('[data-testid="mixSpeedTable"]');
    await expect(table.locator('tr[data-own="1"]')).toHaveAttribute('data-row', 'adventurous');
    await expect(table.locator('[data-testid="msSave-allShares"]')).toHaveCount(0);
    await expect(table.locator('[data-testid="msSave-adventurous"]')).toHaveCount(0);
    await table.locator('[data-testid="msSave-cautious"]').click();
    await expect(page.locator('body')).toContainText('Saved: your plan now saves in the Cautious mix.', { timeout: 30_000 });
    await expect(page.locator('[data-testid="mixSpeedTable"] tr[data-own="1"]')).toHaveAttribute('data-row', 'cautious', { timeout: 60_000 });
    const after = await storedPlan(page);
    const STAMPS = ['lastModified', 'updatedAt'];
    // the first save of an old fixture brings it up to its schema, as every save from the planner does (J23, J24 say the same):
    // those paths move without a figure changing; beyond them, only `phases`
    // (7.25.0) and, for a plan of the older shape, what it states it is tested with and what it holds by class, beside the settings
    const UPGRADE = ['schemaVersion', 'stressTool.settings.chargesPct', 'stressTool.settings.isaGrowth', 'stated', 'heldNow'];
    const paths = (x, y, at = '') => (JSON.stringify(x) === JSON.stringify(y) ? [] : !x || !y || typeof x !== 'object' || typeof y !== 'object' || at === 'phases' ? [at] : [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => paths(x[k], y[k], at ? at + '.' + k : k)));
    const moved = paths(before, after).filter((k) => !STAMPS.includes(k) && !UPGRADE.includes(k));
    expect(moved).toEqual(['phases']);
    expect(after.phases.saving.strategy.level).toBe('cautious');
    await expect(page.locator('[data-testid="msMixFrom"]')).toContainText('Cautious mix');
    await expect(page.locator('[data-testid="msMixFrom"]')).not.toContainText('simple view');

    // the simple view reads the same stored level
    await page.goto(PROD + V7_PATH + '#/plan/' + PLAN_ID + '/review');
    await expect(page.getByTestId('plan.review.choice.level.line')).toContainText('cautiously', { timeout: 60_000 });

    // back in the planner: "Go back" is offered only right after a press on the page, so press it there
    await openSaving(page, after);
    await page.locator('[data-testid="mixSpeedTable"] [data-testid="msSave-balanced"]').click();
    await expect(page.locator('[data-testid="mixSpeedTable"] tr[data-own="1"]')).toHaveAttribute('data-row', 'balanced', { timeout: 60_000 });
    await page.locator('[data-testid="msBack"]').click();
    await expect(page.locator('[data-testid="mixSpeedTable"] tr[data-own="1"]')).toHaveAttribute('data-row', 'cautious', { timeout: 60_000 });
    const back = await storedPlan(page);
    const strip = (p) => { const x = JSON.parse(JSON.stringify(p)); for (const k of STAMPS) delete x[k]; return JSON.stringify(x); };
    expect(strip(back)).toBe(strip(after));
  });
});
