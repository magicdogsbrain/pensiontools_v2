/**
 * 7.30.0, without an account, on the PUBLISHED build, at the corpus's clock (30 September 2026). A made-up plan kept in this
 * window: Jo stopped work, draws, and is on the gilt ladder with rotation; the plan is locked from the Stress settings.
 *
 *   - Jo records a month with shares: on the Review, under what she has taken, the quiet line "What you take from your
 *     pension" opens a form, prefilled with what her plan sets out this tax year
 *   - a figure refused is said beside the box, nothing runs
 *   - Test this: a row "As you hold it and take it: …" beside the plan's rows, the count, what the plan sets out beside it,
 *     how it was counted; nothing is saved (the stored plan is byte for byte the same)
 *   - Keep: the plan stores what she takes (that key alone), the page says when; back on the page, it is tested again
 *   - Change, kept level in pounds; the try of a sale after a fall gives one more row and saves nothing; Stop using this
 *     removes it, and the take row goes
 *   - nothing said and nothing differing: the two quiet lines only, no block
 *   - (7.38.0) a lump sum expected in a year what she takes covers: kept, how it was counted says it is cash she holds from
 *     that year
 * No sideways scroll. Firebase is never reached (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, CLASSIC_PATH, plannerDrawn, CI_FACTOR, plant } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const ID = 'JoTakes7300a';
const read = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));

/** Jo: stopped, drawing, on the gilt ladder with rotation; not locked yet, nothing recorded, 2026/27 set up. */
function jo(tweak = null) {
  const p = read('13-stopped-drawing-since');
  p.id = ID;
  p.name = 'Jo';
  p.planDetails.name = 'Jo’s plan';
  p.isActive = true;
  p.stressTool.settings.strategyId = 'gilt-rotation';
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey; delete p.strategy;
  p.decisionTool.history = [];
  delete p.holdings; delete p.heldNow;
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  if (tweak) tweak(p);
  return p;
}
const storedText = (page) => page.evaluate(([k, id]) => JSON.stringify(JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id)), [GUEST_KEY, ID]);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };

async function openPlanner(page, place) {
  const request = makeRequest({ planId: ID, place, back: '#/plans', at: FIXED_NOW });
  expect(request).not.toBeNull();
  await plant(page, { session: { [OPEN_PLACE_KEY]: request } });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
async function plantAndLock(page, tweak = null) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify([jo(tweak)]) } });
  await openPlanner(page, 'about');
  await expect(page.locator('#ssLockBtn')).toBeVisible({ timeout: 45_000 });
  await page.locator('#ssLockBtn').click();
  await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
  await expect(page.locator('.pd-where')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
}
async function recordMonth(page, { total, cash, shares = '', other = '' }) {
  await page.evaluate(() => document.querySelector('.sub-tab[data-decisiontab="entry"]').click());
  await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#entryMonth')).toHaveValue('2026-09');
  await page.locator('#entryPlatTotal').fill(String(total));
  await page.locator('#entryPlatCash').fill(String(cash));
  await page.locator('#entryPlatShares').fill(String(shares));
  await page.locator('#entryPlatOther').fill(String(other));
  await page.locator('#entryIsa').fill('15000');
  await page.locator('#decisionForm button[type="submit"]').click();
  await expect(page.locator('#saveBtn')).toBeEnabled({ timeout: 60_000 * CI_FACTOR });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#saveStateNote')).toContainText('September 2026 saved', { timeout: 60_000 * CI_FACTOR });
}
const toReview = async (page) => {
  const wide = page.viewportSize().width >= 900;
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
};
const stored = async (page) => JSON.parse(await storedText(page));
const WAIT = { timeout: 120_000 * CI_FACTOR };
const block = (page) => page.locator('#reviewBody [data-rv="held"]');
const take = (page) => page.locator('#reviewBody [data-rv-take="1"]');
const settled = (page) => expect(page.locator('#reviewBody .rv-working')).toHaveCount(0, WAIT);
async function openTake(page) {
  const box = take(page);
  if (!(await box.evaluate((d) => d.open))) await box.locator('summary').click();
}
async function fill(page, { monthly, rises, until }) {
  await openTake(page);
  if (monthly !== undefined) await page.locator('#rvTakeMonthly').fill(String(monthly));
  if (rises !== undefined) await page.locator('#rvTakeRises').selectOption(rises);
  if (until !== undefined) await page.locator('#rvTakeUntil').selectOption(String(until));
}

test.describe('7.30.0: what Jo takes from her pension, tested beside her plan, without an account', () => {
  test('Jo says what she takes, tests it, keeps it, comes back, changes it, tries a sale after a fall, stops using it', async ({ page }) => {
    test.setTimeout(600_000);
    await plantAndLock(page);
    await recordMonth(page, { total: 430000, cash: 20000, shares: 150000 });
    await toReview(page);
    await expect(block(page).locator('[data-rv-held-test="1"]')).toBeVisible(WAIT);
    await settled(page);

    await test.step('the quiet line, closed; opened, the form is filled with what the plan sets out this tax year', async () => {
      await expect(take(page).locator('summary')).toHaveText('What you take from your pension');
      expect(await take(page).evaluate((d) => d.open)).toBe(false);
      await openTake(page);
      await expect(page.locator('#rvTakeMonthly')).toHaveValue(/^\d+(\.\d+)?$/);
      await expect(page.locator('#rvTakeUntil')).toHaveValue('2026');
      await expect(take(page)).toContainText('you can say what you take');
      await expect(block(page).locator('[data-rv-held-test-row="take"]')).toHaveCount(0);
      await noSideways(page);
    });

    await test.step('a figure refused: said beside the box; nothing runs, nothing saved', async () => {
      const before = await storedText(page);
      await fill(page, { monthly: '0' });
      await take(page).locator('[data-rv-take-test="1"]').click();
      await expect(take(page).locator('[data-rv-take-problem="monthly"]')).toHaveText('Type an amount above £0.');
      await expect(block(page).locator('[data-rv-held-test-row="take"]')).toHaveCount(0);
      expect(await storedText(page)).toBe(before);
    });

    await test.step('Test this: the take row beside the plan\'s, the count, the plan beside it, how it was counted; nothing saved', async () => {
      const before = await storedText(page);
      await fill(page, { monthly: 3000, rises: 'prices', until: 2029 });
      await take(page).locator('[data-rv-take-test="1"]').click();
      const row = block(page).locator('[data-rv-held-test-row="take"]');
      await expect(row).toContainText('As you hold it and take it: £3,000 a month until 2029/30', WAIT);
      await settled(page);
      await expect(row).toContainText('of 1,000');
      await expect(block(page).locator('[data-rv-take-count="1"]')).toHaveText(/^Taking £3,000 a month until 2029\/30, .*(than as you hold it, taking what your plan sets out\.|the same number of futures pay in full\.)$/);
      await expect(block(page).locator('[data-rv-take-beside="1"]')).toHaveText(/^In this tax year, before tax, your plan sets out £[\d,]+ a month from your pension( \([^)]*\))?; this row takes £3,000 a month until 2029\/30, then your plan’s amounts\.$/);
      await expect(block(page).locator('[data-rv-counted="drawInPounds"]')).toBeVisible();
      await expect(block(page)).toContainText('How it was counted');
      await expect(take(page).locator('[data-rv-take-tested="1"]')).toBeVisible();
      expect(await storedText(page)).toBe(before);
      const text = await page.locator('#reviewBody').innerText();
      expect(text).not.toMatch(/you should|run-up|bridge|undefined|NaN/i);
      await noSideways(page);
    });

    await test.step('Keep: what she takes is stored, that key alone; the page says when', async () => {
      const before = await stored(page);
      await take(page).locator('[data-rv-take-keep="1"]').click();
      await expect(take(page).locator('[data-rv-take-kept-on="1"]')).toHaveText('Kept on 30 September 2026. It is tested each time you open this page.', WAIT);
      await expect(take(page).locator('[data-rv-take-kept="1"]')).toHaveText('You take £3,000 a month before tax from your pension, rising with prices each year, until the end of tax year 2029/30.');
      const after = await stored(page);
      expect(after.takingNow).toEqual(expect.objectContaining({ monthly: 3000, rises: 'prices', untilTaxYear: 2029, saidOn: '2026-09-30' }));
      const strip = (p) => { const { takingNow, lastModified, ...o } = p; return JSON.stringify(o); };
      expect(strip(after)).toBe(strip(before));
    });

    await test.step('back on the page: it is tested again, with Change and Stop using this', async () => {
      await openPlanner(page, 'about');
      await toReview(page);
      // (the one-entry round) kept, what she takes is what the page's own test runs on: its row is the plan's amounts beside it
      await expect(block(page).locator('[data-rv-held-test-row="take"]')).toContainText('If you took what your plan sets out', WAIT);
      await settled(page);
      // (the form and what you take) the one sentence of the count, then the plan's own figure as the row beside it
      await expect(block(page).locator('[data-rv-take-beside="1"]')).toHaveText(/^Counted on what you hold and what you take: £[\d,]+ a month from your pension, .*, then your plan’s amounts\. In this tax year, before tax, your plan sets out £[\d,]+ a month from your pension.*: the row “If you took what your plan sets out”\.$/);
      await expect(take(page).locator('[data-rv-take-change="1"]')).toBeVisible();
      await expect(take(page).locator('[data-rv-take-stop="1"]')).toBeVisible();
      await noSideways(page);
    });

    await test.step('Change: kept the same in pounds; how it was counted says what it buys', async () => {
      await take(page).locator('[data-rv-take-change="1"]').click();
      await fill(page, { monthly: 2500, rises: 'none' });
      await take(page).locator('[data-rv-take-keep="1"]').click();
      await expect(take(page).locator('[data-rv-take-kept="1"]')).toContainText('You take £2,500 a month before tax from your pension, the same in pounds each year', WAIT);
      await expect(block(page).locator('[data-rv-held-test-row="take"]')).toContainText('If you took what your plan sets out', WAIT);
      await settled(page);
      await expect(block(page).locator('[data-rv-counted="drawLevel"]')).toHaveText(/^Kept the same in pounds, it is counted as buying 2\.5% less each year: by 2029\/30, £2,500 a month buys what £[\d,]+ does today\.$/);
      expect((await stored(page)).takingNow).toEqual(expect.objectContaining({ monthly: 2500, rises: 'none', untilTaxYear: 2029 }));
    });

    await test.step('a sale after a fall, as a try: one more row, what the sale does, the rotation rule line; nothing saved', async () => {
      const before = await storedText(page);
      const box = page.locator('#reviewBody [data-rv-try="1"]');
      await box.locator('summary').click();
      await page.locator('#rvTryFall').selectOption('30');
      await page.locator('#rvTryFrom').selectOption('high');
      await box.locator('[data-rv-try-run="1"]').click();
      await expect(block(page).locator('[data-rv-held-test-row="fall"]')).toContainText('…and after a fall (shares 30% below their high', WAIT);
      await settled(page);
      await expect(block(page).locator('[data-rv-fall-count="1"]')).toHaveText(/^After a fall, with the sale, /);
      await expect(block(page).locator('[data-rv-fall-does="1"]')).toContainText('The sale is never bought back.');
      await expect(block(page).locator('[data-rv-fall-rule="1"]')).toBeVisible();
      expect(await storedText(page)).toBe(before);
      await noSideways(page);
    });

    await test.step('Stop using this: removed, the take row goes', async () => {
      await take(page).locator('[data-rv-take-stop="1"]').click();
      await expect(take(page).locator('[data-rv-take-note="1"]')).toHaveText('No longer kept: this page tests your plan’s own amounts.', WAIT);
      await settled(page);
      await expect(block(page).locator('[data-rv-held-test-row="take"]')).toHaveCount(0);
      expect((await stored(page)).takingNow).toBe(null);
    });
  });

  test('a lump sum expected in a year what she takes covers: how it was counted says it is cash she holds from that year', async ({ page }) => {
    test.setTimeout(600_000);
    await plantAndLock(page, (p) => { p.stressTool.settings.windfalls = [{ label: 'Lump sum', year: 3, amount: 12000, wrapper: 'cash' }]; });   // plan year 3 = 2027/28 (its first is 2024/25)
    await recordMonth(page, { total: 430000, cash: 20000, shares: 150000 });
    await toReview(page);
    await expect(block(page).locator('[data-rv-held-test="1"]')).toBeVisible(WAIT);
    await settled(page);
    await fill(page, { monthly: 3000, rises: 'prices', until: 2029 });
    await take(page).locator('[data-rv-take-keep="1"]').click();
    await expect(take(page).locator('[data-rv-take-kept-on="1"]')).toBeVisible(WAIT);
    await openPlanner(page, 'about');
    await toReview(page);
    await expect(block(page).locator('[data-rv-held-test-row="take"]')).toContainText('If you took what your plan sets out', WAIT);
    await settled(page);
    await expect(block(page).locator('[data-rv-counted="lumpInDrawYearsAsCash"]')).toHaveText('A lump sum you expect in a year your amount covers is counted as cash you hold from that year.');
    await noSideways(page);
  });

  test('nothing said, nothing differing: the two quiet lines only, no block', async ({ page }) => {
    test.setTimeout(360_000);
    await plantAndLock(page);
    await recordMonth(page, { total: 430000, cash: 60000 });
    await toReview(page);
    const body = page.locator('#reviewBody');
    await expect(body.locator('[data-rv-lasts="1"]')).toBeVisible(WAIT);
    await expect(take(page).locator('summary')).toHaveText('What you take from your pension', WAIT);
    await expect(body.locator('[data-rv-try="1"] summary')).toHaveText('Try a sale after a fall');
    await expect(body.locator('[data-rv="held"]')).toHaveCount(0);
    expect(await take(page).evaluate((d) => d.open)).toBe(false);
    await noSideways(page);
  });
});
